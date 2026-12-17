import type { AnySidecarHandler } from "@/components/sidecars/handler";
import { arcadiaGapsHandler } from "@/components/sidecars/handlers/arcadia-gaps/arcadiaGapsHandler";

/**
 * Every sidecar handler, listed here by hand. Each lives in its own folder
 * under `handlers/`; its schema loads with this list, its component lazily.
 */
export const sidecarHandlers: readonly AnySidecarHandler[] = [
  arcadiaGapsHandler
];

/**
 * The handler for a sidecar type: one naming that exact type, else one naming
 * the type without its `/version` suffix. Unknown types have none.
 */
export function findHandler(
  type: string,
  handlers: readonly AnySidecarHandler[]
): AnySidecarHandler | undefined {
  const unversioned = type.split("/")[0];
  return (
    handlers.find((handler) => handler.type === type) ??
    handlers.find((handler) => handler.type === unversioned)
  );
}
