import { ContributorV1 } from "@/types/v1";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import ContribRow from "./ContribRow";

function renderRow(contributor: ContributorV1) {
  render(
    <ContribRow
      candidateOrgs={[]}
      contributor={contributor}
      dropPosition={null}
      isDragging={false}
      onChange={vi.fn()}
      onDragEnd={vi.fn()}
      onDragOver={vi.fn()}
      onDragStart={vi.fn()}
      onDrop={vi.fn()}
      onRemove={vi.fn()}
    />
  );
}

describe("ContribRow", () => {
  it("names a contributor whose first name is missing by the rest", () => {
    renderRow({
      userId: "u1",
      roles: [],
      firstName: null,
      lastName: "Doe",
      avatar: null,
      inByline: null,
      priority: null,
      affiliations: [],
      orcid: null,
      username: "doe_username",
    });

    expect(screen.queryByText(/null/)).toBeNull();
    expect(screen.getByText("Doe")).toBeDefined();
    expect(screen.getAllByRole("button", { name: "Remove Doe" })).not.toEqual(
      []
    );
    expect(screen.getByText("D")).toBeDefined();
  });
});
