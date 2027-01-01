import {
  contrastRatio,
  ensureContrast,
  isDarkSurface,
  isHexColor,
  meetsContrast,
  mixHex,
  readableTextOn,
} from "./color-contrast";
import {
  ACCENT_SOFT_AMOUNT,
  DEFAULT_CUSTOM_PROFILE_COLORS,
  DEFAULT_PROFILE_CONTACT_DISPLAY,
  defaultProfileLayoutOrder,
  type ProfileAppearancePreset,
  type ProfileAppearanceTheme,
  type ProfileAvatarShape,
  type ProfileBannerStyle,
  type ProfileContactDisplay,
  type ProfileCornerStyle,
  type ProfileCustomization,
  type ProfileFontPairing,
  type ProfileHeaderAlign,
  type ProfileIdentityColor,
  type ProfileIdentityField,
  type ProfileLayoutOrder,
  type ProfileLinkStyle,
  type ProfileLinkTreatment,
  type ProfileThemeColors,
  type ProfileTypeScale,
} from "./profile-customization";

/** The colours a theme defines. Everything else on a profile is derived from these. */
export interface ProfilePalette {
  page: string;
  surface: string;
  softSurface: string;
  accentSoft: string;
  ink: string;
  muted: string;
  accent: string;
  accentText: string;
}

/** Colours after the customer's choices, already adjusted to stay readable. */
export interface ProfileColorRoles extends ProfilePalette {
  accentForeground: string;
  accentHover: string;
  line: string;
  danger: string;
  banner: readonly [string, string, string];
}

interface ProfileThemeDefinition {
  value: ProfileAppearancePreset;
  label: string;
  description: string;
  palette: ProfilePalette;
  /** Keeps the tan third banner tile that these themes shipped with. */
  tanBanner?: boolean;
  linkStyle?: ProfileLinkStyle;
  minimalLinkIconTile?: boolean;
}

const BANNER_TAN = "#c9a875";
const DANGER = "#a33c38";
const WHITE = "#ffffff";
const MIN_ACCENT_FILL_CONTRAST = 2;

function customPalette(colors: ProfileThemeColors): ProfilePalette {
  const accentSoft = mixHex(colors.surface, colors.accent, ACCENT_SOFT_AMOUNT);
  return {
    page: colors.canvas,
    surface: colors.surface,
    softSurface: accentSoft,
    accentSoft,
    ink: colors.ink,
    muted: colors.ink,
    accent: colors.accent,
    accentText: colors.accent,
  };
}

export const PROFILE_THEMES: readonly ProfileThemeDefinition[] = [
  {
    value: "paper",
    label: "Soft Precision (Paper)",
    description: "Cool neutrals, clear blue",
    tanBanner: true,
    palette: {
      page: "#f4f6fa",
      surface: "#ffffff",
      softSurface: "#f0f3f9",
      accentSoft: "#e8edf9",
      ink: "#1b2433",
      muted: "#626f82",
      accent: "#3f6de8",
      accentText: "#315fe4",
    },
  },
  {
    value: "moss",
    label: "Moss",
    description: "Soft green, botanical",
    tanBanner: true,
    palette: {
      page: "#e8f1eb",
      surface: "#f7fbf8",
      softSurface: "#dcece2",
      accentSoft: "#dcece2",
      ink: "#17352b",
      muted: "#4f6d5c",
      accent: "#176b57",
      accentText: "#105543",
    },
  },
  {
    value: "lagoon",
    label: "Lagoon",
    description: "Pale water, deep teal",
    palette: {
      page: "#e3f1f4",
      surface: "#f7fcfd",
      softSurface: "#d5e9ee",
      accentSoft: "#d5e9ee",
      ink: "#10333d",
      muted: "#456570",
      accent: "#0f6f86",
      accentText: "#0b5a6d",
    },
  },
  {
    value: "sandstone",
    label: "Sandstone",
    description: "Warm sand, umber",
    palette: {
      page: "#f1e7d8",
      surface: "#fbf6ee",
      softSurface: "#ebdfcc",
      accentSoft: "#f0e2cd",
      ink: "#33261a",
      muted: "#6b5844",
      accent: "#8a5424",
      accentText: "#74451b",
    },
  },
  {
    value: "blush",
    label: "Blush",
    description: "Soft pink, berry",
    palette: {
      page: "#fbeaec",
      surface: "#fffafa",
      softSurface: "#f6dde1",
      accentSoft: "#f9e1e5",
      ink: "#3b1c26",
      muted: "#7a525d",
      accent: "#a83a5c",
      accentText: "#922f4e",
    },
  },
  {
    value: "night",
    label: "Night",
    description: "Deep evergreen, calm mint",
    tanBanner: true,
    palette: {
      page: "#17211f",
      surface: "#22302b",
      softSurface: "#2d4239",
      accentSoft: "#2d4239",
      ink: "#f2f6f1",
      muted: "#b7c9c0",
      accent: "#7bc2a9",
      accentText: "#a0dbc5",
    },
  },
  {
    value: "midnight",
    label: "Midnight",
    description: "Navy, bright sky",
    palette: {
      page: "#0b1730",
      surface: "#14233f",
      softSurface: "#1d3054",
      accentSoft: "#1d3054",
      ink: "#eef4ff",
      muted: "#a8b8d6",
      accent: "#5aa9ff",
      accentText: "#8cc4ff",
    },
  },
  {
    value: "obsidian",
    label: "Obsidian",
    description: "Near black, violet",
    palette: {
      page: "#0f1014",
      surface: "#1a1c23",
      softSurface: "#252833",
      accentSoft: "#2a2740",
      ink: "#f4f4f7",
      muted: "#a9adba",
      accent: "#8f7bff",
      accentText: "#b3a6ff",
    },
  },
  {
    value: "warm-studio",
    label: "Warm Studio",
    description: "Warm editorial, open links",
    tanBanner: true,
    linkStyle: "plain",
    minimalLinkIconTile: false,
    palette: {
      page: "#fbf6ef",
      surface: "#fffdf9",
      softSurface: "#f5ede2",
      accentSoft: "#e1f0ea",
      ink: "#2c2420",
      muted: "#74665d",
      accent: "#3e806d",
      accentText: "#2e6958",
    },
  },
  {
    value: "custom",
    label: "Custom",
    description: "Pick your own palette",
    linkStyle: "plain",
    palette: customPalette(DEFAULT_CUSTOM_PROFILE_COLORS),
  },
];

const THEMES_BY_VALUE = new Map(PROFILE_THEMES.map((theme) => [theme.value, theme]));

export const PROFILE_ACCENT_SWATCHES = [
  { id: "violet", label: "Violet", color: "#6d4fd8" },
  { id: "teal", label: "Teal", color: "#0f766e" },
  { id: "amber", label: "Amber", color: "#b7791f" },
] as const;

const CORAL = "#a84431";
const JADE = "#3e806d";

export interface ResolvedProfileAppearance {
  theme: ProfileAppearancePreset;
  colors: ProfileColorRoles;
  nameColor: string;
  bioColor: string;
  /** White text on a light page sits on a dark label so it stays readable. */
  nameLabelled: boolean;
  bioLabelled: boolean;
  typeScale: ProfileTypeScale;
  linkTreatment: ProfileLinkTreatment;
  linkStyle: ProfileLinkStyle;
  linkIconTile: boolean;
  fontPairing: ProfileFontPairing;
  cornerStyle: ProfileCornerStyle;
  avatarShape: ProfileAvatarShape;
  bannerStyle: ProfileBannerStyle;
  headerAlign: ProfileHeaderAlign;
  contactDisplay: ProfileContactDisplay;
  layoutOrder: ProfileLayoutOrder;
}

/** The accent a customer picked, before it is adjusted for the active theme. */
export function requestedProfileAccent(
  customization: Pick<ProfileCustomization, "accent" | "accentColor"> | undefined,
  preset: ProfileAppearancePreset,
  palette: ProfilePalette,
): string {
  if (preset === "custom" || customization === undefined) return palette.accent;
  if (isHexColor(customization.accentColor)) return customization.accentColor.toLowerCase();
  if (customization.accent === "coral") return CORAL;
  return customization.accent === "ink" ? palette.ink : palette.accent;
}

export function requestedProfileIdentityColor(
  color: ProfileIdentityColor | undefined,
  field: ProfileIdentityField,
  palette: ProfilePalette,
): string {
  if (color?.kind === "custom") return color.hex.toLowerCase();
  if (color?.value === "coral") return CORAL;
  if (color?.value === "jade") return JADE;
  if (color?.value === "ink") return palette.ink;
  return field === "name" ? palette.ink : palette.muted;
}

function resolveColorRoles(
  definition: ProfileThemeDefinition,
  palette: ProfilePalette,
  requestedAccent: string,
): ProfileColorRoles {
  const themeAccent = requestedAccent === palette.accent;
  const accentSoft = themeAccent
    ? palette.accentSoft
    : mixHex(palette.surface, requestedAccent, ACCENT_SOFT_AMOUNT);
  const accent = ensureContrast(requestedAccent, [palette.page], MIN_ACCENT_FILL_CONTRAST);
  const accentForeground = readableTextOn(accent);
  return {
    ...palette,
    accentSoft,
    accent,
    accentText: ensureContrast(themeAccent ? palette.accentText : requestedAccent, [
      palette.page,
      palette.surface,
      palette.softSurface,
      accentSoft,
    ]),
    accentForeground,
    // Hover moves away from the button text, so the label never loses contrast.
    accentHover: mixHex(accent, accentForeground === WHITE ? "#000000" : WHITE, 0.12),
    line: mixHex(palette.surface, palette.ink, 0.16),
    danger: ensureContrast(DANGER, [palette.page, palette.surface]),
    banner: [
      accentSoft,
      palette.softSurface,
      definition.tanBanner
        ? mixHex(palette.page, BANNER_TAN, 0.5)
        : mixHex(palette.page, accent, 0.35),
    ],
  };
}

export function profilePaletteFor(
  preset: ProfileAppearancePreset,
  customColors?: ProfileThemeColors,
): ProfilePalette {
  return preset === "custom"
    ? customPalette(customColors ?? DEFAULT_CUSTOM_PROFILE_COLORS)
    : THEMES_BY_VALUE.get(preset)!.palette;
}

function activePreset(
  customization: ProfileCustomization | undefined,
  theme: ProfileAppearanceTheme | undefined,
): { preset: ProfileAppearancePreset; styled: ProfileCustomization | undefined } {
  if (customization === undefined) {
    // Custom needs a stored palette, so without one it falls back to the default theme.
    return {
      preset: theme === undefined || theme === "custom" ? "paper" : theme,
      styled: undefined,
    };
  }
  // Warm Studio is stored on top of the Paper theme, so it always wins.
  if (customization.preset === "warm-studio") {
    return { preset: "warm-studio", styled: customization };
  }
  return theme === undefined || theme === customization.preset
    ? { preset: customization.preset, styled: customization }
    : { preset: theme, styled: undefined };
}

/**
 * Turns a normalized customization into everything a profile needs to render.
 * Every colour it returns is readable on the surfaces it is used on.
 */
export function resolveProfileAppearance(
  customization: ProfileCustomization | undefined,
  theme?: ProfileAppearanceTheme,
): ResolvedProfileAppearance {
  const { preset, styled } = activePreset(customization, theme);
  const definition = THEMES_BY_VALUE.get(preset) ?? THEMES_BY_VALUE.get("paper")!;
  const palette = profilePaletteFor(definition.value, styled?.customColors);
  const colors = resolveColorRoles(
    definition,
    palette,
    requestedProfileAccent(styled, definition.value, palette),
  );
  const identity = (field: ProfileIdentityField) => {
    const requested = requestedProfileIdentityColor(
      styled?.identityColors?.[field],
      field,
      palette,
    );
    const surfaces = [palette.page, palette.surface];
    const labelled =
      requested === WHITE && !surfaces.every((surface) => meetsContrast(WHITE, surface));
    return { labelled, color: labelled ? WHITE : ensureContrast(requested, surfaces) };
  };
  const name = identity("name");
  const bio = identity("bio");
  const linkStyle = styled?.linkStyle ?? definition.linkStyle ?? "card";
  return {
    theme: definition.value,
    colors,
    nameColor: name.color,
    bioColor: bio.color,
    nameLabelled: name.labelled,
    bioLabelled: bio.labelled,
    typeScale: styled?.typeScale ?? "comfortable",
    linkTreatment: styled?.linkTreatment ?? (definition.value === "custom" ? "outlined" : "filled"),
    linkStyle,
    linkIconTile:
      linkStyle !== "solid" && (linkStyle !== "plain" || definition.minimalLinkIconTile !== false),
    fontPairing: styled?.fontPairing ?? "sans",
    cornerStyle: styled?.cornerStyle ?? "soft",
    avatarShape: styled?.avatarShape ?? "circle",
    bannerStyle: styled?.bannerStyle ?? "tiles",
    headerAlign: styled?.headerAlign ?? "center",
    contactDisplay: customization?.contactDisplay ?? DEFAULT_PROFILE_CONTACT_DISPLAY,
    layoutOrder:
      customization?.layoutOrder ??
      defaultProfileLayoutOrder(customization?.contentOrder ?? "links-first"),
  };
}

/** True when a picked colour had to move noticeably to stay readable. */
export function profileColorWasAdjusted(requested: string, shown: string): boolean {
  return requested.toLowerCase() !== shown.toLowerCase() && contrastRatio(requested, shown) > 1.1;
}

const SERIF = 'ui-serif, Georgia, Cambria, "Times New Roman", serif';
const MONO = 'ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace';

/** System stacks only, so a profile never waits for a font to download. */
export const PROFILE_FONT_FAMILIES: Record<
  ProfileFontPairing,
  { heading?: string; body?: string }
> = {
  sans: {},
  "serif-heading": { heading: SERIF },
  serif: { heading: SERIF, body: SERIF },
  "mono-heading": { heading: MONO },
};

const CORNER_RADII: Record<ProfileCornerStyle, { control: string; card: string }> = {
  sharp: { control: "4px", card: "6px" },
  soft: { control: "12px", card: "20px" },
  round: { control: "9999px", card: "28px" },
};

/** CSS custom properties that scope the shared Tapit utilities to one profile. */
export function profileAppearanceVariables(
  appearance: Pick<ResolvedProfileAppearance, "colors" | "cornerStyle">,
): Record<`--tapit-${string}`, string> {
  const { colors } = appearance;
  const radii = CORNER_RADII[appearance.cornerStyle];
  return {
    "--tapit-ink": colors.ink,
    "--tapit-muted": colors.muted,
    "--tapit-surface": colors.surface,
    "--tapit-paper": colors.page,
    "--tapit-soft-surface": colors.softSurface,
    "--tapit-line": colors.line,
    "--tapit-accent": colors.accent,
    "--tapit-accent-strong": colors.accentText,
    "--tapit-accent-foreground": colors.accentForeground,
    "--tapit-accent-hover": colors.accentHover,
    "--tapit-accent-soft": colors.accentSoft,
    "--tapit-danger": colors.danger,
    "--tapit-focus": colors.accentText,
    "--tapit-radius-control": radii.control,
    "--tapit-radius-card": radii.card,
    // Shadow-only image edges vanish on dark surfaces, so they get a light hairline.
    ...(isDarkSurface(colors.surface)
      ? { "--tapit-image-shadow": "0 0 0 1px rgb(255 255 255 / 0.1), var(--tapit-shadow)" }
      : {}),
  };
}
