import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { ProfileWorkspaceFrame } from "../../src/components/forms/ProfileWorkspaceFrame";
import { DraftSaveProvider } from "../../src/components/layout/DraftSaveContext";
import { projectPublicProfile } from "../../src/lib/domain";
import { createDefaultDemoState } from "../../src/lib/demo/fixtures";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

const defaultProfile = createDefaultDemoState().profiles[0];
const defaultProjection =
  defaultProfile === undefined ? null : projectPublicProfile(defaultProfile);

function renderEditorPreview(
  customization?: NonNullable<typeof defaultProjection>["customization"],
) {
  if (defaultProjection === null) throw new Error("The demo profile fixture is missing.");

  render(
    <ProfileWorkspaceFrame
      controls={<div />}
      hasDraftChanges={false}
      hasPublishedProfile
      onPublish={() => {}}
      onSave={() => {}}
      preview={{ ...defaultProjection, customization }}
      profileUrl="/mara-velasquez"
      publishDisabled
      publishLabel="Publish profile"
      saveDisabled
      title="Your profile"
    />,
  );

  const mobilePreview = screen.getByRole("group", { name: "Mobile web profile preview" });
  const profilePanel = mobilePreview.querySelector("section");
  if (profilePanel === null) throw new Error("The profile preview panel is missing.");

  return { mobilePreview, profilePanel };
}

describe("profile workspace mobile preview", () => {
  it("uses the published mobile spacing and card for the default theme", () => {
    const { mobilePreview, profilePanel } = renderEditorPreview(undefined);

    expect(within(mobilePreview).queryByText("Powered by Tapit")).not.toBeInTheDocument();
    expect(profilePanel).toHaveClass("flex", "flex-col", "min-h-full");
    expect(profilePanel).toHaveClass("rounded-card", "shadow-card");
    expect(profilePanel).not.toHaveClass("border");
    const profileLinks = within(mobilePreview).getByRole("list", { name: "Profile links" });
    expect(profileLinks).toHaveClass("gap-3");
    expect(profileLinks.parentElement?.parentElement?.parentElement).toHaveClass(
      "mt-8",
      "grid",
      "gap-4",
    );
    expect(within(mobilePreview).getByRole("link", { name: "LinkedIn" })).toHaveClass(
      "min-h-11",
      "px-4",
      "py-2",
      "text-sm",
    );
  });

  it("keeps Warm Studio edge-to-edge while using the published mobile spacing", () => {
    const { mobilePreview, profilePanel } = renderEditorPreview({
      preset: "warm-studio",
      accent: "coral",
      typeScale: "comfortable",
      linkTreatment: "outlined",
      contentOrder: "links-first",
    });

    expect(within(mobilePreview).queryByText("Powered by Tapit")).not.toBeInTheDocument();
    expect(profilePanel).toHaveClass("flex", "flex-col", "min-h-full");
    expect(profilePanel).toHaveClass("rounded-none", "border-0");
    const profileLinks = within(mobilePreview).getByRole("list", { name: "Profile links" });
    expect(profileLinks).toHaveClass("gap-3");
    expect(profileLinks.parentElement?.parentElement?.parentElement).toHaveClass(
      "mt-6",
      "grid",
      "gap-4",
    );
    expect(within(mobilePreview).getByRole("link", { name: "LinkedIn" })).toHaveClass(
      "min-h-11",
      "px-4",
      "py-2",
      "text-sm",
    );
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
