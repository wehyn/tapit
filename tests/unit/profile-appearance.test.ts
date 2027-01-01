import { describe, expect, it } from "vitest";

import { contrastRatio, ensureContrast } from "@/lib/color-contrast";
import { validateLimitedProfileContent } from "@/lib/domain";
import {
  PROFILE_THEMES,
  profileAppearanceVariables,
  resolveProfileAppearance,
} from "@/lib/profile-appearance";
import {
  PROFILE_STYLE_FIELDS,
  PROFILE_STYLE_OPTIONS,
  READY_MADE_PROFILE_THEMES,
  defaultProfileCustomizationForTheme,
  makeProfileThemeColorsReadable,
  normalizeProfileCustomization,
  validateProfileCustomization,
  validateProfileThemeColors,
  type ProfileAppearanceTheme,
  type ProfileCustomization,
} from "@/lib/profile-customization";

const ACCENTS: Partial<ProfileCustomization>[] = [
  { accent: "jade" },
  { accent: "coral" },
  { accent: "ink" },
  ...["#000000", "#ffffff", "#ffe600", "#808080", "#0000ff", "#ff0000"].map((accentColor) => ({
    accentColor,
  })),
];

function customizationFor(
  preset: ProfileCustomization["preset"],
  patch: Partial<ProfileCustomization> = {},
): ProfileCustomization {
  return {
    ...defaultProfileCustomizationForTheme(preset === "warm-studio" ? "paper" : preset),
    preset,
    ...patch,
  };
}

describe("profile appearance", () => {
  it.each(PROFILE_THEMES.map(({ value }) => value))(
    "keeps every accent readable on %s",
    (preset) => {
      for (const patch of ACCENTS) {
        const { colors } = resolveProfileAppearance(customizationFor(preset, patch));
        const label = `${preset} ${JSON.stringify(patch)}`;
        const surfaces = [colors.page, colors.surface, colors.softSurface, colors.accentSoft];
        for (const surface of surfaces) {
          expect(contrastRatio(colors.accentText, surface), label).toBeGreaterThanOrEqual(4.5);
          expect(contrastRatio(colors.ink, surface), label).toBeGreaterThanOrEqual(4.5);
        }
        for (const fill of [colors.accent, colors.accentHover]) {
          expect(contrastRatio(colors.accentForeground, fill), label).toBeGreaterThanOrEqual(4.5);
        }
        expect(contrastRatio(colors.accent, colors.page), label).toBeGreaterThanOrEqual(2);
        for (const surface of [colors.page, colors.surface]) {
          expect(contrastRatio(colors.muted, surface), label).toBeGreaterThanOrEqual(4.5);
          expect(contrastRatio(colors.danger, surface), label).toBeGreaterThanOrEqual(4.5);
        }
      }
    },
  );

  it.each(PROFILE_THEMES.map(({ value }) => value))(
    "keeps any name and bio color readable on %s",
    (preset) => {
      for (const hex of ["#000000", "#ffffff", "#ffd9a8", "#1b2433", "#808080"]) {
        const appearance = resolveProfileAppearance(
          customizationFor(preset, {
            identityColors: { name: { kind: "custom", hex }, bio: { kind: "custom", hex } },
          }),
        );
        if (appearance.nameLabelled) {
          expect(hex).toBe("#ffffff");
          expect(appearance.nameColor).toBe("#ffffff");
          continue;
        }
        for (const surface of [appearance.colors.page, appearance.colors.surface]) {
          expect(contrastRatio(appearance.nameColor, surface)).toBeGreaterThanOrEqual(4.5);
          expect(contrastRatio(appearance.bioColor, surface)).toBeGreaterThanOrEqual(4.5);
        }
      }
    },
  );

  it("leaves colors alone when they are already readable", () => {
    expect(ensureContrast("#176b57", ["#ffffff"])).toBe("#176b57");
    const night = resolveProfileAppearance(
      customizationFor("night", { identityColors: { name: { kind: "custom", hex: "#ffd9a8" } } }),
    );
    expect(night.nameColor).toBe("#ffd9a8");
  });

  it("gives the three original accents different colors on every ready-made theme", () => {
    for (const theme of READY_MADE_PROFILE_THEMES) {
      const accents = (["jade", "coral", "ink"] as const).map(
        (accent) => resolveProfileAppearance(customizationFor(theme, { accent })).colors.accent,
      );
      expect(new Set(accents).size, theme).toBe(3);
    }
  });

  it("falls back to theme defaults when the customization belongs to another theme", () => {
    const appearance = resolveProfileAppearance(
      customizationFor("night", {
        accent: "coral",
        layoutOrder: ["section", "links", "slideshow"],
      }),
      "moss",
    );
    expect(appearance.theme).toBe("moss");
    expect(appearance.colors.accent).toBe("#176b57");
    expect(appearance.layoutOrder).toEqual(["section", "links", "slideshow"]);
  });

  it("emits a light image edge only on dark surfaces", () => {
    const variables = (preset: ProfileCustomization["preset"]) =>
      profileAppearanceVariables(resolveProfileAppearance(customizationFor(preset)));
    expect(variables("obsidian")).toHaveProperty("--tapit-image-shadow");
    expect(variables("paper")).not.toHaveProperty("--tapit-image-shadow");
  });
});

describe("optional profile styles", () => {
  it("keeps a profile saved before these options existed looking the same", () => {
    const saved = {
      preset: "paper",
      accent: "jade",
      typeScale: "comfortable",
      linkTreatment: "filled",
      contentOrder: "links-first",
    };
    const normalized = normalizeProfileCustomization(saved, "paper")!;
    for (const field of PROFILE_STYLE_FIELDS) expect(normalized).not.toHaveProperty(field);
    expect(resolveProfileAppearance(normalized)).toMatchObject({
      avatarShape: "circle",
      bannerStyle: "tiles",
      contactDisplay: "labels",
      cornerStyle: "soft",
      fontPairing: "sans",
      headerAlign: "center",
      linkIconTile: true,
      linkStyle: "card",
    });
    expect(
      resolveProfileAppearance(normalizeProfileCustomization({ ...saved, preset: "warm-studio" })),
    ).toMatchObject({ linkIconTile: false, linkStyle: "plain" });
  });

  it("accepts every offered value and drops unknown ones without losing the rest", () => {
    for (const field of PROFILE_STYLE_FIELDS) {
      for (const value of PROFILE_STYLE_OPTIONS[field]) {
        const customization = customizationFor("moss", { [field]: value });
        expect(validateProfileCustomization(customization)).toEqual([]);
        expect(normalizeProfileCustomization(customization, "moss")?.[field]).toBe(value);
      }
      const invalid = { ...customizationFor("moss", { accent: "coral" }), [field]: "sideways" };
      expect(validateProfileCustomization(invalid as ProfileCustomization)).toHaveLength(1);
      const normalized = normalizeProfileCustomization(invalid, "moss");
      expect(normalized?.accent).toBe("coral");
      expect(normalized).not.toHaveProperty(field);
    }
  });

  it("validates and lowercases the accent color", () => {
    expect(
      validateProfileCustomization(customizationFor("moss", { accentColor: "violet" })),
    ).toEqual(["The profile customization accent color is invalid."]);
    expect(
      normalizeProfileCustomization(customizationFor("moss", { accentColor: "#AABBCC" }), "moss")
        ?.accentColor,
    ).toBe("#aabbcc");
  });

  it("lets customers without a card use ready-made themes and nothing else", () => {
    const check = (theme: ProfileAppearanceTheme, patch: Partial<ProfileCustomization> = {}) =>
      validateLimitedProfileContent({
        links: [],
        theme,
        customization: customizationFor(theme, patch),
      });
    for (const theme of READY_MADE_PROFILE_THEMES) {
      expect(check(theme)).toEqual([]);
      expect(check(theme, { contactDisplay: "labels" })).toEqual([]);
    }
    expect(check("custom")).not.toEqual([]);
    expect(check("paper", { accentColor: "#112233" })).not.toEqual([]);
    for (const field of PROFILE_STYLE_FIELDS) {
      expect(check("paper", { [field]: PROFILE_STYLE_OPTIONS[field][0] }), field).not.toEqual([]);
    }
  });

  it("makes any custom palette publishable", () => {
    const samples = ["#000000", "#ffffff", "#808080", "#ffe600", "#7a1fa2"];
    for (const canvas of samples)
      for (const surface of samples)
        for (const accent of samples) {
          const fixed = makeProfileThemeColorsReadable({ canvas, surface, ink: "#777777", accent });
          expect(validateProfileThemeColors(fixed), JSON.stringify(fixed)).toEqual([]);
        }
  });
});
