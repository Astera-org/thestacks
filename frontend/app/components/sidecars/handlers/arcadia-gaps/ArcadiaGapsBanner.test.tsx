import AuthModal from "@/components/auth/AuthModal";
import type { ResolvedSidecar } from "@/components/sidecars/handler";
import ArcadiaGapsBanner from "@/components/sidecars/handlers/arcadia-gaps/ArcadiaGapsBanner";
import {
  arcadiaGapsHandler,
  type ArcadiaGaps
} from "@/components/sidecars/handlers/arcadia-gaps/arcadiaGapsHandler";
import { findHandler, sidecarHandlers } from "@/components/sidecars/registry";
import type { Publication } from "@/types";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

// Takes focus as the modal mounts, as the login form does.
vi.mock("@/components/auth/AuthCard", () => ({
  default: () => <input aria-label="Username" autoFocus />
}));

function renderBannerWithGaps(gaps: ArcadiaGaps["gaps"]) {
  const actions = { openComments: vi.fn(), prefillInComments: vi.fn() };
  const sidecar: ResolvedSidecar<ArcadiaGaps> = {
    id: "01JGAPS",
    type: arcadiaGapsHandler.type,
    versionNumber: 1,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    data: arcadiaGapsHandler.schema.parse({ gaps }),
    handler: arcadiaGapsHandler
  };
  render(
    <ArcadiaGapsBanner
      sidecar={sidecar}
      publication={{} as Publication}
      actions={actions}
    />
  );
  return actions;
}

describe("ArcadiaGapsBanner", () => {
  it("prefills a gap's bold title and description, quoted under an auto-generated label with their Markdown escaped, and collapses", () => {
    const actions = renderBannerWithGaps([
      { title: "First gap", description: "Why it matters" },
      {
        title: "  Is `n` > 30?\n\n**Not bold**  ",
        description: "- not a list\r\r    > not a quote"
      }
    ]);

    fireEvent.click(screen.getByRole("button", { name: "Show gaps" }));
    fireEvent.click(screen.getAllByRole("button", { name: /^Comment on/ })[1]);

    expect(actions.prefillInComments).toHaveBeenCalledExactlyOnceWith(
      [
        "Auto-generated gap:",
        "",
        "> **Is \\`n\\` \\> 30\\? \\*\\*Not bold\\*\\***",
        ">",
        "> \\- not a list",
        ">",
        "> \\> not a quote"
      ].join("\n")
    );
    expect(
      screen
        .getByRole("button", { name: "Show gaps" })
        .getAttribute("aria-expanded")
    ).toBe("false");
  });

  it("starts collapsed, shows the gap cards on expand and hides them again on collapse", () => {
    renderBannerWithGaps([{ title: "Gap", description: "Why" }]);
    expect(screen.queryAllByRole("listitem")).toHaveLength(0);
    expect(
      screen
        .getByRole("button", { name: "Show gap" })
        .getAttribute("aria-expanded")
    ).toBe("false");

    fireEvent.click(screen.getByRole("button", { name: "Show gap" }));
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
    expect(
      screen
        .getByRole("button", { name: "Hide gap" })
        .getAttribute("aria-expanded")
    ).toBe("true");

    fireEvent.click(screen.getByRole("button", { name: "Hide gap" }));
    expect(screen.queryAllByRole("listitem")).toHaveLength(0);
  });

  it("returns focus to the toggle when the sign-in modal a comment opened closes", async () => {
    renderBannerWithGaps([{ title: "Gap", description: "Why" }]);
    const signInModal = (open: boolean) => (
      <AuthModal open={open} onOpenChange={() => {}} onAuthSuccess={() => {}} />
    );
    const { rerender } = render(signInModal(false));
    const toggle = screen.getByRole("button", { name: "Show gap" });
    fireEvent.click(toggle);
    const comment = screen.getByRole("button", { name: "Comment on Gap" });
    comment.focus();
    fireEvent.click(comment);
    rerender(signInModal(true));
    await screen.findByRole("dialog");

    rerender(signInModal(false));

    await waitFor(() => expect(document.activeElement).toBe(toggle));
  });

  it("goes away when dismissed", () => {
    renderBannerWithGaps([{ title: "Gap", description: "Why" }]);

    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));

    expect(screen.queryByRole("region")).toBeNull();
  });
});

describe("arcadiaGapsHandler", () => {
  it("renders org.arcadia.gaps/v1 sidecars through the default registry", () => {
    expect(findHandler("org.arcadia.gaps/v1", sidecarHandlers)).toBe(
      arcadiaGapsHandler
    );
  });
});
