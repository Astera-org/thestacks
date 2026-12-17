import { isHashOnlyTarget } from "@/lib/navigation";
import { useCallback, useLayoutEffect, useRef } from "react";
import {
  useLocation,
  useNavigate,
  type NavigateFunction,
  type NavigateOptions,
  type To
} from "react-router";

/** `useNavigate` with the page transition applied. Importing `useNavigate` directly is an ESLint error. */
export default function useAppNavigate(): NavigateFunction {
  const navigate = useNavigate();
  // Read when navigating, so `navigate` keeps one identity as the query
  // changes and effects that depend on it don't re-run.
  const { search } = useLocation();
  const searchRef = useRef(search);
  useLayoutEffect(() => {
    searchRef.current = search;
  });

  return useCallback(
    (to: To | number, options?: NavigateOptions) => {
      // React Router only accepts the option alongside a target, not a delta.
      if (typeof to === "number") return navigate(to);

      const isHashOnly = isHashOnlyTarget(to);
      // Keep the query when a hash-only target gives none, as a `#hash` link
      // does in the browser; React Router would drop it (e.g. a publication's
      // `?body=`). An explicit `search: ""` clears it.
      const keepsQuery =
        isHashOnly && (typeof to === "string" || to.search === undefined);
      const target = !keepsQuery
        ? to
        : typeof to === "string"
          ? { search: searchRef.current, hash: to }
          : { ...to, search: searchRef.current };
      return navigate(target, { viewTransition: !isHashOnly, ...options });
    },
    [navigate]
  );
}
