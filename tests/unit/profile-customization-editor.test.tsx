import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { Id } from "../../convex/_generated/dataModel";
import { ProfileCustomizationEditor } from "../../src/components/forms/ProfileCustomizationEditor";
import type { ProfileTheme } from "../../src/lib/domain";
import {
  DEFAULT_CUSTOM_PROFILE_CUSTOMIZATION,
  DEFAULT_WARM_STUDIO_CUSTOMIZATION,
  PROFILE_STYLE_FIELDS,
  validateProfileCustomization,
  validateProfileThemeColors,
  type ProfileCustomization,
} from "../../src/lib/profile-customization";
import type { ProfileMediaPresentation } from "../../src/lib/profile-media";
import {
  classifyProfileWorkspaceError,
  parseProfileCustomizationCategory,
  profileCustomizationTab,
} from "../../src/lib/profile-workspace";

const backgroundMedia = {
  heroHeight: 320,
  autoplay: true,
  background: {
    assetId: "background" as Id<"profileMediaAssets">,
    altText: "Backdrop",
    positionX: 50,
    positionY: 50,
  },
  slideshow: [],
} satisfies ProfileMediaPresentation;

function lastChange(onChange: ReturnType<typeof vi.fn>): ProfileCustomization {
  return onChange.mock.lastCall?.[0] as ProfileCustomization;
}

const ADJUSTED_NOTE = "Adjusted slightly so it stays readable on this theme.";

const mediaHandlers = {
  onMediaChange: vi.fn(),
  onMediaUpload: vi.fn(async () => ({
    assetId: "uploaded" as Id<"profileMediaAssets">,
    altText: "Uploaded background",
  })),
};

function ControlledEditor({
  hasCardOwnerFeatures,
  initial = DEFAULT_WARM_STUDIO_CUSTOMIZATION,
  initialTheme,
  media: initialMedia,
  onChange,
  onThemeChange,
}: {
  hasCardOwnerFeatures?: boolean;
  initial?: ProfileCustomization;
  initialTheme?: ProfileTheme;
  media?: ProfileMediaPresentation;
  onChange: ReturnType<typeof vi.fn>;
  onThemeChange?: (theme: ProfileTheme) => void;
}) {
  const [customization, setCustomization] = useState<ProfileCustomization | undefined>(initial);
  const [theme, setTheme] = useState<ProfileTheme | undefined>(initialTheme);
  const [media, setMedia] = useState<ProfileMediaPresentation | undefined>(initialMedia);
  return (
    <ProfileCustomizationEditor
      customization={customization}
      errors={validateProfileCustomization(customization)}
      hasCardOwnerFeatures={hasCardOwnerFeatures}
      media={media}
      onChange={(next) => {
        (onChange as unknown as (value: ProfileCustomization | undefined) => void)(next);
        setCustomization(next);
      }}
      onMediaChange={setMedia}
      onThemeChange={(next) => {
        onThemeChange?.(next);
        setTheme(next);
      }}
      theme={theme}
    />
  );
}

function mediaSection(name: "Background image" | "Slideshow") {
  return screen.getByRole("heading", { name }).closest("[data-media-section]");
}

describe("ProfileCustomizationEditor", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("renders the three tabs in order, starts on Theme, and switches panels", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<ControlledEditor onChange={onChange} />);

    expect(screen.getAllByRole("tab").map((tab) => tab.textContent?.trim())).toEqual([
      "Theme",
      "Style",
      "Layout",
    ]);
    expect(screen.getByRole("tablist", { name: "Customization categories" })).toHaveAttribute(
      "aria-orientation",
      "horizontal",
    );
    expect(screen.getByRole("tab", { name: "Theme" })).toHaveAttribute("aria-selected", "true");
    const themePanel = screen.getByRole("tabpanel");
    expect(themePanel).toHaveAttribute(
      "aria-labelledby",
      screen.getByRole("tab", { name: "Theme" }).id,
    );
    for (const tab of screen.getAllByRole("tab")) {
      expect(tab).toHaveAttribute("aria-controls");
      expect(document.getElementById(tab.getAttribute("aria-controls")!)).toBeInTheDocument();
    }
    expect(screen.getAllByRole("tabpanel", { hidden: true })).toHaveLength(3);
    expect(screen.getByRole("button", { name: "Default name color" })).toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: "Style" }));
    expect(screen.getByRole("tab", { name: "Style" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tabpanel")).toHaveAttribute(
      "aria-labelledby",
      screen.getByRole("tab", { name: "Style" }).id,
    );
    expect(screen.getByRole("radio", { name: "Comfortable" })).toBeInTheDocument();
    expect(screen.getByRole("tabpanel")).toHaveFocus();

    await user.click(screen.getByRole("tab", { name: "Layout" }));
    expect(screen.getByText("About/Services", { exact: true })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Move About/Services up" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Move About/Services down" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Default name color" })).not.toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: "Comfortable" })).not.toBeInTheDocument();
  });

  it("keeps the categories horizontal and moves focus along that axis", async () => {
    const user = userEvent.setup();
    const { unmount } = render(<ControlledEditor onChange={vi.fn()} />);

    try {
      expect(screen.getByRole("tablist", { name: "Customization categories" })).toHaveAttribute(
        "aria-orientation",
        "horizontal",
      );
      const themeTab = screen.getByRole("tab", { name: "Theme" });
      themeTab.focus();
      await user.keyboard("{ArrowDown}");
      expect(themeTab).toHaveFocus();
      await user.keyboard("{ArrowUp}");
      expect(themeTab).toHaveFocus();

      await user.keyboard("{ArrowRight}");
      const styleTab = screen.getByRole("tab", { name: "Style" });
      expect(styleTab).toHaveFocus();

      await user.keyboard("{ArrowLeft}");
      expect(themeTab).toHaveFocus();

      await user.keyboard("{End}");
      expect(screen.getByRole("tab", { name: "Layout" })).toHaveFocus();
      await user.keyboard("{Home}");
      expect(themeTab).toHaveFocus();
    } finally {
      unmount();
    }
  });

  it.each([
    ["ArrowRight", "Style"],
    ["ArrowLeft", "Layout"],
    ["Home", "Theme"],
    ["End", "Layout"],
  ] as const)("keeps focus on the selected tab after %s", async (key, expectedName) => {
    const user = userEvent.setup();
    render(<ControlledEditor onChange={vi.fn()} />);

    const themeTab = screen.getByRole("tab", { name: "Theme" });

    themeTab.focus();
    await user.keyboard(`{${key}}`);
    const expectedTab = screen.getByRole("tab", { name: expectedName });
    expect(expectedTab).toHaveFocus();
    expect(expectedTab).toHaveAttribute("aria-selected", "true");
    expect(expectedTab).toHaveAttribute("tabindex", "0");
    expect(screen.getByRole("tabpanel")).not.toHaveFocus();
  });

  it("keeps keyboard navigation on tabs after pointer activation moves focus to the panel", async () => {
    const user = userEvent.setup();
    render(<ControlledEditor onChange={vi.fn()} />);

    const styleTab = screen.getByRole("tab", { name: "Style" });
    const layoutTab = screen.getByRole("tab", { name: "Layout" });

    await user.click(styleTab);
    const stylePanel = screen.getByRole("tabpanel");
    expect(stylePanel).toHaveFocus();
    expect(stylePanel).toHaveClass("focus-visible:ring-2");

    styleTab.focus();
    await user.keyboard("{ArrowRight}");
    expect(layoutTab).toHaveFocus();
    expect(screen.getByRole("tabpanel")).not.toHaveFocus();
    await user.keyboard("{ArrowLeft}");
    expect(styleTab).toHaveFocus();
  });

  it("renders Style controls and preserves their values", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<ControlledEditor onChange={onChange} />);

    expect(screen.getByRole("radio", { name: "Warm Studio" })).toBeChecked();
    expect(screen.getByRole("button", { name: "Theme accent color" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await user.click(screen.getByRole("tab", { name: "Style" }));
    for (const name of [
      "Clean",
      "Plain",
      "Soft",
      "Circle",
      "Comfortable",
      "Filled",
      "Icons · soft squares",
    ])
      expect(screen.getByRole("radio", { name })).toBeChecked();

    const choices = [
      "Serif name",
      "Outline",
      "Round",
      "Square",
      "Editorial",
      "Text only",
      "Icon + label",
    ];
    for (const name of choices) await user.click(screen.getByRole("radio", { name }));
    expect(lastChange(onChange)).toMatchObject({
      accent: "jade",
      fontPairing: "serif-heading",
      linkStyle: "outline",
      cornerStyle: "round",
      avatarShape: "square",
      typeScale: "editorial",
      linkTreatment: "outlined",
      contactDisplay: "labels",
    });

    await user.click(screen.getByRole("tab", { name: "Theme" }));
    await user.click(screen.getByRole("tab", { name: "Style" }));
    for (const name of choices) expect(screen.getByRole("radio", { name })).toBeChecked();
  });

  it("updates the alignment and banner from Layout", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<ControlledEditor onChange={onChange} />);

    await user.click(screen.getByRole("tab", { name: "Layout" }));
    for (const name of ["Centered", "Tiles"])
      expect(screen.getByRole("radio", { name })).toBeChecked();
    for (const name of ["Left", "Gradient"]) await user.click(screen.getByRole("radio", { name }));
    expect(lastChange(onChange)).toMatchObject({
      headerAlign: "left",
      bannerStyle: "gradient",
    });
  });

  it("replaces theme colors and keeps style, layout, section, and palette", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const onThemeChange = vi.fn();
    const initial: ProfileCustomization = {
      preset: "moss",
      accent: "coral",
      accentColor: "#6d4fd8",
      typeScale: "editorial",
      linkTreatment: "outlined",
      contentOrder: "section-first",
      layoutOrder: ["section", "slideshow", "links"],
      contactDisplay: "labels",
      fontPairing: "serif",
      linkStyle: "tint",
      cornerStyle: "sharp",
      bannerStyle: "solid",
      avatarShape: "rounded",
      headerAlign: "left",
      customColors: { canvas: "#ffffff", surface: "#fafafa", ink: "#111111", accent: "#224466" },
      identityColors: {
        name: { kind: "preset", value: "coral" },
        bio: { kind: "custom", hex: "#224466" },
      },
      section: { kind: "services", body: "What I offer", items: ["Design systems"] },
    };
    render(
      <ControlledEditor
        initial={initial}
        initialTheme="moss"
        onChange={onChange}
        onThemeChange={onThemeChange}
      />,
    );

    const night = screen.getByRole("radio", { name: "Night" });
    await user.click(night);
    // toEqual treats a missing key and an undefined value as the same.
    expect(lastChange(onChange)).toEqual({
      ...initial,
      preset: "night",
      accent: "jade",
      accentColor: undefined,
      identityColors: undefined,
    });
    expect(onThemeChange).toHaveBeenCalledExactlyOnceWith("night");
    expect(night).toBeChecked();
    expect(night).toHaveFocus();
    for (const name of ["Theme accent color", "Default name color", "Default bio / role color"])
      expect(screen.getByRole("button", { name })).toHaveAttribute("aria-pressed", "true");
  });

  it("picks accent swatches and returns to the theme accent", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<ControlledEditor onChange={onChange} />);

    for (const [name, accent, accentColor] of [
      ["Violet accent color", "jade", "#6d4fd8"],
      ["Coral accent color", "coral", undefined],
      ["Ink accent color", "ink", undefined],
      ["Theme accent color", "jade", undefined],
    ] as const) {
      await user.click(screen.getByRole("button", { name }));
      expect(lastChange(onChange).accent).toBe(accent);
      expect(lastChange(onChange).accentColor).toBe(accentColor);
      expect(screen.getByRole("button", { name })).toHaveAttribute("aria-pressed", "true");
      expect(
        screen
          .getAllByRole("button", { name: / accent color$/ })
          .filter((button) => button.getAttribute("aria-pressed") === "true"),
      ).toHaveLength(1);
    }
  });

  it("accepts a valid custom accent, rejects invalid hex, and says when it is adjusted", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<ControlledEditor onChange={onChange} />);

    await user.click(screen.getByRole("button", { name: "Choose custom accent color" }));
    expect(screen.getByRole("dialog", { name: "Accent custom color picker" })).toBeVisible();
    const hex = screen.getByLabelText("Accent custom hex color");
    await user.clear(hex);
    await user.type(hex, "#12zz");
    expect(screen.getByRole("alert")).toHaveTextContent("Enter a six-digit hex color.");
    expect(hex).toHaveAttribute("aria-invalid", "true");
    expect(onChange).not.toHaveBeenCalled();

    await user.clear(hex);
    await user.type(hex, "#7A1FA2");
    expect(lastChange(onChange).accentColor).toBe("#7a1fa2");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByText(ADJUSTED_NOTE)).not.toBeInTheDocument();

    await user.clear(hex);
    await user.type(hex, "#ffe600");
    expect(lastChange(onChange).accentColor).toBe("#ffe600");
    expect(screen.getByText(ADJUSTED_NOTE)).toBeVisible();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("makes a custom palette readable and updates its hex inputs", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <ControlledEditor
        initial={{
          ...DEFAULT_CUSTOM_PROFILE_CUSTOMIZATION,
          customColors: {
            canvas: "#ffffff",
            surface: "#ffffff",
            ink: "#cccccc",
            accent: "#ffe600",
          },
        }}
        initialTheme="custom"
        onChange={onChange}
      />,
    );

    const ink = screen.getByLabelText("Profile text hex");
    const accent = screen.getByLabelText("Profile accent hex");
    expect(ink).toHaveValue("#cccccc");
    expect(screen.getByRole("alert")).toHaveTextContent(
      "The custom profile text color does not meet contrast requirements.",
    );
    await user.click(screen.getByRole("button", { name: "Make colors readable" }));

    const fixed = lastChange(onChange).customColors!;
    expect(validateProfileThemeColors(fixed)).toEqual([]);
    expect(fixed.ink).not.toBe("#cccccc");
    expect(fixed.accent).not.toBe("#ffe600");
    expect(ink).toHaveValue(fixed.ink);
    expect(accent).toHaveValue(fixed.accent);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Make colors readable" })).not.toBeInTheDocument();
  });

  it("keeps name and bio colors independent and clones nested identity data", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const items = ["Design systems"];
    const initial: ProfileCustomization = {
      ...DEFAULT_WARM_STUDIO_CUSTOMIZATION,
      identityColors: { bio: { kind: "preset", value: "jade" as const } },
      section: { kind: "services" as const, body: "What I offer", items },
    };
    render(<ControlledEditor initial={initial} onChange={onChange} />);

    await user.click(screen.getByRole("button", { name: "Coral name color" }));

    const next = lastChange(onChange);
    expect(next.identityColors).toEqual({
      name: { kind: "preset", value: "coral" },
      bio: { kind: "preset", value: "jade" },
    });
    expect(next.identityColors).not.toBe(initial.identityColors);
    expect(next.section?.kind).toBe("services");
    if (next.section?.kind === "services") expect(next.section.items).not.toBe(items);
    expect(initial.identityColors).toEqual({ bio: { kind: "preset", value: "jade" } });
    expect(items).toEqual(["Design systems"]);

    await user.click(screen.getByRole("button", { name: "Default name color" }));
    expect(lastChange(onChange).identityColors).toEqual({
      bio: { kind: "preset", value: "jade" },
    });
  });

  it.each([
    ["without", undefined],
    ["with", backgroundMedia],
  ] as const)("accepts any valid name color %s a background", async (_label, media) => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<ControlledEditor media={media} onChange={onChange} />);

    await user.click(screen.getByRole("button", { name: "Choose custom name color" }));
    const nameHex = screen.getByLabelText("Name custom hex color");
    await user.clear(nameHex);
    await user.type(nameHex, "#fffff");
    expect(screen.getByRole("alert")).toHaveTextContent("Enter a six-digit hex color.");
    expect(onChange).not.toHaveBeenCalled();

    await user.type(nameHex, "f");
    expect(lastChange(onChange).identityColors).toEqual({
      name: { kind: "custom", hex: "#ffffff" },
    });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByText(ADJUSTED_NOTE)).not.toBeInTheDocument();

    await user.clear(nameHex);
    await user.type(nameHex, "#ffe600");
    expect(lastChange(onChange).identityColors).toEqual({
      name: { kind: "custom", hex: "#ffe600" },
    });
    expect(screen.getByText(ADJUSTED_NOTE)).toBeVisible();
  });

  it("renders media controls and preserves upload busy plumbing", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const onMediaChange = vi.fn();
    const onUpload = vi.fn(async () => ({
      assetId: "uploaded" as Id<"profileMediaAssets">,
      altText: "Uploaded background",
    }));
    const { rerender } = render(
      <ProfileCustomizationEditor
        customization={DEFAULT_WARM_STUDIO_CUSTOMIZATION}
        media={backgroundMedia}
        mediaBusy
        onChange={onChange}
        onMediaChange={onMediaChange}
        onMediaUpload={onUpload}
      />,
    );

    await user.click(screen.getByRole("tab", { name: "Layout" }));
    expect(screen.getByRole("button", { name: "Replace background" })).toBeDisabled();
    expect(screen.getByLabelText("Upload slideshow images")).toBeEnabled();

    rerender(
      <ProfileCustomizationEditor
        customization={DEFAULT_WARM_STUDIO_CUSTOMIZATION}
        media={backgroundMedia}
        onChange={onChange}
        onMediaChange={onMediaChange}
        onMediaUpload={onUpload}
      />,
    );
    const file = new File(["image"], "background.webp", { type: "image/webp" });
    await user.upload(screen.getByLabelText("Upload background image"), file);
    await waitFor(() => {
      expect(onUpload).toHaveBeenCalledWith(file, "background");
      expect(onMediaChange).toHaveBeenCalledWith(
        expect.objectContaining({
          background: expect.objectContaining({
            assetId: "uploaded",
            altText: "Backdrop",
            positionX: 50,
            positionY: 50,
          }),
        }),
      );
    });
  });

  it("shows Needs attention on Layout for a media error without duplicating its alert", async () => {
    const user = userEvent.setup();
    const mediaError = "Hero height must be between 220 and 520.";
    const onUpload = vi.fn(async () => ({
      assetId: "uploaded" as Id<"profileMediaAssets">,
      altText: "Uploaded background",
    }));
    render(
      <ProfileCustomizationEditor
        customization={DEFAULT_WARM_STUDIO_CUSTOMIZATION}
        errors={[mediaError]}
        media={backgroundMedia}
        mediaError={mediaError}
        onChange={vi.fn()}
        onMediaChange={vi.fn()}
        onMediaUpload={onUpload}
      />,
    );

    expect(screen.getAllByText("Needs attention")).toHaveLength(1);
    const layoutTab = screen.getByRole("tab", { name: "Layout" });
    expect(layoutTab).toHaveAttribute("aria-describedby");
    expect(document.getElementById(layoutTab.getAttribute("aria-describedby")!)).toHaveTextContent(
      "Needs attention",
    );

    await user.click(layoutTab);
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    expect(screen.getByRole("alert")).toHaveTextContent(mediaError);
  });

  it.each(["both", "change", "upload"] as const)(
    "shows an accessible unavailable state when the %s media handler is missing",
    async (missingHandler) => {
      const user = userEvent.setup();
      const onUpload = vi.fn(async () => ({
        assetId: "uploaded" as Id<"profileMediaAssets">,
        altText: "Uploaded background",
      }));
      const mediaProps =
        missingHandler === "both"
          ? {}
          : missingHandler === "change"
            ? { onMediaUpload: onUpload }
            : { onMediaChange: vi.fn() };

      render(
        <ProfileCustomizationEditor
          customization={DEFAULT_WARM_STUDIO_CUSTOMIZATION}
          media={backgroundMedia}
          onChange={vi.fn()}
          {...mediaProps}
        />,
      );

      await user.click(screen.getByRole("tab", { name: "Layout" }));
      expect(screen.getByRole("status")).toHaveTextContent(
        "Media controls are unavailable because both media change and upload handlers are required.",
      );
      expect(screen.queryByLabelText("Upload background image")).not.toBeInTheDocument();
    },
  );

  it("renders mediaError once in the accessible unavailable state", async () => {
    const user = userEvent.setup();
    const mediaError = "Hero height must be between 220 and 520.";
    render(
      <ProfileCustomizationEditor
        customization={DEFAULT_WARM_STUDIO_CUSTOMIZATION}
        errors={[mediaError]}
        media={backgroundMedia}
        mediaError={mediaError}
        onChange={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("tab", { name: "Layout" }));
    expect(screen.getAllByText(mediaError, { exact: true })).toHaveLength(1);
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    expect(screen.getByRole("alert")).toHaveTextContent(mediaError);
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Media controls are unavailable because both media change and upload handlers are required.",
    );
  });

  it("reorders content rows in Layout without losing identity values", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <ControlledEditor
        initial={{
          ...DEFAULT_WARM_STUDIO_CUSTOMIZATION,
          identityColors: { name: { kind: "preset", value: "ink" } },
        }}
        onChange={onChange}
      />,
    );

    await user.click(screen.getByRole("tab", { name: "Layout" }));
    await user.click(screen.getByRole("button", { name: "Move About/Services up" }));
    expect(lastChange(onChange)).toMatchObject({
      contentOrder: "section-first",
      layoutOrder: ["slideshow", "section", "links"],
      identityColors: { name: { kind: "preset", value: "ink" } },
    });
    expect(screen.getAllByText("Content order", { exact: true })).toHaveLength(1);
  });

  it("shows tab-level status and exact visible error associations", async () => {
    const user = userEvent.setup();
    render(
      <ProfileCustomizationEditor
        customization={DEFAULT_WARM_STUDIO_CUSTOMIZATION}
        errors={[
          "The profile customization preset is invalid.",
          "The profile customization accent is invalid.",
          "The profile name color is invalid.",
          "The profile bio color is invalid.",
          "The profile customization type scale is invalid.",
          "Hero height must be between 220 and 520.",
          "The profile customization content order is invalid.",
        ]}
        onChange={vi.fn()}
        {...mediaHandlers}
      />,
    );
    const alerts = () => screen.getAllByRole("alert").map((alert) => alert.textContent);

    expect(screen.getAllByText("Needs attention")).toHaveLength(3);
    expect(alerts()).toEqual([
      "The profile customization preset is invalid.",
      "The profile customization accent is invalid.",
      "The profile name color is invalid.",
      "The profile bio color is invalid.",
    ]);
    expect(screen.getByRole("radio", { name: "Warm Studio" })).toHaveAccessibleDescription(
      "The profile customization preset is invalid.",
    );

    await user.click(screen.getByRole("tab", { name: "Style" }));
    expect(alerts()).toEqual(["The profile customization type scale is invalid."]);
    expect(screen.getByRole("radio", { name: "Compact" })).toHaveAccessibleDescription(
      "The profile customization type scale is invalid.",
    );

    await user.click(screen.getByRole("tab", { name: "Layout" }));
    expect(alerts()).toEqual([
      "Hero height must be between 220 and 520.",
      "The profile customization content order is invalid.",
    ]);
  });

  it("limits customers without a card to ready-made themes and media", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const onThemeChange = vi.fn();
    const section = { kind: "about" as const, body: "Hello" };
    render(
      <ProfileCustomizationEditor
        categoryFocusRequest={{ category: "style", sequence: 1 }}
        customization={{
          ...DEFAULT_WARM_STUDIO_CUSTOMIZATION,
          preset: "paper",
          accent: "coral",
          fontPairing: "serif",
          section,
        }}
        hasCardOwnerFeatures={false}
        media={backgroundMedia}
        onChange={onChange}
        onThemeChange={onThemeChange}
        theme="paper"
        {...mediaHandlers}
      />,
    );

    expect(screen.getAllByRole("tab").map((tab) => tab.textContent?.trim())).toEqual([
      "Theme",
      "Layout",
    ]);
    // A request for a tab they cannot open lands on Theme.
    expect(screen.getByRole("tab", { name: "Theme" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getAllByRole("radio").map((radio) => radio.getAttribute("aria-label"))).toEqual([
      "Soft Precision (Paper)",
      "Moss",
      "Lagoon",
      "Sandstone",
      "Blush",
      "Night",
      "Midnight",
      "Obsidian",
    ]);
    expect(screen.queryByRole("group", { name: /color choices$/ })).not.toBeInTheDocument();

    await user.click(screen.getByRole("radio", { name: "Lagoon" }));
    expect(lastChange(onChange)).toEqual({
      ...DEFAULT_WARM_STUDIO_CUSTOMIZATION,
      preset: "lagoon",
      section,
    });
    expect(onThemeChange).toHaveBeenCalledExactlyOnceWith("lagoon");

    await user.click(screen.getByRole("tab", { name: "Layout" }));
    expect(screen.getByLabelText("Upload background image")).toBeEnabled();
    expect(screen.getByLabelText("Upload slideshow images")).toBeDisabled();
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
    expect(screen.queryByText("Content order", { exact: true })).not.toBeInTheDocument();
  });

  it("moves focus to the requested media section inside Layout", async () => {
    const user = userEvent.setup();
    const editor = (category: "media" | "slideshow" | "layout", sequence: number) => (
      <ProfileCustomizationEditor
        categoryFocusRequest={{ category, sequence }}
        customization={DEFAULT_WARM_STUDIO_CUSTOMIZATION}
        onChange={vi.fn()}
        {...mediaHandlers}
      />
    );
    const { rerender } = render(editor("media", 1));

    expect(screen.getByRole("tab", { name: "Layout" })).toHaveAttribute("aria-selected", "true");
    await waitFor(() => expect(mediaSection("Background image")).toHaveFocus());

    rerender(editor("slideshow", 2));
    await waitFor(() => expect(mediaSection("Slideshow")).toHaveFocus());

    await user.click(screen.getByRole("tab", { name: "Theme" }));
    expect(screen.getByRole("tab", { name: "Theme" })).toHaveAttribute("aria-selected", "true");
    rerender(editor("slideshow", 3));
    expect(screen.getByRole("tab", { name: "Layout" })).toHaveAttribute("aria-selected", "true");
    await waitFor(() => expect(mediaSection("Slideshow")).toHaveFocus());

    rerender(editor("layout", 4));
    await waitFor(() => expect(screen.getByRole("tabpanel")).toHaveFocus());
  });

  it("offers color, style, and layout controls for every preset", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const onThemeChange = vi.fn();
    const { rerender } = render(
      <ProfileCustomizationEditor
        onChange={onChange}
        onThemeChange={onThemeChange}
        theme="paper"
      />,
    );

    expect(screen.getByRole("radio", { name: "Soft Precision (Paper)" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "Moss" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Night" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Warm Studio" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Custom" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Default name color" })).toBeEnabled();
    expect(screen.getByRole("tab", { name: "Style" })).toBeEnabled();
    expect(screen.getByRole("tab", { name: "Layout" })).toBeEnabled();

    await user.click(screen.getByRole("tab", { name: "Layout" }));
    await user.click(screen.getByRole("button", { name: "Move About/Services up" }));
    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({
        preset: "paper",
        contentOrder: "section-first",
        layoutOrder: ["slideshow", "section", "links"],
      }),
    );
    await user.click(screen.getByRole("tab", { name: "Theme" }));

    await user.click(screen.getByRole("radio", { name: "Moss" }));
    expect(onThemeChange).toHaveBeenCalledWith("moss");
    rerender(
      <ProfileCustomizationEditor onChange={onChange} onThemeChange={onThemeChange} theme="moss" />,
    );
    await user.click(screen.getByRole("radio", { name: "Warm Studio" }));
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ preset: "warm-studio" }));
    expect(onThemeChange).toHaveBeenCalledWith("paper");
  });

  it("stays on Theme with focus on the radio when a different preset is applied", async () => {
    const user = userEvent.setup();
    render(<ControlledEditor onChange={vi.fn()} />);

    await user.click(screen.getByRole("tab", { name: "Style" }));
    await user.click(screen.getByRole("tab", { name: "Theme" }));
    expect(screen.getByRole("tabpanel")).toHaveFocus();
    for (const name of ["Moss", "Warm Studio"]) {
      await user.click(screen.getByRole("radio", { name }));
      expect(screen.getByRole("radio", { name })).toBeChecked();
      expect(screen.getByRole("radio", { name })).toHaveFocus();
      expect(screen.getByRole("tab", { name: "Theme" })).toHaveAttribute("aria-selected", "true");
    }
    await user.click(screen.getByRole("tab", { name: "Style" }));
    expect(screen.getByRole("tabpanel")).toHaveFocus();
  });

  it("does not render profile content or publication controls", () => {
    render(
      <ProfileCustomizationEditor
        customization={DEFAULT_WARM_STUDIO_CUSTOMIZATION}
        onChange={vi.fn()}
      />,
    );

    expect(screen.queryByText("Contact and links")).not.toBeInTheDocument();
    expect(screen.queryByText("About or Services")).not.toBeInTheDocument();
    expect(screen.queryByText("Review and publish")).not.toBeInTheDocument();
  });
});

describe("profile workspace sections", () => {
  it.each([
    ["theme", "theme", "theme"],
    ["style", "style", "style"],
    ["layout", "layout", "layout"],
    ["overview", "theme", "theme"],
    ["identity", "theme", "theme"],
    ["media", "media", "layout"],
    ["slideshow", "slideshow", "layout"],
  ] as const)("opens ?section=%s at %s on the %s tab", (value, category, tab) => {
    const parsed = parseProfileCustomizationCategory(value);
    expect(parsed).toBe(category);
    expect(profileCustomizationTab(parsed!)).toBe(tab);
  });

  it.each([undefined, "", "unknown", "constructor", "Theme", ["theme"]])(
    "ignores the unknown section %j",
    (value) => {
      expect(parseProfileCustomizationCategory(value)).toBeUndefined();
    },
  );

  it("sends every style validation error to the tab that has its control", () => {
    const layoutFields = ["bannerStyle", "headerAlign"];
    for (const field of PROFILE_STYLE_FIELDS) {
      const [error, ...rest] = validateProfileCustomization({
        ...DEFAULT_WARM_STUDIO_CUSTOMIZATION,
        [field]: "sideways",
      });
      expect(rest).toEqual([]);
      expect(classifyProfileWorkspaceError(error!), field).toBe(
        layoutFields.includes(field) ? "layout" : "style",
      );
    }
  });
});

describe("regressions found in review", () => {
  it.each(["accent", "name", "bio / role"])(
    "leaves the draft alone when the %s picker is opened and dismissed",
    async (label) => {
      const user = userEvent.setup();
      const onChange = vi.fn();
      render(<ControlledEditor onChange={onChange} />);
      await user.click(screen.getByRole("button", { name: `Choose custom ${label} color` }));
      await waitFor(() => expect(screen.getByRole("textbox")).toHaveFocus());
      await user.keyboard("{Escape}");
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(onChange).not.toHaveBeenCalled();
    },
  );

  it("shows labels for a saved profile without a contact choice, as its page does", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const saved: ProfileCustomization = { ...DEFAULT_WARM_STUDIO_CUSTOMIZATION };
    delete saved.contactDisplay;
    render(<ControlledEditor initial={saved} onChange={onChange} />);
    await user.click(screen.getByRole("tab", { name: "Style" }));
    expect(screen.getByRole("radio", { name: "Icon + label" })).toBeChecked();
    await user.click(screen.getByRole("radio", { name: "Icons · soft squares" }));
    expect(lastChange(onChange).contactDisplay).toBe("icons-soft-square");
  });

  it("lets a customer who lost their card clear card-owner choices without switching theme", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const section = { kind: "about" as const, body: "Still here." };
    render(
      <ControlledEditor
        hasCardOwnerFeatures={false}
        initial={{
          ...DEFAULT_WARM_STUDIO_CUSTOMIZATION,
          preset: "moss",
          linkStyle: "solid",
          section,
        }}
        initialTheme="moss"
        onChange={onChange}
        onThemeChange={vi.fn()}
      />,
    );
    await user.click(screen.getByRole("button", { name: "Use a ready-made theme" }));
    expect(lastChange(onChange)).toMatchObject({ preset: "moss", section });
    expect(lastChange(onChange)).not.toHaveProperty("linkStyle");
    expect(screen.queryByRole("button", { name: "Use a ready-made theme" })).toBeNull();
  });
});
