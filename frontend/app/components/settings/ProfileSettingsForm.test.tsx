import type { User } from "@/types";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ProfileSettingsForm from "./ProfileSettingsForm";

const mocks = vi.hoisted(() => ({
  link: vi.fn(),
  toastError: vi.fn()
}));

vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ setUser: vi.fn() })
}));

vi.mock("@/lib/authClient", () => ({
  authClient: { oauth2: { link: mocks.link } },
  getAuthErrorMessage: (error: { message?: string }, fallback: string) =>
    error.message ?? fallback
}));

vi.mock("@/api/users", () => ({
  updateUser: vi.fn(),
  uploadUserAvatar: vi.fn()
}));

vi.mock("sonner", () => ({
  toast: { error: mocks.toastError, success: vi.fn() }
}));

function buildUser(overrides: Partial<User> = {}): User {
  return {
    id: 1,
    username: "ada",
    first_name: "Ada",
    last_name: "Lovelace",
    email: "ada@example.com",
    orcid: null,
    profile: "",
    avatar: null,
    ...overrides
  } as User;
}

function renderForm(user: User) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ProfileSettingsForm user={user} />
    </QueryClientProvider>
  );
}

const orcidControl = () => screen.getByTestId("orcid-link-button");

beforeEach(() => {
  vi.clearAllMocks();
});

describe("ProfileSettingsForm ORCID", () => {
  it("shows a linked iD as a link to the ORCID profile page", () => {
    const orcid = "0000-0001-2345-6789";
    renderForm(buildUser({ orcid }));

    expect(orcidControl().textContent).toBe(orcid);
    expect(orcidControl().getAttribute("href")).toBe(
      `https://orcid.org/${orcid}`
    );
  });

  it("offers to link an ORCID iD when none is linked", async () => {
    mocks.link.mockResolvedValue({ error: null });
    renderForm(buildUser());

    expect(orcidControl().textContent).toBe("Link ORCID iD");
    await act(async () => {
      fireEvent.click(orcidControl());
    });

    expect(mocks.link).toHaveBeenCalledWith({
      providerId: "orcid",
      callbackURL: window.location.href
    });
  });

  it("shows the error and re-enables the button when linking fails", async () => {
    mocks.link.mockResolvedValue({
      error: { message: "Mock ORCID link failure" }
    });
    renderForm(buildUser());

    await act(async () => {
      fireEvent.click(orcidControl());
    });

    expect(mocks.toastError).toHaveBeenCalledWith("Mock ORCID link failure");
    expect((orcidControl() as HTMLButtonElement).disabled).toBe(false);
    expect(orcidControl().textContent).toBe("Link ORCID iD");
  });
});
