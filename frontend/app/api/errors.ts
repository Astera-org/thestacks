import type { SourceRangeV1 } from "@/types/v1";
import { AxiosError } from "axios";
import { StatusCodes } from "http-status-codes";

/**
 * A validation problem as the backend reports it, in the 422 envelope and in
 * v1's `validationErrors` (where `null` can appear in `path`). `path`
 * supports nested/indexed locations (e.g. `["contributors", 2, "role"]`), not
 * just flat field names.
 *
 * `severity` and `range` match the backend's `ValidationIssue`: `warning`s
 * don't stop a release, and `range` points into a text field.
 */
export type ValidationIssue = {
  code?: string;
  path: (string | number | null)[];
  message: string;
  severity?: "error" | "warning";
  /** Where in a text field, when the backend can tell. */
  range?: SourceRangeV1;
};

/** Whether `issue` is informational rather than something to fix. */
export function isWarning(issue: ValidationIssue): boolean {
  return issue.severity === "warning";
}

export type ApiError =
  | { kind: "validation"; issues: ValidationIssue[]; message: string }
  | {
      kind: "http";
      status: number;
      message: string;
      serviceAccountEmail?: string;
    }
  | { kind: "network"; message: string };

const GENERIC_MESSAGE = "Something went wrong. Please try again.";
const NETWORK_MESSAGE = "Couldn't reach the server. Check your connection.";

/** A Zod issue's path as a `ValidationIssue` path (Zod also allows symbols). */
export function issuePath(
  path: readonly PropertyKey[]
): ValidationIssue["path"] {
  return path.map((key) => (typeof key === "symbol" ? key.toString() : key));
}

/**
 * Thrown by the API clients in place of the raw failure: by the axios `http`
 * clients' response interceptors (`cause` is the AxiosError) and by the v1
 * `apiClient`'s middleware (`cause` holds the non-2xx `response`, or the
 * `error` fetch threw when the server could not be reached), so
 * `cause.response?.status` reads the same for both. `.message` stays
 * populated so existing `toast.error(error.message)` call sites keep working
 * unchanged; `.apiError` gives callers that need to discriminate (e.g. route
 * validation errors to a specific field) a structured shape instead of
 * re-parsing the response body themselves.
 */
export class RequestError extends Error {
  readonly apiError: ApiError;
  readonly cause: AxiosError | { response?: Response; error?: unknown };

  constructor(
    apiError: ApiError,
    cause: AxiosError | { response?: Response; error?: unknown }
  ) {
    super(apiError.message);
    this.name = "RequestError";
    this.apiError = apiError;
    this.cause = cause;
  }
}

function isValidationIssue(value: unknown): value is ValidationIssue {
  return (
    typeof value === "object" &&
    value !== null &&
    Array.isArray((value as { path?: unknown }).path) &&
    typeof (value as { message?: unknown }).message === "string"
  );
}

/**
 * Field errors are only trusted on a 422 with the explicit
 * `{ type: "validation_error", errors: ValidationIssue[] }` envelope — status
 * is the authoritative signal, the envelope confirms it. The backend reserves
 * 422 exclusively for field-validation failures (400 is for malformed
 * requests, 404/401/403/409/5xx keep their usual meanings).
 */
function asValidationIssues(
  status: number,
  data: unknown
): ValidationIssue[] | null {
  if (status !== StatusCodes.UNPROCESSABLE_ENTITY) return null;
  if (typeof data !== "object" || data === null) return null;

  const body = data as Record<string, unknown>;
  if (body.type !== "validation_error" || !Array.isArray(body.errors)) {
    return null;
  }

  return body.errors.every(isValidationIssue)
    ? (body.errors as ValidationIssue[])
    : null;
}

/**
 * The v1 backend reports non-validation errors as an `application_error` keyed
 * by the thing that failed, e.g.
 * `{ type: "application_error", errors: { auth: { message: "Permission denied" } } }`;
 * take the first message.
 */
function firstKeyedErrorMessage(data: unknown): string | undefined {
  if ((data as any)?.type !== "application_error") return undefined;
  const errors = (data as any)?.errors;
  if (typeof errors !== "object" || errors === null || Array.isArray(errors)) {
    return undefined;
  }
  return Object.values(errors)
    .map((entry) => (entry as any)?.message)
    .find((message): message is string => typeof message === "string");
}

/**
 * The address to share a private file with, from the first `share` option in
 * an `application_error`'s `resolutions`, e.g.
 * `{ errors: { source: { message, resolutions: [{ type: "share", principal }] } } }`.
 */
function shareAddressFromPayload(data: unknown): string | undefined {
  if ((data as any)?.type !== "application_error") return undefined;
  const errors = (data as any)?.errors;
  if (typeof errors !== "object" || errors === null || Array.isArray(errors)) {
    return undefined;
  }
  for (const entry of Object.values(errors)) {
    const resolutions = (entry as any)?.resolutions;
    if (!Array.isArray(resolutions)) continue;
    const share = resolutions.find(
      (option) =>
        option?.type === "share" && typeof option.principal === "string"
    );
    if (share) return share.principal;
  }
  return undefined;
}

function flatMessageFromPayload(data: unknown): string | null {
  const serverMsg =
    (data as any)?.error ||
    firstKeyedErrorMessage(data) ||
    (data as any)?.message ||
    (data as any)?.msg;
  return typeof serverMsg === "string" && serverMsg.trim().length > 0
    ? serverMsg
    : null;
}

/**
 * Classify a rejected axios response into a discriminated `ApiError` so
 * callers can route validation errors to specific fields, HTTP errors to a
 * toast/banner, and network errors (no response at all) to a distinct
 * "offline/unreachable" state instead of a generic failure message.
 */
export function classifyError(error: AxiosError): ApiError {
  if (!error.response) return networkApiError();
  return classifyResponse(error.response.status, error.response.data);
}

/** The `ApiError` for a request that got no response at all. */
export function networkApiError(): ApiError {
  return { kind: "network", message: NETWORK_MESSAGE };
}

/**
 * Classify a non-2xx response, given its status and parsed body, into a
 * discriminated `ApiError`. Shared by the axios and fetch clients so every
 * server error shape is read in one place.
 */
export function classifyResponse(status: number, data: unknown): ApiError {
  const issues = asValidationIssues(status, data);
  if (issues) {
    return {
      kind: "validation",
      issues,
      message: "Validation errors detected."
    };
  }

  const serviceAccountEmail = shareAddressFromPayload(data);
  const message = flatMessageFromPayload(data) ?? GENERIC_MESSAGE;
  return { kind: "http", status, message, serviceAccountEmail };
}

/** True for a 404 from either client. Accepts `unknown`, like `isForbidden`. */
export function isNotFound(error: unknown): boolean {
  return (
    error instanceof RequestError &&
    error.apiError.kind === "http" &&
    error.apiError.status === StatusCodes.NOT_FOUND
  );
}

/**
 * True for a 403 from the `http` client. Accepts `unknown` so it can be used
 * directly on caught errors and React Query's `error`.
 */
export function isForbidden(error: unknown): boolean {
  return (
    error instanceof RequestError &&
    error.apiError.kind === "http" &&
    error.apiError.status === StatusCodes.FORBIDDEN
  );
}

export function serviceAccountEmailOf(error: unknown): string | undefined {
  return (
    (error instanceof RequestError &&
      error.apiError.kind === "http" &&
      error.apiError.serviceAccountEmail) ||
    undefined
  );
}

/** An import that failed; `serviceEmail` is set when the doc wasn't shared with us. */
export type ImportFailure = { message: string; serviceEmail: string | null };

export function importFailureOf(
  error: unknown,
  fallback: string
): ImportFailure {
  return {
    message: error instanceof Error ? error.message : fallback,
    serviceEmail: serviceAccountEmailOf(error) ?? null
  };
}

/**
 * Find the message for a given top-level field (i.e. an issue whose `path`
 * starts with it) among a set of validation issues — so a component can
 * render an error next to the input it belongs to instead of a toast.
 */
export function namespaceIssueMessage(
  issues: ValidationIssue[] | null | undefined,
  field: PropertyKey
): string | undefined {
  return issues?.find((issue) => issue?.path?.[0] === field)?.message;
}

/**
 * Find the messages for a given nested field path (e.g.
 * `["contributors", 0, "role"]`) among a set of validation issues — so a
 * component can render an error next to the input it belongs to instead of a
 * toast.
 *
 * To match a literal array index, use that number, otherwise you can use `"*"`
 * to select all in the array (e.g. `["assets", "*", "url"]`)
 */
export function issueMessages(
  issues: ValidationIssue[] | null | undefined,
  path: (string | number)[]
): string[] {
  if (issues == undefined) {
    return [];
  }
  return issues
    .filter(
      (issue) =>
        issue.path.length === path.length &&
        issue.path.reduce((prev, key, idx) => {
          if (typeof key === "number") {
            if (path[idx] === "*") {
              return prev;
            }
          }
          return prev && key === path[idx];
        }, true)
    )
    .map((i) => i.message);
}
