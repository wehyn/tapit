import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { AnchorHTMLAttributes } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  localMode: true,
  liveProfile: null as Record<string, unknown> | null,
  saveDraft: vi.fn(async () => ({ draftRevision: 0, imageRevision: 0, mediaRevision: 0 })),
  registeredSave: null as null | ((href?: string) => Promise<unknown>),
  guardedNavigation: vi.fn(),
  updateDemoState: vi.fn(),
  router: { push: vi.fn() },
}));

vi.mock("next/navigation", () => ({
  useRouter: () => mocks.router,
}));

// Failure modes covered by this controller test:
// - the default Profile view can regress to the old mixed single-view editor;
// - demo and live branches can drift in their view boundaries, preview, save, or publish wiring;
// - Profile can lose identity, content, or publication controls;
// - Customize can leak Profile controls or omit a visual category and its draft updates;
// - details changes can overwrite unrelated customization values when the complete draft saves;
// - legacy theme callbacks can bypass the controller or leave duplicate cards on Profile;
// - validation guidance can point to the wrong workspace or bypass guarded draft-save links;
// - media upload/crop busy state, identity-color background behavior, and publish lifecycle actions
//   can be dropped while composing the route-specific workspaces.

vi.mock("@/lib/demo/mode", () => ({
  isLocalDemoMode: () => mocks.localMode,
}));

vi.mock("convex/react", () => ({
  useQuery: () => mocks.liveProfile,
  useMutation: () => mocks.saveDraft,
  useAction: () => mocks.saveDraft,
}));

vi.mock("@/components/layout/DraftSaveContext", () => ({
  useDraftStatusReport: () => undefined,
  useDraftSaveRegistration: (handler: ((href?: string) => Promise<unknown>) | null) => {
    if (handler !== null) mocks.registeredSave = handler;
  },
  useDraftSaveLink: (href: string) => {
    mocks.guardedNavigation(href);
    return (event: Event) => event.preventDefault();
  },
}));

vi.mock("@/lib/demo/store", () => ({
  resolveDemoSessionAccess: () => ({ kind: "active", hasCardOwnerFeatures: true }),
  getDemoProfileForSession: (state: { profile: unknown }) => state.profile,
  getDemoProfiles: (state: { profiles: unknown[] }) => state.profiles,
  getDemoTheme: () => "paper",
  updateDemoProfile: (
    state: {
      profile: Record<string, unknown>;
      profiles: Record<string, unknown>[];
    },
    profileId: string,
    update: (profile: Record<string, unknown>) => Record<string, unknown>,
  ) => {
    const updateProfile = (profile: Record<string, unknown>) =>
      profile.id === profileId ? update(profile) : profile;
    return {
      ...state,
      profile: updateProfile(state.profile),
      profiles: state.profiles.map(updateProfile),
    };
  },
  useDemoSession: () => null,
  useDemoState: () => ({
    profile: mocks.liveProfile,
    profiles: [mocks.liveProfile],
    customers: [],
    cards: [],
    audits: [],
  }),
  updateDemoState: mocks.updateDemoState,
}));

vi.mock("@/lib/demo/projection", () => ({
  projectDemoPublicProfile: (
    profile: { theme: string },
    draft: Record<string, unknown> & { links: { enabled: boolean }[] },
  ) => ({
    ...draft,
    theme: profile.theme,
    links: draft.links.filter((link) => link.enabled),
  }),
}));
vi.mock("@/lib/demo/media", () => ({
  prepareDemoMediaDataUrl: vi.fn(async () => "data:image/jpeg;base64,prepared-demo-image"),
}));

vi.mock("next/image", () => ({
  default: ({ alt }: { alt?: string }) => <span role="img" aria-label={alt ?? ""} />,
}));
vi.mock("next/link", () => ({
  default: ({ children, ...props }: AnchorHTMLAttributes<HTMLAnchorElement>) => (
    <a {...props}>{children}</a>
  ),
}));

const customization = {
  preset: "warm-studio" as const,
  accent: "coral" as const,
  typeScale: "comfortable" as const,
  linkTreatment: "filled" as const,
  contentOrder: "links-first" as const,
};

const draft = {
  name: "Mara Velasquez",
  slug: "mara-velasquez",
  bio: "Designer",
  email: "mara@example.com",
  phone: "+63 917 555 0184",
  website: "https://mara.example.com",
  links: [{ id: "site", label: "Site", destination: "https://example.com", enabled: true }],
  customization,
};

const demoProfile = {
  id: "demo-profile",
  ownerId: "demo-owner",
  hasCardOwnerFeatures: true,
  status: "unpublished",
  theme: "paper",
  draft,
  published: null,
};

import { ProfileEditor } from "@/components/forms/ProfileEditor";

function renderBranch(branch: "demo" | "live", view: "profile" | "customize" = "profile") {
  mocks.localMode = branch === "demo";
  render(<ProfileEditor view={view} />);
}

function applyLastDemoUpdate() {
  const update = mocks.updateDemoState.mock.lastCall?.[0];
  if (typeof update !== "function") return undefined;
  return update({
    profile: { ...demoProfile },
    profiles: [{ ...demoProfile }],
  });
}

describe("ProfileEditor workspace boundaries", () => {
  beforeEach(() => {
    mocks.localMode = true;
    mocks.liveProfile = { ...demoProfile, _id: "live-profile" };
    mocks.saveDraft
      .mockReset()
      .mockResolvedValue({ draftRevision: 0, imageRevision: 0, mediaRevision: 0 });
    mocks.registeredSave = null;
    mocks.guardedNavigation.mockClear();
    mocks.updateDemoState.mockClear();
  });

  it.each(["demo", "live"] as const)(
    "defaults to the details Profile view in the %s branch",
    async (branch) => {
      renderBranch(branch);

      expect(screen.getByRole("heading", { name: "Your profile" })).toBeVisible();
      for (const heading of ["Basics", "Profile link"]) {
        expect(screen.getByRole("heading", { name: heading })).toBeVisible();
      }
      expect(screen.getByRole("heading", { name: "Preview" })).toBeVisible();
      expect(screen.queryByText("Public URL")).not.toBeInTheDocument();
      expect(screen.getByLabelText("Name")).toHaveValue("Mara Velasquez");
      expect(screen.getByLabelText("Email")).toHaveValue("mara@example.com");
      expect(screen.getByRole("button", { name: "About or Services" })).toHaveAttribute(
        "aria-expanded",
        "false",
      );
      expect(screen.queryByRole("tab")).not.toBeInTheDocument();
      expect(screen.queryByText("Colors", { selector: "legend" })).not.toBeInTheDocument();
      expect(screen.queryByLabelText("Upload background image")).not.toBeInTheDocument();
      expect(screen.queryByText("Content order", { selector: "legend" })).not.toBeInTheDocument();
      expect(screen.queryByRole("radio", { name: "Moss" })).not.toBeInTheDocument();
    },
  );

  it("reports a pending save when navigation is requested during a live profile save", async () => {
    const user = userEvent.setup();
    mocks.localMode = false;
    mocks.saveDraft
      .mockImplementationOnce(() => new Promise(() => undefined))
      .mockResolvedValueOnce({ draftRevision: 1, imageRevision: 0, mediaRevision: 0 });
    renderBranch("live");

    await user.clear(screen.getByLabelText("Bio or role"));
    await user.type(screen.getByLabelText("Bio or role"), "Updated bio");
    const saveButton = screen.getByRole("button", { name: "Save draft" });
    await user.click(saveButton);
    await waitFor(() => expect(mocks.saveDraft).toHaveBeenCalledOnce());
    await waitFor(() => expect(saveButton).toBeDisabled());

    const saveForNavigation = mocks.registeredSave;
    if (saveForNavigation === null)
      throw new Error("The profile editor did not register draft save.");
    let outcome: unknown;
    await act(async () => {
      outcome = await saveForNavigation("/app/links");
    });

    expect(outcome).toEqual({ kind: "deferred", reason: "pending-save" });
    expect(mocks.saveDraft).toHaveBeenCalledOnce();
  });

  it.each(["demo", "live"] as const)(
    "keeps visual controls on Customize in the %s branch",
    (branch) => {
      renderBranch(branch, "customize");

      expect(screen.getByRole("heading", { name: "Customize your profile" })).toBeVisible();
      expect(
        screen.queryByText("Tune the look and feel of your public profile."),
      ).not.toBeInTheDocument();
      expect(screen.getAllByRole("tab").map((tab) => tab.textContent?.trim())).toEqual([
        "Theme",
        "Style",
        "Layout",
      ]);
      expect(screen.getByText("Theme", { selector: "legend" })).toBeVisible();
      expect(screen.getByText("Colors", { selector: "legend" })).toBeVisible();
      expect(screen.queryByRole("heading", { name: "Basics" })).not.toBeInTheDocument();
      expect(screen.queryByRole("heading", { name: "Publication" })).not.toBeInTheDocument();
      expect(screen.queryByLabelText("Name")).not.toBeInTheDocument();
      expect(screen.queryByLabelText("Email")).not.toBeInTheDocument();
      expect(screen.queryByRole("radio", { name: "About" })).not.toBeInTheDocument();
    },
  );

  it.each(["demo", "live"] as const)(
    "updates the preview and saves the complete customization draft from Customize in %s",
    async (branch) => {
      const user = userEvent.setup();
      renderBranch(branch, "customize");
      const previewAccent = () =>
        screen
          .getByRole("link", { name: "Site" })
          .closest<HTMLElement>('[style*="--tapit-accent"]')
          ?.style.getPropertyValue("--tapit-accent");
      expect(previewAccent()).toBe("#a84431");

      await user.click(screen.getByRole("button", { name: "Theme accent color" }));

      expect(screen.getByRole("button", { name: "Theme accent color" })).toHaveAttribute(
        "aria-pressed",
        "true",
      );
      expect(previewAccent()).toBe("#3e806d");
      const save = screen.getByRole("button", { name: "Save draft" });
      expect(save).toBeEnabled();
      await user.click(save);

      if (branch === "demo") {
        expect(mocks.updateDemoState).toHaveBeenCalled();
        expect(applyLastDemoUpdate()).toMatchObject({
          profile: {
            draft: expect.objectContaining({
              name: "Mara Velasquez",
              slug: "mara-velasquez",
              email: "mara@example.com",
              customization: expect.objectContaining({ accent: "jade" }),
            }),
          },
        });
      } else {
        expect(mocks.saveDraft).toHaveBeenCalledWith({
          expectedDraftRevision: 0,
          expectedImageRevision: 0,
          expectedMediaRevision: 0,
          profileId: "live-profile",
          draft: expect.objectContaining({
            name: "Mara Velasquez",
            slug: "mara-velasquez",
            bio: "Designer",
            email: "mara@example.com",
            phone: "+63 917 555 0184",
            website: "https://mara.example.com",
            links: [expect.objectContaining({ id: "site", enabled: true })],
            customization: expect.objectContaining({ accent: "jade" }),
          }),
        });
      }
    },
  );

  it.each(["demo", "live"] as const)(
    "shows save feedback in the Customize workspace in %s",
    async (branch) => {
      const user = userEvent.setup();
      renderBranch(branch, "customize");

      await user.click(screen.getByRole("button", { name: "Theme accent color" }));
      await user.click(screen.getByRole("button", { name: "Save draft" }));

      expect(
        await screen.findByText("Draft saved. Visitors still see the last published version."),
      ).toBeVisible();
    },
  );

  it.each(["demo", "live"] as const)(
    "keeps the default identity colors aligned with the public profile in %s",
    (branch) => {
      renderBranch(branch, "customize");

      expect(screen.getByRole("heading", { name: "Mara Velasquez" })).toHaveStyle({
        color: "#2c2420",
      });
    },
  );

  it.each(["demo", "live"] as const)(
    "keeps About/Services, name, bio, and customization values together in %s",
    async (branch) => {
      const user = userEvent.setup();
      renderBranch(branch, "profile");

      await user.type(screen.getByLabelText("Name"), " Studio");
      await user.clear(screen.getByLabelText("Bio or role"));
      await user.type(screen.getByLabelText("Bio or role"), "Designer and maker");
      await user.click(screen.getByRole("button", { name: "About or Services" }));
      await user.click(screen.getByRole("radio", { name: "Services" }));
      await user.click(screen.getByRole("button", { name: "Add service" }));

      await user.click(screen.getByRole("button", { name: "Save draft" }));

      const expectedDraft = expect.objectContaining({
        name: "Mara Velasquez Studio",
        bio: "Designer and maker",
        customization: expect.objectContaining({
          accent: "coral",
          section: { kind: "services", body: "", items: [""] },
        }),
      });
      if (branch === "demo") {
        expect(applyLastDemoUpdate()).toMatchObject({
          profile: { draft: expectedDraft },
        });
      } else {
        expect(mocks.saveDraft).toHaveBeenCalledWith({
          expectedDraftRevision: 0,
          expectedImageRevision: 0,
          expectedMediaRevision: 0,
          profileId: "live-profile",
          draft: expectedDraft,
        });
      }
    },
  );

  it.each(["demo", "live"] as const)(
    "keeps profile presets functional only in Customize for %s",
    async (branch) => {
      const user = userEvent.setup();
      mocks.liveProfile = {
        ...demoProfile,
        _id: "live-profile",
        draft: { ...draft, customization: undefined },
      };
      renderBranch(branch, "customize");

      expect(screen.getByText("Theme", { selector: "legend" })).toBeVisible();
      expect(screen.getByRole("radio", { name: "Soft Precision (Paper)" })).toBeChecked();
      expect(screen.getByText("Moss", { exact: true })).toBeVisible();
      expect(screen.getByText("Night", { exact: true })).toBeVisible();
      expect(screen.getByText("Warm Studio", { exact: true })).toBeVisible();
      expect(screen.getByRole("tab", { name: "Theme" })).toBeEnabled();
      expect(screen.getByRole("tab", { name: "Style" })).toBeEnabled();
      expect(screen.getByRole("tab", { name: "Layout" })).toBeEnabled();
      expect(screen.queryByRole("heading", { name: "Basics" })).not.toBeInTheDocument();

      await user.click(screen.getByRole("radio", { name: "Moss" }));
      const save = screen.getByRole("button", { name: "Save draft" });
      expect(save).toBeEnabled();
      await user.click(save);

      if (branch === "demo") {
        expect(mocks.updateDemoState).toHaveBeenCalled();
        expect(applyLastDemoUpdate()).toMatchObject({
          profile: {
            theme: "paper",
            draft: expect.objectContaining({
              theme: "moss",
              customization: expect.objectContaining({ preset: "moss" }),
            }),
          },
        });
      } else {
        expect(mocks.saveDraft).toHaveBeenCalledWith(
          expect.objectContaining({
            expectedDraftRevision: 0,
            draft: expect.objectContaining({
              theme: "moss",
              customization: expect.objectContaining({ preset: "moss" }),
            }),
          }),
        );
      }
    },
  );

  it.each(["demo", "live"] as const)(
    "opens a linked media section inside Layout in %s",
    async (branch) => {
      mocks.localMode = branch === "demo";
      const { rerender } = render(
        <ProfileEditor initialCustomizationCategory="slideshow" view="customize" />,
      );
      const section = (name: string) =>
        screen.getByRole("heading", { name }).closest("[data-media-section]");

      expect(screen.getByRole("tab", { name: "Layout" })).toHaveAttribute("aria-selected", "true");
      await waitFor(() => expect(section("Slideshow")).toHaveFocus());

      rerender(<ProfileEditor initialCustomizationCategory="media" view="customize" />);
      await waitFor(() => expect(section("Background image")).toHaveFocus());
    },
  );

  it("does not duplicate legacy theme controls on Profile", () => {
    mocks.liveProfile = {
      ...demoProfile,
      draft: { ...draft, customization: undefined },
    };
    render(<ProfileEditor view="profile" />);

    expect(screen.getByRole("heading", { name: "Basics" })).toBeVisible();
    expect(screen.queryByText("Theme", { selector: "legend" })).not.toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: "Soft Precision (Paper)" })).not.toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: "Moss" })).not.toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: "Night" })).not.toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: "Warm Studio" })).not.toBeInTheDocument();
  });

  it("offers guarded Customize navigation for customization errors", () => {
    mocks.liveProfile = {
      ...demoProfile,
      draft: {
        ...draft,
        theme: "custom",
        customization: {
          ...customization,
          preset: "custom",
          customColors: {
            canvas: "#ffffff",
            surface: "#ffffff",
            ink: "#cccccc",
            accent: "#315fe4",
          },
        },
      },
    };
    render(<ProfileEditor view="profile" />);

    expect(
      screen.getByText("Some customization settings need attention before you can publish."),
    ).toBeVisible();
    expect(screen.getByRole("link", { name: "Open Customize" })).toHaveAttribute(
      "href",
      "/app/customize",
    );
    expect(mocks.guardedNavigation).toHaveBeenCalledWith("/app/customize");
  });

  it("offers guarded Profile navigation for profile errors", () => {
    mocks.liveProfile = {
      ...demoProfile,
      draft: { ...draft, name: "" },
    };
    render(<ProfileEditor view="customize" />);

    expect(screen.getByText("A nonblank profile name is required.")).toBeVisible();
    expect(screen.getByRole("link", { name: "Open Profile" })).toHaveAttribute(
      "href",
      "/app/profile",
    );
    expect(mocks.guardedNavigation).toHaveBeenCalledWith("/app/profile");
  });

  it("projects identity colors and permits white text when Customize has a background", async () => {
    const user = userEvent.setup();
    mocks.liveProfile = {
      ...demoProfile,
      draft: {
        ...draft,
        media: {
          heroHeight: 320,
          autoplay: true,
          background: {
            assetId: "background",
            altText: "Backdrop",
            positionX: 50,
            positionY: 50,
          },
          slideshow: [],
        },
      },
    };
    render(<ProfileEditor view="customize" />);

    await user.click(screen.getByRole("button", { name: "Choose custom name color" }));
    const nameHex = screen.getByLabelText("Name custom hex color");
    await user.clear(nameHex);
    await user.type(nameHex, "#ffffff");

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Mara Velasquez" })).toHaveStyle({
      color: "#ffffff",
    });
    expect(screen.getByRole("button", { name: "Save draft" })).toBeEnabled();
  });

  it.each(["demo", "live"] as const)(
    "publishes the complete draft from Profile in the %s branch",
    async (branch) => {
      renderBranch(branch, "profile");

      fireEvent.click(screen.getByRole("button", { name: "Publish" }));

      if (branch === "demo") {
        expect(mocks.updateDemoState).toHaveBeenCalled();
      } else {
        await waitFor(() => expect(mocks.saveDraft).toHaveBeenCalled());
        expect(mocks.saveDraft).toHaveBeenCalledWith(
          expect.objectContaining({ profileId: "live-profile" }),
        );
      }
      expect(
        screen.queryByText("Profile published. Your active card paths now show this version."),
      ).not.toBeInTheDocument();
    },
  );

  it.each(["demo", "live"] as const)(
    "keeps Unpublish on Account instead of Profile in the %s branch",
    async (branch) => {
      mocks.liveProfile = {
        ...demoProfile,
        _id: "live-profile",
        status: "published",
        published: { ...draft, publishedAt: Date.now() },
      };
      renderBranch(branch, "profile");

      expect(screen.queryByRole("button", { name: "Unpublish" })).not.toBeInTheDocument();
    },
  );

  it("keeps profile-photo crop available on Profile while visual media stays on Customize", async () => {
    const user = userEvent.setup();
    render(<ProfileEditor />);

    fireEvent.change(screen.getByLabelText("Profile photo or logo"), {
      target: { files: [new File(["photo"], "profile.png", { type: "image/png" })] },
    });

    expect(await screen.findByRole("dialog", { name: "Adjust profile photo" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog", { name: "Adjust profile photo" })).not.toBeInTheDocument();
  });

  it("keeps media upload on Customize and disables save while busy", async () => {
    const user = userEvent.setup();
    mocks.localMode = true;
    render(<ProfileEditor view="customize" />);

    await user.click(screen.getByRole("tab", { name: "Layout" }));
    const validPng = Uint8Array.from(
      atob(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
      ),
      (character) => character.charCodeAt(0),
    );
    fireEvent.change(screen.getByLabelText("Upload background image"), {
      target: { files: [new File([validPng], "background.png", { type: "image/png" })] },
    });

    expect(screen.getByRole("button", { name: "Save draft" })).toBeDisabled();
    const altField = await screen.findByLabelText("Background image description");
    fireEvent.change(altField, { target: { value: "Demo backdrop" } });
    await waitFor(() => {
      expect(
        screen
          .getAllByRole("img", { name: "Demo backdrop" })
          .some((image) => image.getAttribute("style")?.includes("data:image/")),
      ).toBe(true);
    });

    expect(screen.getByRole("button", { name: "Save draft" })).toBeEnabled();
  });
});
