import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createMemoryRouter, RouterProvider, type To } from "react-router";
import { describe, expect, it } from "vitest";
import useAppNavigate from "./useAppNavigate";

function NavigateButton({ to }: { to: To }) {
  const navigate = useAppNavigate();
  return <button onClick={() => navigate(to)}>Go</button>;
}

/** Navigates to `to` from a page whose URL has a query. */
async function locationAfterNavigating(to: To) {
  const router = createMemoryRouter(
    [{ path: "*", element: <NavigateButton to={to} /> }],
    { initialEntries: ["/publications/ravens?body=r1"] }
  );
  render(<RouterProvider router={router} />);

  fireEvent.click(screen.getByRole("button", { name: "Go" }));
  await waitFor(() => expect(router.state.location.hash).not.toBe(""));
  return router.state.location;
}

describe("useAppNavigate", () => {
  it.each<[string, To]>([
    ["a hash string", "#notes"],
    ["a hash-only path object", { hash: "notes" }]
  ])("keeps the query for %s", async (_, to) => {
    expect(await locationAfterNavigating(to)).toMatchObject({
      pathname: "/publications/ravens",
      search: "?body=r1",
      hash: "#notes"
    });
  });

  it.each<[string, To, string]>([
    ["a pathname", { pathname: "/other", hash: "notes" }, ""],
    ["its own query", { search: "?ref=b", hash: "notes" }, "?ref=b"],
    ["an empty query, which clears it", { search: "", hash: "notes" }, ""]
  ])("leaves the query to a target with %s", async (_, to, search) => {
    expect((await locationAfterNavigating(to)).search).toBe(search);
  });
});
