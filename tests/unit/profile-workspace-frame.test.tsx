import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ProfileWorkspaceFrame } from "../../src/components/forms/ProfileWorkspaceFrame";
import { DraftSaveProvider } from "../../src/components/layout/DraftSaveContext";
import { PublicProfile } from "../../src/components/profile/PublicProfile";
import { projectPublicProfile } from "../../src/lib/domain";
import { createDefaultDemoState } from "../../src/lib/demo/fixtures";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

const defaultProfile = createDefaultDemoState().profiles[0];
const defaultProjection =
  defaultProfile === undefined ? null : projectPublicProfile(defaultProfile);

function renderEditorPreview(
  customization?: NonNullable<typeof defaultProjection>["customization"],
  keepPreviewVisible = false,
) {
  if (defaultProjection === null) throw new Error("The demo profile fixture is missing.");

  const profile = { ...defaultProjection, customization };
  render(
    <ProfileWorkspaceFrame
      controls={<div>Editor controls</div>}
      hasDraftChanges={false}
      hasPublishedProfile
      keepPreviewVisible={keepPreviewVisible}
      onPublish={() => {}}
      onSave={() => {}}
      preview={profile}
      profileUrl="/mara-velasquez"
      publishDisabled
      publishLabel="Publish profile"
      saveDisabled
      title="Your profile"
    />,
  );

  return profile;
}

/** Mocks the viewport width for `min-width` queries and returns a resize function. */
function mockViewport(initialWidth: number) {
  let width = initialWidth;
  const listeners = new Set<() => void>();
  vi.spyOn(window, "matchMedia").mockImplementation((media) => {
    const minimum = Number(/min-width:\s*(\d+)px/.exec(media)?.[1]);
    return {
      get matches() {
        return width >= minimum;
      },
      media,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: (_: string, listener: () => void) => listeners.add(listener),
      removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
      dispatchEvent: () => false,
    } as unknown as MediaQueryList;
  });
  return (nextWidth: number) =>
    act(() => {
      width = nextWidth;
      listeners.forEach((listener) => listener());
    });
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("profile workspace preview", () => {
  it.each([
    ["the default theme", undefined, "#f4f6fa"],
    [
      "Warm Studio",
      {
        preset: "warm-studio",
        accent: "coral",
        typeScale: "comfortable",
        linkTreatment: "outlined",
        contentOrder: "links-first",
      },
      "#fbf6ef",
    ],
  ] as const)("shows %s exactly as it is published", (_, customization, pageColor) => {
    const profile = renderEditorPreview(customization);
    const mobilePreview = screen.getByRole("group", { name: "Mobile web profile preview" });
    const previewRoot = mobilePreview.querySelector<HTMLElement>(".tapit-profile-entry");
    const published = render(<PublicProfile profile={profile} trackView={false} />);
    const publishedRoot = within(published.container).getByRole("main");

    expect(within(mobilePreview).queryByText("Powered by Tapit")).not.toBeInTheDocument();
    expect(previewRoot?.style.getPropertyValue("--tapit-paper")).toBe(pageColor);
    expect(previewRoot?.getAttribute("style")).toBe(publishedRoot.getAttribute("style"));
    expect(previewRoot?.querySelector("section")?.innerHTML.replace(/(<\/?)h2\b/g, "$1h1")).toBe(
      publishedRoot.querySelector("section")?.innerHTML,
    );
  });

  it("switches between the phone and desktop screen sizes", async () => {
    mockViewport(1440);
    const user = userEvent.setup();
    renderEditorPreview(undefined, true);
    const toggle = within(screen.getByRole("group", { name: "Preview size" }));
    const phone = toggle.getByRole("button", { name: "Phone" });
    const desktop = toggle.getByRole("button", { name: "Desktop" });

    expect(phone).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("group", { name: "Mobile web profile preview" })).toHaveStyle({
      height: "780px",
      width: "360px",
    });

    await user.click(desktop);
    expect(desktop).toHaveAttribute("aria-pressed", "true");
    expect(phone).toHaveAttribute("aria-pressed", "false");
    expect(screen.queryByRole("group", { name: "Mobile web profile preview" })).toBeNull();
    const desktopPreview = screen.getByRole("group", { name: "Desktop web profile preview" });
    expect(desktopPreview).toHaveStyle({ height: "780px", width: "1120px" });
    expect(
      within(desktopPreview).getByRole("heading", { name: defaultProjection!.name }),
    ).toBeVisible();

    await user.click(phone);
    expect(screen.getByRole("group", { name: "Mobile web profile preview" })).toHaveStyle({
      width: "360px",
    });
  });

  it("keeps a compact phone preview beside the controls below 1280px", async () => {
    const resizeTo = mockViewport(1279);
    const user = userEvent.setup();
    renderEditorPreview(undefined, true);
    const frame = screen.getByTestId("profile-preview-frame");
    const view = within(screen.getByRole("group", { name: "Your profile view" }));
    const compactScale = "scale(0.42)";

    expect(screen.getByText("Editor controls")).toBeVisible();
    expect(frame.style.height).toBe("232px");
    expect(screen.getByRole("group", { name: "Mobile web profile preview" })).toHaveStyle({
      transform: compactScale,
      width: "360px",
    });

    // The full preview takes over when it is opened, and can show the desktop size.
    await user.click(view.getByRole("button", { name: "Preview" }));
    expect(frame.style.height).toBe("780px");
    await user.click(screen.getByRole("button", { name: "Desktop" }));
    expect(screen.getByRole("group", { name: "Desktop web profile preview" })).toBeInTheDocument();

    // Editing on a small screen always goes back to the compact phone.
    await user.click(view.getByRole("button", { name: "Edit" }));
    expect(screen.getByRole("group", { name: "Mobile web profile preview" })).toHaveStyle({
      transform: compactScale,
    });

    resizeTo(1280);
    expect(
      screen.getByRole("group", { name: "Desktop web profile preview" }).style.transform,
    ).not.toBe(compactScale);
  });

  it("does not use the compact preview unless the page asks for it", () => {
    mockViewport(390);
    renderEditorPreview();
    expect(screen.getByTestId("profile-preview-frame").style.height).toBe("780px");
  });
});

describe("profile publication requirements", () => {
  it("keeps unmet requirements closed until Publish is clicked", async () => {
    const user = userEvent.setup();
    const onPublish = vi.fn();
    render(
      <DraftSaveProvider>
        <ProfileWorkspaceFrame
          controls={<div />}
          hasDraftChanges
          hasPublishedProfile={false}
          onPublish={onPublish}
          onSave={() => {}}
          preview={defaultProjection}
          profileUrl="/mara-velasquez"
          publishDisabled={false}
          publishLabel="Publish profile"
          publishRequirements={[
            {
              id: "website",
              kind: "links",
              message: "Add a link before publishing.",
              href: "/app/links",
              actionLabel: "Open Links",
            },
          ]}
          saveDisabled={false}
          title="Your profile"
        />
      </DraftSaveProvider>,
    );

    expect(document.querySelector('[data-navigation-tour-ready="true"]')).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Publish profile" }));
    expect(screen.getByRole("dialog")).toHaveTextContent("Add a link before publishing.");
    expect(onPublish).not.toHaveBeenCalled();
  });

  it("publishes when there are no unmet requirements", async () => {
    const user = userEvent.setup();
    const onPublish = vi.fn();
    render(
      <DraftSaveProvider>
        <ProfileWorkspaceFrame
          controls={<div />}
          hasDraftChanges
          hasPublishedProfile={false}
          onPublish={onPublish}
          onSave={() => {}}
          preview={defaultProjection}
          profileUrl="/mara-velasquez"
          publishDisabled={false}
          publishLabel="Publish profile"
          saveDisabled={false}
          title="Your profile"
        />
      </DraftSaveProvider>,
    );

    expect(document.querySelector('[data-navigation-tour-ready="true"]')).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Publish profile" }));
    expect(onPublish).toHaveBeenCalledOnce();
  });
});
