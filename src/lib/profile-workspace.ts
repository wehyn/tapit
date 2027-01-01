/** The three tabs on the Customize screen. */
export const PROFILE_CUSTOMIZATION_TABS = ["theme", "style", "layout"] as const;
export type ProfileCustomizationTab = (typeof PROFILE_CUSTOMIZATION_TABS)[number];

/** Places a link or an error can point to: a tab, or a media section inside Layout. */
export const PROFILE_CUSTOMIZATION_CATEGORIES = [
  ...PROFILE_CUSTOMIZATION_TABS,
  "media",
  "slideshow",
] as const;

export type ProfileCustomizationCategory = (typeof PROFILE_CUSTOMIZATION_CATEGORIES)[number];
export type ProfileCustomizationFocusRequest = {
  category: ProfileCustomizationCategory;
  sequence: number;
};

/** Section names used by links from before the tabs were regrouped. */
const LEGACY_CATEGORIES: Record<string, ProfileCustomizationCategory> = {
  overview: "theme",
  identity: "theme",
};

export function parseProfileCustomizationCategory(
  value: unknown,
): ProfileCustomizationCategory | undefined {
  if (typeof value !== "string") return undefined;
  return (
    PROFILE_CUSTOMIZATION_CATEGORIES.find((category) => category === value) ??
    (Object.hasOwn(LEGACY_CATEGORIES, value) ? LEGACY_CATEGORIES[value] : undefined)
  );
}

export function profileCustomizationTab(
  category: ProfileCustomizationCategory,
): ProfileCustomizationTab {
  return category === "media" || category === "slideshow" ? "layout" : category;
}

const MARKERS: Record<ProfileCustomizationCategory, readonly string[]> = {
  theme: [
    "profile customization preset",
    "profile customization accent",
    "ready-made profile theme",
    "custom profile palette",
    "custom profile text",
    "custom profile accent",
    "profile name color",
    "profile bio color",
  ],
  style: [
    "profile customization type scale",
    "profile customization font pairing",
    "profile customization link treatment",
    "profile customization link style",
    "profile customization corner style",
    "profile customization photo shape",
    "profile customization contact display",
  ],
  layout: [
    "profile customization content order",
    "profile customization layout order",
    "profile customization banner style",
    "profile customization header alignment",
  ],
  media: [
    "profile media",
    "hero height",
    "background image",
    "background horizontal position",
    "background vertical position",
  ],
  slideshow: ["media autoplay", "slideshow"],
};

function includesMarker(error: string, markers: readonly string[]): boolean {
  const normalized = error.toLowerCase();
  return markers.some((marker) => normalized.includes(marker));
}

export function classifyProfileWorkspaceError(
  error: string,
): ProfileCustomizationCategory | undefined {
  return PROFILE_CUSTOMIZATION_CATEGORIES.find((category) =>
    includesMarker(error, MARKERS[category]),
  );
}

export function splitProfileWorkspaceErrors(errors: readonly string[]): {
  profile: string[];
  customization: string[];
} {
  return errors.reduce(
    (result, error) => {
      if (classifyProfileWorkspaceError(error) === undefined) result.profile.push(error);
      else result.customization.push(error);
      return result;
    },
    { profile: [], customization: [] } as { profile: string[]; customization: string[] },
  );
}
