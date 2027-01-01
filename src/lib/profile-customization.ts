import { ensureContrast, isDarkSurface, isHexColor, meetsContrast, mixHex } from "./color-contrast";

export type ProfileAccent = "coral" | "jade" | "ink";
export const PROFILE_IDENTITY_COLOR_PRESETS = ["default", "coral", "jade", "ink"] as const;
export type ProfileIdentityColorPreset = (typeof PROFILE_IDENTITY_COLOR_PRESETS)[number];
export type ProfileIdentityColor =
  { kind: "preset"; value: ProfileIdentityColorPreset } | { kind: "custom"; hex: string };
export type ProfileIdentityField = "name" | "bio";
export interface ProfileIdentityColors {
  name?: ProfileIdentityColor;
  bio?: ProfileIdentityColor;
}

/** Themes any customer can use. They set every colour and need no other choices. */
export const READY_MADE_PROFILE_THEMES = [
  "paper",
  "moss",
  "lagoon",
  "sandstone",
  "blush",
  "night",
  "midnight",
  "obsidian",
] as const;
export type ReadyMadeProfileTheme = (typeof READY_MADE_PROFILE_THEMES)[number];
export type ProfileAppearanceTheme = ReadyMadeProfileTheme | "custom";
export type ProfileAppearancePreset = ProfileAppearanceTheme | "warm-studio";

export function isReadyMadeProfileTheme(value: unknown): value is ReadyMadeProfileTheme {
  return READY_MADE_PROFILE_THEMES.includes(value as ReadyMadeProfileTheme);
}

export interface ProfileCustomizationValidationOptions {
  activeTheme?: ProfileAppearanceTheme;
  allowInvalidCustomPaletteContrast?: boolean;
}
export type ProfileTypeScale = "compact" | "comfortable" | "editorial";
export type ProfileLinkTreatment = "filled" | "outlined";
export type ProfileContentOrder = "links-first" | "section-first";
export const PROFILE_LAYOUT_BLOCKS = ["slideshow", "links", "section"] as const;
export type ProfileLayoutBlock = (typeof PROFILE_LAYOUT_BLOCKS)[number];
export type ProfileLayoutOrder = ProfileLayoutBlock[];
export type ProfileContactDisplay = "labels" | "icons-circle" | "icons-soft-square";
/** Style choices added after launch. Each is optional, so older profiles stay valid. */
export const PROFILE_STYLE_OPTIONS = {
  fontPairing: ["sans", "serif-heading", "serif", "mono-heading"],
  linkStyle: ["card", "tint", "solid", "outline", "plain"],
  cornerStyle: ["sharp", "soft", "round"],
  bannerStyle: ["tiles", "gradient", "solid", "none"],
  avatarShape: ["circle", "rounded", "square"],
  headerAlign: ["center", "left"],
} as const;
export type ProfileStyleField = keyof typeof PROFILE_STYLE_OPTIONS;
export type ProfileStyleChoices = {
  [Field in ProfileStyleField]?: (typeof PROFILE_STYLE_OPTIONS)[Field][number];
};
export type ProfileFontPairing = NonNullable<ProfileStyleChoices["fontPairing"]>;
export type ProfileLinkStyle = NonNullable<ProfileStyleChoices["linkStyle"]>;
export type ProfileCornerStyle = NonNullable<ProfileStyleChoices["cornerStyle"]>;
export type ProfileBannerStyle = NonNullable<ProfileStyleChoices["bannerStyle"]>;
export type ProfileAvatarShape = NonNullable<ProfileStyleChoices["avatarShape"]>;
export type ProfileHeaderAlign = NonNullable<ProfileStyleChoices["headerAlign"]>;
export const PROFILE_STYLE_FIELDS = Object.keys(PROFILE_STYLE_OPTIONS) as ProfileStyleField[];

export interface ProfileThemeColors {
  canvas: string;
  surface: string;
  ink: string;
  accent: string;
}
/** How much accent is mixed into a surface to make its soft tint. */
export const ACCENT_SOFT_AMOUNT = 0.12;

export type ProfileSection =
  { kind: "about"; body: string } | { kind: "services"; body: string; items?: string[] };

export interface ContactAction {
  kind: "email" | "phone" | "website";
  href: string;
  label: "Email" | "Phone" | "Website";
}

export interface ProfileCustomization extends ProfileStyleChoices {
  preset: ProfileAppearancePreset;
  accent: ProfileAccent;
  /** Any accent colour. Takes priority over `accent` except on the Custom palette. */
  accentColor?: string;
  typeScale: ProfileTypeScale;
  linkTreatment: ProfileLinkTreatment;
  contentOrder: ProfileContentOrder;
  layoutOrder?: ProfileLayoutOrder;
  contactDisplay?: ProfileContactDisplay;
  customColors?: ProfileThemeColors;
  identityColors?: ProfileIdentityColors;
  section?: ProfileSection;
}

export const DEFAULT_PROFILE_CONTACT_DISPLAY: ProfileContactDisplay = "icons-soft-square";

export const DEFAULT_CUSTOM_PROFILE_COLORS: ProfileThemeColors = {
  canvas: "#f4f6fa",
  surface: "#ffffff",
  ink: "#1b2433",
  accent: "#315fe4",
};

export const DEFAULT_CUSTOM_PROFILE_CUSTOMIZATION: ProfileCustomization = {
  preset: "custom",
  accent: "ink",
  typeScale: "comfortable",
  linkTreatment: "outlined",
  contentOrder: "links-first",
  contactDisplay: DEFAULT_PROFILE_CONTACT_DISPLAY,
  customColors: DEFAULT_CUSTOM_PROFILE_COLORS,
};

export const DEFAULT_WARM_STUDIO_CUSTOMIZATION: ProfileCustomization = {
  preset: "warm-studio",
  accent: "jade",
  typeScale: "comfortable",
  linkTreatment: "filled",
  contentOrder: "links-first",
  contactDisplay: DEFAULT_PROFILE_CONTACT_DISPLAY,
};

export function defaultProfileCustomizationForTheme(
  theme?: ProfileAppearanceTheme,
): ProfileCustomization {
  return theme === "custom"
    ? {
        ...DEFAULT_CUSTOM_PROFILE_CUSTOMIZATION,
        customColors: { ...DEFAULT_CUSTOM_PROFILE_COLORS },
      }
    : { ...DEFAULT_WARM_STUDIO_CUSTOMIZATION, preset: theme ?? "paper" };
}

export function defaultProfileLayoutOrder(contentOrder: ProfileContentOrder): ProfileLayoutOrder {
  return contentOrder === "section-first"
    ? ["slideshow", "section", "links"]
    : ["slideshow", "links", "section"];
}

const PROFILE_LAYOUT_BLOCK_SET = new Set<ProfileLayoutBlock>(PROFILE_LAYOUT_BLOCKS);

function isProfileLayoutOrder(value: unknown): value is ProfileLayoutOrder {
  return (
    Array.isArray(value) &&
    value.length === PROFILE_LAYOUT_BLOCKS.length &&
    value.every(
      (block) =>
        typeof block === "string" && PROFILE_LAYOUT_BLOCK_SET.has(block as ProfileLayoutBlock),
    ) &&
    new Set(value).size === PROFILE_LAYOUT_BLOCKS.length
  );
}

/** Returns only a complete, render-safe customization object from runtime data. */
export function normalizeProfileCustomization(
  value: unknown,
  theme?: ProfileAppearanceTheme,
): ProfileCustomization | undefined {
  if (!isRecord(value)) return undefined;
  const baseCustomization = {
    ...value,
    section: undefined,
    identityColors: undefined,
    contactDisplay: undefined,
    accentColor: undefined,
    ...Object.fromEntries(PROFILE_STYLE_FIELDS.map((field) => [field, undefined])),
  };
  if (
    validateProfileCustomization(baseCustomization as unknown as ProfileCustomization, {
      activeTheme: theme,
      allowInvalidCustomPaletteContrast: true,
    }).length > 0
  )
    return undefined;

  const normalized: ProfileCustomization = {
    preset: value.preset as ProfileCustomization["preset"],
    accent: value.accent as ProfileAccent,
    typeScale: value.typeScale as ProfileTypeScale,
    linkTreatment: value.linkTreatment as ProfileLinkTreatment,
    contentOrder: value.contentOrder as ProfileContentOrder,
    layoutOrder: isProfileLayoutOrder(value.layoutOrder)
      ? [...value.layoutOrder]
      : defaultProfileLayoutOrder(value.contentOrder as ProfileContentOrder),
    contactDisplay: normalizeContactDisplay(value.contactDisplay),
    ...normalizeStyleChoices(value),
  };
  if (isHexColor(value.accentColor)) normalized.accentColor = value.accentColor.toLowerCase();
  const customColors = normalizeProfileThemeColors(value.customColors);
  if (customColors !== undefined) normalized.customColors = customColors;
  const identityColors = normalizeIdentityColors(value.identityColors);
  if (identityColors !== undefined) normalized.identityColors = identityColors;
  if (isRecord(value.section) && sectionErrors(value.section).length === 0) {
    if (value.section.kind === "about") {
      normalized.section = { kind: "about", body: value.section.body as string };
    } else {
      normalized.section = {
        kind: "services",
        body: value.section.body as string,
        ...(value.section.items === undefined
          ? {}
          : { items: [...(value.section.items as string[])] }),
      };
    }
  }
  return normalized;
}

function isStyleChoice(field: ProfileStyleField, value: unknown): boolean {
  return (PROFILE_STYLE_OPTIONS[field] as readonly unknown[]).includes(value);
}

function normalizeStyleChoices(value: Record<string, unknown>): ProfileStyleChoices {
  return Object.fromEntries(
    PROFILE_STYLE_FIELDS.filter((field) => isStyleChoice(field, value[field])).map((field) => [
      field,
      value[field],
    ]),
  );
}

const PROFILE_PRESETS = new Set<unknown>([...READY_MADE_PROFILE_THEMES, "warm-studio", "custom"]);
const PROFILE_ACCENTS = new Set<ProfileAccent>(["coral", "jade", "ink"]);
const PROFILE_TYPE_SCALES = new Set<ProfileTypeScale>(["compact", "comfortable", "editorial"]);
const PROFILE_LINK_TREATMENTS = new Set<ProfileLinkTreatment>(["filled", "outlined"]);
const PROFILE_CONTENT_ORDERS = new Set<ProfileContentOrder>(["links-first", "section-first"]);
const PROFILE_CONTACT_DISPLAYS = new Set<ProfileContactDisplay>([
  "labels",
  "icons-circle",
  "icons-soft-square",
]);
const PROFILE_IDENTITY_COLOR_PRESET_SET = new Set<ProfileIdentityColorPreset>(
  PROFILE_IDENTITY_COLOR_PRESETS,
);
export const PROFILE_STYLE_FIELD_LABELS: Record<ProfileStyleField, string> = {
  fontPairing: "Font pairing",
  linkStyle: "Link style",
  cornerStyle: "Corner style",
  bannerStyle: "Banner style",
  avatarShape: "Photo shape",
  headerAlign: "Header alignment",
};
const PROFILE_THEME_COLOR_FIELDS = [
  "canvas",
  "surface",
  "ink",
  "accent",
] as const satisfies readonly (keyof ProfileThemeColors)[];

function profileThemeColorsShapeErrors(value: unknown): string[] {
  if (
    !isRecord(value) ||
    Object.keys(value).length !== PROFILE_THEME_COLOR_FIELDS.length ||
    PROFILE_THEME_COLOR_FIELDS.some((field) => !isHexColor(value[field]))
  ) {
    return ["The custom profile palette contains an invalid color."];
  }
  return [];
}

function profileThemeColorsErrors(value: unknown, includeContrast = true): string[] {
  const shapeErrors = profileThemeColorsShapeErrors(value);
  if (shapeErrors.length > 0 || !includeContrast || !isRecord(value)) return shapeErrors;
  const colors = value as unknown as ProfileThemeColors;
  const accentSoftSurface = mixHex(colors.surface, colors.accent, ACCENT_SOFT_AMOUNT);
  if (
    ![colors.canvas, colors.surface, accentSoftSurface].every((surface) =>
      meetsContrast(colors.ink, surface),
    )
  ) {
    return ["The custom profile text color does not meet contrast requirements."];
  }
  if (
    ![colors.surface, accentSoftSurface].every((surface) => meetsContrast(colors.accent, surface))
  ) {
    return ["The custom profile accent color does not meet contrast requirements."];
  }
  return [];
}

export function validateProfileThemeColors(value: unknown): string[] {
  return profileThemeColorsErrors(value);
}

/** Moves a custom palette only as far as it needs to become readable. */
export function makeProfileThemeColorsReadable(colors: ProfileThemeColors): ProfileThemeColors {
  const pole = isDarkSurface(colors.surface) ? "#000000" : "#ffffff";
  for (let step = 0; step <= 10; step += 1) {
    const canvas = mixHex(colors.canvas, pole, step / 10);
    const surface = mixHex(colors.surface, pole, step / 10);
    let accent = colors.accent;
    // The soft surface is tinted by the accent, so both move together.
    for (let pass = 0; pass < 4; pass += 1) {
      accent = ensureContrast(accent, [surface, mixHex(surface, accent, ACCENT_SOFT_AMOUNT)]);
    }
    const ink = ensureContrast(colors.ink, [
      canvas,
      surface,
      mixHex(surface, accent, ACCENT_SOFT_AMOUNT),
    ]);
    const candidate = { canvas, surface, ink, accent };
    if (validateProfileThemeColors(candidate).length === 0) return candidate;
  }
  return DEFAULT_CUSTOM_PROFILE_COLORS;
}

function normalizeProfileThemeColors(value: unknown): ProfileThemeColors | undefined {
  if (profileThemeColorsShapeErrors(value).length > 0 || !isRecord(value)) return undefined;
  return {
    canvas: (value.canvas as string).toLowerCase(),
    surface: (value.surface as string).toLowerCase(),
    ink: (value.ink as string).toLowerCase(),
    accent: (value.accent as string).toLowerCase(),
  };
}

function normalizeContactDisplay(value: unknown): ProfileContactDisplay {
  return PROFILE_CONTACT_DISPLAYS.has(value as ProfileContactDisplay)
    ? (value as ProfileContactDisplay)
    : "labels";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function sectionErrors(section: unknown): string[] {
  if (!isRecord(section)) return ["A profile section is invalid."];
  const errors: string[] = [];
  const kind = section.kind;
  const body = section.body;
  if (kind !== "about" && kind !== "services") errors.push("A profile section kind is invalid.");
  if (typeof body !== "string" || body.trim().length === 0) {
    errors.push("A profile section body must be nonblank.");
  } else if (kind === "about" && body.length > 280) {
    errors.push("An About section body can contain at most 280 characters.");
  } else if (kind === "services" && body.length > 160) {
    errors.push("A Services section body can contain at most 160 characters.");
  }
  if (kind === "about" && section.items !== undefined) {
    errors.push("An About section cannot contain service items.");
  }
  if (kind === "services" && section.items !== undefined) {
    if (!Array.isArray(section.items)) {
      errors.push("Services items must be a list.");
    } else {
      if (section.items.length > 3)
        errors.push("A Services section can contain at most three items.");
      section.items.forEach((item) => {
        if (typeof item !== "string" || item.trim().length === 0) {
          errors.push("Every service item must be nonblank.");
        } else if (item.length > 60) {
          errors.push("A service item can contain at most 60 characters.");
        }
      });
    }
  }
  return errors;
}

function identityColorError(field: ProfileIdentityField): string {
  return field === "name"
    ? "The profile name color is invalid."
    : "The profile bio color is invalid.";
}

function identityColorValue(value: unknown): ProfileIdentityColor | undefined {
  if (
    isRecord(value) &&
    Object.keys(value).length === 2 &&
    value.kind === "preset" &&
    PROFILE_IDENTITY_COLOR_PRESET_SET.has(value.value as ProfileIdentityColorPreset)
  ) {
    return { kind: "preset", value: value.value as ProfileIdentityColorPreset };
  }
  if (
    isRecord(value) &&
    Object.keys(value).length === 2 &&
    value.kind === "custom" &&
    isHexColor(value.hex)
  ) {
    return { kind: "custom", hex: value.hex.toLowerCase() };
  }
  return undefined;
}

function identityColorsErrors(value: unknown): string[] {
  if (value === undefined) return [];
  if (!isRecord(value)) return [identityColorError("name"), identityColorError("bio")];
  const errors = (["name", "bio"] as const)
    .filter((field) => value[field] !== undefined && identityColorValue(value[field]) === undefined)
    .map(identityColorError);
  for (const key of Object.keys(value)) {
    if (key !== "name" && key !== "bio") errors.push(identityColorError("name"));
  }
  return errors;
}

function normalizeIdentityColors(value: unknown): ProfileIdentityColors | undefined {
  if (!isRecord(value)) return undefined;
  const normalized: ProfileIdentityColors = {};
  for (const field of ["name", "bio"] satisfies readonly ProfileIdentityField[]) {
    const parsed = identityColorValue(value[field]);
    if (parsed === undefined || (parsed.kind === "preset" && parsed.value === "default")) continue;
    normalized[field] = parsed;
  }
  return Object.keys(normalized).length === 0 ? undefined : normalized;
}

/** Returns publication-blocking customization errors. */
export function validateProfileCustomization(
  customization: ProfileCustomization | undefined,
  options: ProfileCustomizationValidationOptions = {},
): string[] {
  if (customization === undefined) return [];
  const value: Record<string, unknown> = isRecord(customization) ? customization : {};
  const errors: string[] = [];
  if (!PROFILE_PRESETS.has(value.preset)) {
    errors.push("The profile customization preset is invalid.");
  }
  if (!PROFILE_ACCENTS.has(value.accent as ProfileAccent))
    errors.push("The profile customization accent is invalid.");
  if (value.accentColor !== undefined && !isHexColor(value.accentColor))
    errors.push("The profile customization accent color is invalid.");
  for (const field of PROFILE_STYLE_FIELDS) {
    if (value[field] !== undefined && !isStyleChoice(field, value[field]))
      errors.push(
        `The profile customization ${PROFILE_STYLE_FIELD_LABELS[field].toLowerCase()} is invalid.`,
      );
  }
  if (!PROFILE_TYPE_SCALES.has(value.typeScale as ProfileTypeScale))
    errors.push("The profile customization type scale is invalid.");
  if (!PROFILE_LINK_TREATMENTS.has(value.linkTreatment as ProfileLinkTreatment))
    errors.push("The profile customization link treatment is invalid.");
  if (!PROFILE_CONTENT_ORDERS.has(value.contentOrder as ProfileContentOrder))
    errors.push("The profile customization content order is invalid.");
  if (value.layoutOrder !== undefined && !isProfileLayoutOrder(value.layoutOrder)) {
    errors.push("The profile customization layout order is invalid.");
  }
  if (
    value.contactDisplay !== undefined &&
    !PROFILE_CONTACT_DISPLAYS.has(value.contactDisplay as ProfileContactDisplay)
  ) {
    errors.push("The profile customization contact display is invalid.");
  }
  const customPaletteActive =
    value.preset === "custom" &&
    (options.activeTheme === undefined || options.activeTheme === "custom");
  if (customPaletteActive && value.customColors === undefined) {
    errors.push("A custom profile palette is required.");
  }
  if (customPaletteActive && value.customColors !== undefined) {
    errors.push(
      ...profileThemeColorsErrors(value.customColors, !options.allowInvalidCustomPaletteContrast),
    );
  }
  errors.push(...identityColorsErrors(value.identityColors));
  if (value.section !== undefined) errors.push(...sectionErrors(value.section));
  return errors;
}

function httpsWebsite(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  if (value.trim().length === 0) return undefined;
  try {
    const url = new URL(value);
    return url.protocol.toLowerCase() === "https:" &&
      url.hostname.length > 0 &&
      url.username.length === 0 &&
      url.password.length === 0
      ? value.trim()
      : undefined;
  } catch {
    return undefined;
  }
}

function safePhone(value: unknown): string | undefined {
  if (typeof value !== "string" || value.trim().length === 0) return undefined;
  const phone = value.trim();
  return /^[0-9+().\- x#*]+$/.test(phone) ? phone : undefined;
}

function ordinaryEmail(value: unknown): string | undefined {
  if (
    typeof value !== "string" ||
    !/^[A-Za-z0-9!$&'*+/=^_`{|}~-]+(?:\.[A-Za-z0-9!$&'*+/=^_`{|}~-]+)*@[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)+$/.test(
      value,
    )
  ) {
    return undefined;
  }
  return value;
}

export function getAutomaticContactActions(fields: {
  email?: string;
  phone?: string;
  website?: string;
}): ContactAction[] {
  const actions: ContactAction[] = [];
  const email = ordinaryEmail(fields.email);
  if (email) actions.push({ kind: "email", href: `mailto:${email}`, label: "Email" });
  const phone = safePhone(fields.phone);
  if (phone) actions.push({ kind: "phone", href: `tel:${phone}`, label: "Phone" });
  const website = fields.website === undefined ? undefined : httpsWebsite(fields.website);
  if (website !== undefined) actions.push({ kind: "website", href: website, label: "Website" });
  return actions;
}
