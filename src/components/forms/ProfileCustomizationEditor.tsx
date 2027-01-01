"use client";

import {
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from "react";

import { isHexColor } from "@/lib/color-contrast";
import { validateLimitedProfileContent, type ProfileTheme } from "@/lib/domain";
import {
  PROFILE_ACCENT_SWATCHES,
  PROFILE_FONT_FAMILIES,
  PROFILE_THEMES,
  profileColorWasAdjusted,
  profilePaletteFor,
  requestedProfileAccent,
  requestedProfileIdentityColor,
  resolveProfileAppearance,
} from "@/lib/profile-appearance";
import {
  DEFAULT_CUSTOM_PROFILE_COLORS,
  PROFILE_IDENTITY_COLOR_PRESETS,
  defaultProfileCustomizationForTheme,
  defaultProfileLayoutOrder,
  isReadyMadeProfileTheme,
  makeProfileThemeColorsReadable,
  type ProfileAppearancePreset,
  type ProfileCustomization,
  type ProfileIdentityColor,
  type ProfileIdentityField,
  type ProfileThemeColors,
} from "@/lib/profile-customization";
import {
  PROFILE_CUSTOMIZATION_CATEGORIES,
  PROFILE_CUSTOMIZATION_TABS,
  classifyProfileWorkspaceError,
  profileCustomizationTab,
  type ProfileCustomizationCategory,
  type ProfileCustomizationFocusRequest,
  type ProfileCustomizationTab,
} from "@/lib/profile-workspace";
import type { ProfileMediaImage, ProfileMediaPresentation } from "@/lib/profile-media";
import type { PendingProfileMediaUpload } from "@/lib/profile-media-preview";
import { ProfileColorPicker } from "@/components/forms/ProfileColorPicker";
import { ProfileMediaEditor } from "@/components/forms/ProfileMediaEditor";
import { ProfileLayoutOrderEditor } from "@/components/forms/ProfileLayoutOrderEditor";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { Notice } from "@/components/ui/Notice";
import { segmentedClass, segmentedItemClass } from "@/components/ui/Segmented";

export type ProfileCustomizationEditorProps = {
  barePanels?: boolean;
  hasCardOwnerFeatures?: boolean;
  customization?: ProfileCustomization;
  errors?: readonly string[];
  categoryFocusRequest?: ProfileCustomizationFocusRequest;
  media?: ProfileMediaPresentation;
  mediaBusy?: boolean;
  mediaError?: string;
  onChange: (next: ProfileCustomization | undefined) => void;
  onMediaChange?: (next: ProfileMediaPresentation | undefined) => void;
  onMediaPendingPreviewChange?: (pending: PendingProfileMediaUpload[]) => void;
  onMediaErrorClear?: () => void;
  onMediaUploadCancel?: () => void;
  onMediaUpload?: (file: File, target: "background" | "slideshow") => Promise<ProfileMediaImage>;
  onThemeChange?: (theme: ProfileTheme) => void;
  theme?: ProfileTheme;
};

const tabLabels: Record<ProfileCustomizationTab, string> = {
  theme: "Theme",
  style: "Style",
  layout: "Layout",
};

function groupClass(barePanels: boolean) {
  return barePanels
    ? "flex min-w-0 flex-col gap-4 rounded-card bg-tapit-surface p-6 shadow-card"
    : "flex min-w-0 flex-col gap-4";
}

const groupLegendClass = "pb-4 text-lg font-semibold text-tapit-ink";
const groupDescriptionClass = "-mt-2 text-sm text-tapit-muted";
const hintClass = "text-xs text-tapit-muted";
const keyboardFocusRingClass =
  "has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-tapit-focus has-[:focus-visible]:ring-offset-2";

function PresetRadio({
  value,
  label,
  description,
  colors,
  checked,
  disabled,
  name,
  ariaDescribedBy,
  onChange,
}: {
  value: ProfileAppearancePreset;
  label: string;
  description: string;
  colors: ProfileThemeColors;
  checked: boolean;
  disabled: boolean;
  name: string;
  ariaDescribedBy?: string;
  onChange: (value: ProfileAppearancePreset) => void;
}) {
  return (
    <label
      className={`relative flex cursor-pointer flex-col gap-3 rounded-control p-3 transition-colors ${keyboardFocusRingClass} ${
        disabled ? "cursor-not-allowed opacity-55" : ""
      } ${checked ? "bg-tapit-accent-soft text-tapit-accent-strong" : "bg-tapit-soft-surface text-tapit-ink"}`}
    >
      <input
        aria-describedby={ariaDescribedBy}
        aria-label={label}
        checked={checked}
        className="absolute inset-0 z-10 size-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
        disabled={disabled}
        name={name}
        onChange={() => onChange(value)}
        type="radio"
        value={value}
      />
      <span
        aria-hidden="true"
        className="flex h-20 flex-col items-center justify-center gap-2 rounded-control"
        style={{ backgroundColor: colors.canvas }}
      >
        <span className="size-7 rounded-full" style={{ backgroundColor: colors.accent }} />
        <span className="h-2 w-14 rounded-full" style={{ backgroundColor: colors.ink }} />
        <span className="h-3 w-18 rounded-full" style={{ backgroundColor: colors.surface }} />
      </span>
      <span className="flex flex-col gap-1">
        <span className="flex items-start justify-between gap-2">
          <span className="text-sm font-semibold">{label}</span>
          {checked ? <Icon className="size-4 shrink-0" name="check" weight="bold" /> : null}
        </span>
        <span className={`text-xs ${checked ? "text-tapit-ink" : "text-tapit-muted"}`}>
          {description}
        </span>
      </span>
    </label>
  );
}

type Choice<T extends string> = { value: T; label: string; sample?: ReactNode };

function ChoiceGroup<T extends string>({
  barePanels,
  error,
  hint,
  label,
  name,
  onChange,
  options,
  value,
}: {
  barePanels: boolean;
  error?: string;
  hint?: string;
  label: string;
  name: string;
  onChange: (value: T) => void;
  options: readonly Choice<T>[];
  value: T;
}) {
  const sampled = options.some((option) => option.sample !== undefined);
  return (
    <div className={groupClass(barePanels)}>
      <fieldset className="flex min-w-0 flex-col gap-4">
        <legend className={groupLegendClass}>{label}</legend>
        {error ? (
          <p className="text-sm font-medium text-tapit-danger" id={`${name}-error`} role="alert">
            {error}
          </p>
        ) : null}
        <div
          className={
            sampled
              ? "grid grid-cols-[repeat(auto-fill,minmax(6.5rem,1fr))] gap-2"
              : `${segmentedClass("soft")} flex-wrap self-start`
          }
        >
          {options.map((option) => {
            const checked = value === option.value;
            return (
              <label
                className={`relative cursor-pointer ${keyboardFocusRingClass} ${
                  sampled
                    ? `flex min-w-0 flex-col items-center gap-2 rounded-control p-3 text-center text-sm font-semibold transition-colors ${checked ? "bg-tapit-accent-soft text-tapit-accent-strong" : "bg-tapit-soft-surface text-tapit-ink"}`
                    : segmentedItemClass(checked)
                }`}
                key={option.value}
              >
                <input
                  aria-describedby={error ? `${name}-error` : undefined}
                  checked={checked}
                  className="absolute inset-0 z-10 size-full cursor-pointer opacity-0"
                  name={name}
                  onChange={() => onChange(option.value)}
                  type="radio"
                  value={option.value}
                />
                {option.sample ? (
                  <span aria-hidden="true" className="grid h-12 w-full place-items-center">
                    {option.sample}
                  </span>
                ) : null}
                <span>{option.label}</span>
              </label>
            );
          })}
        </div>
        {hint ? <p className={hintClass}>{hint}</p> : null}
      </fieldset>
    </div>
  );
}

/** Samples are drawn in the editor's own colours, so only the shape changes between options. */
function LinkSample({ className = "", style }: { className?: string; style?: CSSProperties }) {
  return (
    <span className={`flex h-8 w-full items-center gap-2 px-2 ${className}`} style={style}>
      <span className="size-3 shrink-0 rounded-full bg-current" />
      <span className="h-1 flex-1 rounded-full bg-current" />
    </span>
  );
}

const fontChoices = [
  { value: "sans", label: "Clean" },
  { value: "serif-heading", label: "Serif name" },
  { value: "serif", label: "Full serif" },
  { value: "mono-heading", label: "Mono name" },
] as const;
const fontOptions = fontChoices.map((option) => ({
  ...option,
  sample: (
    <span
      className="text-lg font-semibold"
      style={{ fontFamily: PROFILE_FONT_FAMILIES[option.value].heading }}
    >
      Aa
      <span
        className="text-sm font-normal"
        style={{
          fontFamily: PROFILE_FONT_FAMILIES[option.value].body ?? "ui-sans-serif, sans-serif",
        }}
      >
        {" "}
        Aa
      </span>
    </span>
  ),
}));

const linkStyleOptions = [
  {
    value: "card",
    label: "Cards",
    sample: <LinkSample className="rounded-control bg-tapit-surface text-tapit-ink shadow-card" />,
  },
  {
    value: "tint",
    label: "Tinted",
    sample: <LinkSample className="rounded-control bg-tapit-accent/20 text-tapit-accent-strong" />,
  },
  {
    value: "solid",
    label: "Solid",
    sample: <LinkSample className="rounded-control bg-tapit-accent text-tapit-accent-foreground" />,
  },
  {
    value: "outline",
    label: "Outline",
    sample: (
      <LinkSample className="tapit-profile-outline rounded-control text-tapit-accent-strong" />
    ),
  },
  { value: "plain", label: "Plain", sample: <LinkSample className="text-tapit-accent-strong" /> },
] as const;

const cornerOptions = (
  [
    ["sharp", "Sharp", 3],
    ["soft", "Soft", 10],
    ["round", "Round", 9999],
  ] as const
).map(([value, label, borderRadius]) => ({
  value,
  label,
  sample: <span className="h-8 w-16 bg-tapit-accent" style={{ borderRadius }} />,
}));

const avatarOptions = (
  [
    ["circle", "Circle", 9999],
    ["rounded", "Rounded", 12],
    ["square", "Square", 2],
  ] as const
).map(([value, label, borderRadius]) => ({
  value,
  label,
  sample: <span className="size-10 bg-tapit-accent" style={{ borderRadius }} />,
}));

const bannerOptions = [
  {
    value: "tiles",
    label: "Tiles",
    sample: (
      <span className="grid h-8 w-full grid-cols-3 gap-1">
        <span className="rounded-control bg-tapit-accent/20" />
        <span className="rounded-control bg-tapit-accent/40" />
        <span className="rounded-control bg-tapit-accent/60" />
      </span>
    ),
  },
  {
    value: "gradient",
    label: "Gradient",
    sample: (
      <span className="h-8 w-full rounded-control bg-linear-to-br from-tapit-accent to-tapit-accent-soft" />
    ),
  },
  {
    value: "solid",
    label: "Solid color",
    sample: <span className="h-8 w-full rounded-control bg-tapit-accent" />,
  },
  {
    value: "none",
    label: "No banner",
    sample: <span className="h-8 w-full rounded-control bg-tapit-surface" />,
  },
] as const;

function copyCustomization(customization: ProfileCustomization): ProfileCustomization {
  return {
    ...customization,
    ...(customization.layoutOrder ? { layoutOrder: [...customization.layoutOrder] } : {}),
    ...(customization.customColors ? { customColors: { ...customization.customColors } } : {}),
    ...(customization.identityColors
      ? { identityColors: { ...customization.identityColors } }
      : {}),
    ...(customization.section
      ? {
          section: {
            ...customization.section,
            ...(customization.section.kind === "services"
              ? {
                  items: customization.section.items ? [...customization.section.items] : undefined,
                }
              : {}),
          },
        }
      : {}),
  };
}

const identityFields: readonly { field: ProfileIdentityField; label: string }[] = [
  { field: "name", label: "Name" },
  { field: "bio", label: "Bio / role" },
];
const identityPresetLabels = { default: "Default", coral: "Coral", jade: "Jade", ink: "Ink" };
const ADJUSTED_NOTE = "Adjusted slightly so it stays readable on this theme.";

function ColorControls({
  accentError,
  barePanels,
  customization,
  errorFor,
  onChange,
  preset,
}: {
  accentError?: string;
  barePanels: boolean;
  customization: ProfileCustomization;
  errorFor: (field: ProfileIdentityField) => string | undefined;
  onChange: (next: ProfileCustomization) => void;
  preset: ProfileAppearancePreset;
}) {
  const palette = profilePaletteFor(preset, customization.customColors);
  const appearance = resolveProfileAppearance(customization);
  const accent = requestedProfileAccent(customization, preset, palette);
  const accentChoices = [
    { id: "jade", label: "Theme", color: palette.accent },
    { id: "coral", label: "Coral", color: "#a84431" },
    { id: "ink", label: "Ink", color: palette.ink },
    ...PROFILE_ACCENT_SWATCHES,
  ];
  const selectedAccent = customization.accentColor
    ? (PROFILE_ACCENT_SWATCHES.find((swatch) => swatch.color === customization.accentColor)?.id ??
      "custom")
    : customization.accent;

  function setIdentityColor(field: ProfileIdentityField, color: ProfileIdentityColor | undefined) {
    const identityColors = { ...customization.identityColors };
    if (color === undefined) delete identityColors[field];
    else identityColors[field] = color;
    onChange({
      ...copyCustomization(customization),
      identityColors: Object.keys(identityColors).length > 0 ? identityColors : undefined,
    });
  }

  return (
    <div className={groupClass(barePanels)}>
      <fieldset className="flex min-w-0 flex-col gap-4">
        <legend className={groupLegendClass}>Colors</legend>
        <p className={groupDescriptionClass}>
          Change the accent and your name and bio on top of the theme.
        </p>
        {preset === "custom" ? null : (
          <ProfileColorPicker
            choices={accentChoices}
            color={accent}
            error={accentError}
            label="Accent"
            note={
              selectedAccent !== "jade" &&
              profileColorWasAdjusted(accent, appearance.colors.accentText)
                ? ADJUSTED_NOTE
                : undefined
            }
            onCustomColor={(accentColor) =>
              onChange({ ...copyCustomization(customization), accentColor })
            }
            onSelect={(id) => {
              const swatch = PROFILE_ACCENT_SWATCHES.find((option) => option.id === id);
              onChange({
                ...copyCustomization(customization),
                accent: id === "coral" || id === "ink" ? id : "jade",
                accentColor: swatch?.color,
              });
            }}
            selected={selectedAccent}
          />
        )}
        {identityFields.map(({ field, label }) => {
          const value = customization.identityColors?.[field];
          const requested = requestedProfileIdentityColor(value, field, palette);
          const shown = field === "name" ? appearance.nameColor : appearance.bioColor;
          return (
            <ProfileColorPicker
              choices={PROFILE_IDENTITY_COLOR_PRESETS.map((id) => ({
                id,
                label: identityPresetLabels[id],
                color: requestedProfileIdentityColor({ kind: "preset", value: id }, field, palette),
              }))}
              color={requested}
              error={errorFor(field)}
              key={field}
              label={label}
              note={profileColorWasAdjusted(requested, shown) ? ADJUSTED_NOTE : undefined}
              onCustomColor={(hex) => setIdentityColor(field, { kind: "custom", hex })}
              onSelect={(id) => {
                const presetId = PROFILE_IDENTITY_COLOR_PRESETS.find((option) => option === id);
                setIdentityColor(
                  field,
                  presetId === undefined || presetId === "default"
                    ? undefined
                    : { kind: "preset", value: presetId },
                );
              }}
              selected={
                value === undefined ? "default" : value.kind === "custom" ? "custom" : value.value
              }
            />
          );
        })}
      </fieldset>
    </div>
  );
}

const customColorFields: readonly (readonly [keyof ProfileThemeColors, string])[] = [
  ["canvas", "Page background"],
  ["surface", "Profile surface"],
  ["ink", "Profile text"],
  ["accent", "Profile accent"],
];

function CustomPaletteColorField({
  field,
  label,
  value,
  barePanels,
  onChange,
}: {
  field: keyof ProfileThemeColors;
  label: string;
  value: string;
  barePanels: boolean;
  onChange: (field: keyof ProfileThemeColors, value: string) => void;
}) {
  const [draftHex, setDraftHex] = useState(value);
  const [committedValue, setCommittedValue] = useState(value);
  if (value !== committedValue) {
    // The palette can also change from outside this field, such as the contrast fix.
    setCommittedValue(value);
    if (draftHex.toLowerCase() !== value) setDraftHex(value);
  }
  const color = barePanels
    ? (isHexColor(draftHex) ? draftHex : value).toLowerCase()
    : isHexColor(draftHex)
      ? draftHex
      : value;

  function commit(next: string) {
    setDraftHex(next);
    if (isHexColor(next)) onChange(field, next.toLowerCase());
  }

  return (
    <label
      className={
        barePanels
          ? "grid min-w-0 gap-2"
          : "grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center"
      }
    >
      <span className="text-sm font-semibold text-tapit-ink">{label}</span>
      <span className="flex items-center gap-3">
        {barePanels ? (
          <span className="relative size-11 shrink-0">
            <input
              aria-label={`${label} color`}
              className="peer absolute inset-0 z-10 size-full cursor-pointer opacity-0 focus-visible:outline-none"
              onChange={(event) => commit(event.target.value)}
              type="color"
              value={color}
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 rounded-full shadow-card peer-focus-visible:ring-2 peer-focus-visible:ring-tapit-focus peer-focus-visible:ring-offset-2"
              style={{ backgroundColor: color }}
            />
          </span>
        ) : (
          <input
            aria-label={`${label} color`}
            className="size-11 shrink-0 cursor-pointer rounded-control bg-tapit-soft-surface p-1"
            onChange={(event) => commit(event.target.value)}
            type="color"
            value={color}
          />
        )}
        <input
          aria-label={`${label} hex`}
          autoCapitalize="characters"
          autoComplete="off"
          className="min-h-11 w-32 rounded-control bg-tapit-soft-surface px-4 font-mono text-sm uppercase text-tapit-ink transition-colors focus:bg-tapit-surface focus:outline-3 focus:outline-offset-2 focus:outline-tapit-accent"
          maxLength={7}
          onChange={(event) => commit(event.target.value)}
          pattern="^#[0-9a-fA-F]{6}$"
          spellCheck={false}
          value={draftHex}
        />
      </span>
      {!isHexColor(draftHex) ? (
        <span className="text-xs text-tapit-danger sm:col-span-2">Enter a 6-digit hex color.</span>
      ) : null}
    </label>
  );
}

function CustomPaletteControls({
  customization,
  error,
  barePanels,
  onChange,
}: {
  customization: ProfileCustomization;
  error?: string;
  barePanels: boolean;
  onChange: (next: ProfileCustomization) => void;
}) {
  const colors = customization.customColors ?? DEFAULT_CUSTOM_PROFILE_COLORS;

  function updateColor(field: keyof ProfileThemeColors, color: string) {
    onChange({
      ...copyCustomization(customization),
      customColors: { ...colors, [field]: color },
    });
  }

  return (
    <div className={groupClass(barePanels)}>
      <fieldset className="flex min-w-0 flex-col gap-4">
        <legend className={groupLegendClass}>Custom palette</legend>
        <p className={groupDescriptionClass}>
          Choose the page, surface, text, and accent colors. Text and links must stay readable to
          publish.
        </p>
        <div className={barePanels ? "grid gap-4" : "grid gap-4 sm:grid-cols-2"}>
          {customColorFields.map(([field, label]) => (
            <CustomPaletteColorField
              barePanels={barePanels}
              field={field}
              key={field}
              label={label}
              onChange={updateColor}
              value={colors[field]}
            />
          ))}
        </div>
        {error ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-control bg-tapit-danger-soft p-3">
            <p className="text-sm font-medium text-tapit-danger" role="alert">
              {error}
            </p>
            <Button
              onClick={() =>
                onChange({
                  ...copyCustomization(customization),
                  customColors: makeProfileThemeColorsReadable(colors),
                })
              }
              type="button"
              variant="secondary"
            >
              Make colors readable
            </Button>
          </div>
        ) : null}
      </fieldset>
    </div>
  );
}

function TabErrorIndicator({ errorId }: { errorId: string }) {
  return (
    <span className="inline-flex items-center gap-1 text-xs font-semibold text-tapit-danger">
      <Icon className="size-4" name="warning" weight="bold" />
      <span id={errorId}>Needs attention</span>
    </span>
  );
}

function CategoryErrorList({ errors }: { errors: readonly string[] }) {
  if (errors.length === 0) return null;
  return (
    <ul
      className="grid gap-2 rounded-control bg-tapit-danger-soft p-4 text-sm text-tapit-danger"
      role="alert"
    >
      {errors.map((error) => (
        <li key={error}>{error}</li>
      ))}
    </ul>
  );
}

export function ProfileCustomizationEditor({
  barePanels = false,
  hasCardOwnerFeatures = true,
  customization,
  errors = [],
  categoryFocusRequest,
  media,
  mediaBusy,
  mediaError,
  onChange,
  onMediaChange,
  onMediaPendingPreviewChange,
  onMediaErrorClear,
  onMediaUploadCancel,
  onMediaUpload,
  onThemeChange,
  theme,
}: ProfileCustomizationEditorProps) {
  const baseId = useId();
  const panelRefs = useRef<Partial<Record<ProfileCustomizationTab, HTMLElement | null>>>({});
  const tabRefs = useRef<Partial<Record<ProfileCustomizationTab, HTMLButtonElement | null>>>({});
  const focusPanelRef = useRef(false);
  const handledFocusSequenceRef = useRef(0);
  const [selection, setSelection] = useState(() => ({
    tab: profileCustomizationTab(categoryFocusRequest?.category ?? "theme"),
    sequence: categoryFocusRequest?.sequence ?? 0,
  }));
  const selectedPreset: ProfileAppearancePreset =
    customization?.preset === "warm-studio" ? "warm-studio" : (theme ?? "paper");
  const themeDefaults = defaultProfileCustomizationForTheme(theme);
  const activeCustomization: ProfileCustomization =
    customization === undefined
      ? themeDefaults
      : customization.preset === selectedPreset
        ? customization
        : {
            // A saved customization for another theme only contributes its content choices.
            ...themeDefaults,
            contentOrder: customization.contentOrder,
            layoutOrder: customization.layoutOrder,
            contactDisplay: customization.contactDisplay,
            customColors: customization.customColors ?? themeDefaults.customColors,
            section: customization.section,
          };
  const availableTabs: readonly ProfileCustomizationTab[] = hasCardOwnerFeatures
    ? PROFILE_CUSTOMIZATION_TABS
    : PROFILE_CUSTOMIZATION_TABS.filter((tab) => tab !== "style");
  const requestedTab =
    categoryFocusRequest !== undefined && selection.sequence !== categoryFocusRequest.sequence
      ? profileCustomizationTab(categoryFocusRequest.category)
      : selection.tab;
  const activeTab = availableTabs.includes(requestedTab) ? requestedTab : "theme";

  useEffect(() => {
    if (!focusPanelRef.current) return;
    focusPanelRef.current = false;
    // The tab was just used, so its panel already starts in view.
    panelRefs.current[activeTab]?.focus({ preventScroll: true });
  }, [activeTab]);

  useEffect(() => {
    if (
      categoryFocusRequest === undefined ||
      categoryFocusRequest.sequence <= handledFocusSequenceRef.current ||
      activeTab !== profileCustomizationTab(categoryFocusRequest.category)
    )
      return;
    const focusFrame = window.requestAnimationFrame(() => {
      const panel = panelRefs.current[activeTab];
      if (!panel) return;
      const section = panel.querySelector<HTMLElement>(
        `[data-media-section="${categoryFocusRequest.category}"]`,
      );
      (section ?? panel).focus();
      handledFocusSequenceRef.current = categoryFocusRequest.sequence;
    });
    return () => window.cancelAnimationFrame(focusFrame);
  }, [activeTab, categoryFocusRequest]);

  const categoryErrors = Object.fromEntries(
    PROFILE_CUSTOMIZATION_CATEGORIES.map((category) => [
      category,
      errors.filter((error) => classifyProfileWorkspaceError(error) === category),
    ]),
  ) as Record<ProfileCustomizationCategory, string[]>;
  const tabHasErrors = (tab: ProfileCustomizationTab) =>
    PROFILE_CUSTOMIZATION_CATEGORIES.some(
      (category) =>
        profileCustomizationTab(category) === tab && categoryErrors[category].length > 0,
    ) ||
    (tab === "layout" && Boolean(mediaError));

  function update(patch: Partial<ProfileCustomization>) {
    onChange(copyCustomization({ ...activeCustomization, ...patch }));
  }

  const errorId = (name: string) => `${baseId}-${name}-error`;
  const findError = (...needles: string[]) =>
    errors.find((error) => needles.some((needle) => error.toLowerCase().includes(needle)));
  const styleError = (field: string) => findError(`profile customization ${field}`);
  const presetError = findError("profile customization preset", "ready-made profile theme");

  function selectTab(tab: ProfileCustomizationTab) {
    setSelection({ tab, sequence: categoryFocusRequest?.sequence ?? 0 });
  }

  function handleTabKeyDown(
    event: ReactKeyboardEvent<HTMLButtonElement>,
    tab: ProfileCustomizationTab,
  ) {
    const currentIndex = availableTabs.indexOf(tab);
    const count = availableTabs.length;
    const nextIndex = {
      ArrowRight: (currentIndex + 1) % count,
      ArrowLeft: (currentIndex - 1 + count) % count,
      Home: 0,
      End: count - 1,
    }[event.key];
    const nextTab = nextIndex === undefined ? undefined : availableTabs[nextIndex];
    if (nextTab === undefined) return;
    event.preventDefault();
    selectTab(nextTab);
    tabRefs.current[nextTab]?.focus();
  }

  function handleTabClick(tab: ProfileCustomizationTab) {
    if (activeTab === tab) {
      panelRefs.current[tab]?.focus({ preventScroll: true });
      return;
    }
    focusPanelRef.current = true;
    selectTab(tab);
  }

  function choosePreset(preset: ProfileAppearancePreset) {
    if (preset === selectedPreset && hasCardOwnerFeatures) return;
    const defaults = defaultProfileCustomizationForTheme(
      preset === "warm-studio" ? "paper" : preset,
    );
    onChange(
      hasCardOwnerFeatures
        ? copyCustomization({
            // A theme replaces every colour and leaves the style and layout choices alone.
            ...(customization === undefined ? defaults : activeCustomization),
            preset,
            accent: defaults.accent,
            accentColor: undefined,
            identityColors: undefined,
            customColors: activeCustomization.customColors ?? defaults.customColors,
          })
        : {
            ...defaultProfileCustomizationForTheme(
              isReadyMadeProfileTheme(preset) ? preset : "paper",
            ),
            ...(activeCustomization.section === undefined
              ? {}
              : { section: activeCustomization.section }),
          },
    );
    const nextTheme = preset === "warm-studio" ? "paper" : preset;
    onThemeChange?.(
      hasCardOwnerFeatures || isReadyMadeProfileTheme(nextTheme) ? nextTheme : "paper",
    );
  }

  // Card-owner choices can outlive the card, and they block saving until they are cleared.
  const needsReadyMadeReset =
    !hasCardOwnerFeatures &&
    validateLimitedProfileContent({ links: [], theme, customization }).length > 0;

  const panelStackClass = barePanels ? "grid min-w-0 gap-4" : "grid min-w-0 gap-8";
  const pairedPanelClass = barePanels ? "grid gap-4 @2xl:grid-cols-2" : "grid gap-8";
  const appearance = resolveProfileAppearance(activeCustomization);
  const visibleThemes = PROFILE_THEMES.filter(
    ({ value }) => hasCardOwnerFeatures || isReadyMadeProfileTheme(value),
  );

  const mediaPanel =
    onMediaChange && onMediaUpload ? (
      <div className={groupClass(barePanels)}>
        <CategoryErrorList
          errors={[...categoryErrors.media, ...categoryErrors.slideshow].filter(
            (error) => error !== mediaError,
          )}
        />
        <ProfileMediaEditor
          barePanels={barePanels}
          busy={mediaBusy}
          error={mediaError}
          hasCardOwnerFeatures={hasCardOwnerFeatures}
          media={media}
          onChange={onMediaChange}
          onMediaErrorClear={onMediaErrorClear}
          onMediaUploadCancel={onMediaUploadCancel}
          onPendingPreviewChange={onMediaPendingPreviewChange}
          onUpload={onMediaUpload}
        />
      </div>
    ) : (
      <Notice tone={mediaError ? "error" : "neutral"}>
        {mediaError ? <span className="block">{mediaError}</span> : null}
        <span>
          Media controls are unavailable because both media change and upload handlers are required.
        </span>
      </Notice>
    );

  const panels: Record<ProfileCustomizationTab, ReactNode> = {
    theme: (
      <div className={panelStackClass}>
        <div className={groupClass(barePanels)}>
          <fieldset className="flex min-w-0 flex-col gap-4">
            <legend className={groupLegendClass}>Theme</legend>
            <p className={groupDescriptionClass}>
              {hasCardOwnerFeatures
                ? "A theme sets every color at once. Choices you make in Style and Layout stay."
                : "Choose a ready-made look. Claim a card to change colors, fonts, and layout."}
            </p>
            {presetError ? (
              <p
                className="text-sm font-medium text-tapit-danger"
                id={errorId("preset")}
                role="alert"
              >
                {presetError}
              </p>
            ) : null}
            {needsReadyMadeReset ? (
              <Notice>
                <p>
                  Your draft uses options that need a card. Switch to a ready-made theme to save
                  changes.
                </p>
                <Button
                  className="mt-3"
                  onClick={() => choosePreset(selectedPreset)}
                  type="button"
                  variant="secondary"
                >
                  Use a ready-made theme
                </Button>
              </Notice>
            ) : null}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fill,minmax(9rem,1fr))]">
              {visibleThemes.map((option) => {
                const palette = profilePaletteFor(option.value, activeCustomization.customColors);
                return (
                  <PresetRadio
                    ariaDescribedBy={presetError ? errorId("preset") : undefined}
                    checked={selectedPreset === option.value}
                    colors={{
                      canvas: palette.page,
                      surface: palette.surface,
                      ink: palette.ink,
                      accent: palette.accent,
                    }}
                    description={option.description}
                    disabled={option.value !== "warm-studio" && onThemeChange === undefined}
                    key={option.value}
                    label={option.label}
                    name={`${baseId}-preset`}
                    onChange={choosePreset}
                    value={option.value}
                  />
                );
              })}
            </div>
          </fieldset>
        </div>
        {hasCardOwnerFeatures ? (
          <>
            {selectedPreset === "custom" ? (
              <CustomPaletteControls
                barePanels={barePanels}
                customization={activeCustomization}
                error={findError(
                  "custom profile palette",
                  "custom profile text",
                  "custom profile accent",
                )}
                onChange={onChange}
              />
            ) : null}
            <ColorControls
              accentError={findError("profile customization accent")}
              barePanels={barePanels}
              customization={activeCustomization}
              errorFor={(field) => findError(`profile ${field} color`)}
              onChange={onChange}
              preset={selectedPreset}
            />
          </>
        ) : null}
      </div>
    ),
    style: (
      <div className="@container">
        <div className={pairedPanelClass}>
          <ChoiceGroup
            barePanels={barePanels}
            error={styleError("font pairing")}
            label="Fonts"
            name={`${baseId}-font`}
            onChange={(fontPairing) => update({ fontPairing })}
            options={fontOptions}
            value={appearance.fontPairing}
          />
          <ChoiceGroup
            barePanels={barePanels}
            error={styleError("link style")}
            label="Links"
            name={`${baseId}-link-style`}
            onChange={(linkStyle) => update({ linkStyle })}
            options={linkStyleOptions}
            value={appearance.linkStyle}
          />
          <ChoiceGroup
            barePanels={barePanels}
            error={styleError("corner style")}
            label="Corners"
            name={`${baseId}-corners`}
            onChange={(cornerStyle) => update({ cornerStyle })}
            options={cornerOptions}
            value={appearance.cornerStyle}
          />
          <ChoiceGroup
            barePanels={barePanels}
            error={styleError("photo shape")}
            label="Photo shape"
            name={`${baseId}-avatar`}
            onChange={(avatarShape) => update({ avatarShape })}
            options={avatarOptions}
            value={appearance.avatarShape}
          />
          <ChoiceGroup
            barePanels={barePanels}
            error={styleError("type scale")}
            label="Name size"
            name={`${baseId}-scale`}
            onChange={(typeScale) => update({ typeScale })}
            options={[
              { value: "compact", label: "Compact" },
              { value: "comfortable", label: "Comfortable" },
              { value: "editorial", label: "Editorial" },
            ]}
            value={activeCustomization.typeScale}
          />
          <ChoiceGroup
            barePanels={barePanels}
            error={styleError("link treatment")}
            label="Save contact button"
            name={`${baseId}-treatment`}
            onChange={(linkTreatment) => update({ linkTreatment })}
            options={[
              { value: "filled", label: "Filled" },
              { value: "outlined", label: "Text only" },
            ]}
            value={activeCustomization.linkTreatment}
          />
          <ChoiceGroup
            barePanels={barePanels}
            error={styleError("contact display")}
            hint="Icons keep the top of your profile short."
            label="Contact info"
            name={`${baseId}-contact-display`}
            onChange={(contactDisplay) => update({ contactDisplay })}
            options={[
              { value: "labels", label: "Icon + label" },
              { value: "icons-circle", label: "Icons · circles" },
              { value: "icons-soft-square", label: "Icons · soft squares" },
            ]}
            value={activeCustomization.contactDisplay ?? "labels"}
          />
        </div>
      </div>
    ),
    layout: hasCardOwnerFeatures ? (
      <div className={panelStackClass}>
        <ChoiceGroup
          barePanels={barePanels}
          error={styleError("header alignment")}
          label="Photo and name"
          name={`${baseId}-align`}
          onChange={(headerAlign) => update({ headerAlign })}
          options={[
            { value: "center", label: "Centered" },
            { value: "left", label: "Left" },
          ]}
          value={appearance.headerAlign}
        />
        <ChoiceGroup
          barePanels={barePanels}
          error={styleError("banner style")}
          hint={
            media?.background
              ? "Your background image is showing instead. Remove it to see the banner."
              : "A background image replaces the banner."
          }
          label="Banner"
          name={`${baseId}-banner`}
          onChange={(bannerStyle) => update({ bannerStyle })}
          options={bannerOptions}
          value={appearance.bannerStyle}
        />
        {mediaPanel}
        <div className={groupClass(barePanels)}>
          <ProfileLayoutOrderEditor
            barePanels={barePanels}
            error={styleError("content order") ?? styleError("layout order")}
            onChange={(layoutOrder) =>
              update({
                layoutOrder,
                contentOrder:
                  layoutOrder.indexOf("section") < layoutOrder.indexOf("links")
                    ? "section-first"
                    : "links-first",
              })
            }
            value={
              activeCustomization.layoutOrder ??
              defaultProfileLayoutOrder(activeCustomization.contentOrder)
            }
          />
        </div>
      </div>
    ) : (
      <div className={panelStackClass}>{mediaPanel}</div>
    ),
  };

  return (
    <div className="grid min-w-0 gap-6">
      <nav
        aria-label="Customization categories"
        aria-orientation="horizontal"
        className={`${segmentedClass(barePanels ? "white" : "soft")} min-w-0 max-w-full justify-self-start`}
        role="tablist"
      >
        {availableTabs.map((tab) => {
          const selected = activeTab === tab;
          const statusId = `${baseId}-tab-${tab}-status`;
          const hasErrors = tabHasErrors(tab);
          return (
            <button
              aria-controls={`${baseId}-panel-${tab}`}
              aria-describedby={hasErrors ? statusId : undefined}
              aria-label={tabLabels[tab]}
              aria-selected={selected}
              className={`${segmentedItemClass(selected)} shrink-0 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-tapit-focus`}
              id={`${baseId}-tab-${tab}`}
              key={tab}
              onClick={() => handleTabClick(tab)}
              onKeyDown={(event) => handleTabKeyDown(event, tab)}
              ref={(element) => {
                tabRefs.current[tab] = element;
              }}
              role="tab"
              tabIndex={selected ? 0 : -1}
              type="button"
            >
              <span>{tabLabels[tab]}</span>
              {hasErrors ? <TabErrorIndicator errorId={statusId} /> : null}
            </button>
          );
        })}
      </nav>

      {availableTabs.map((tab) => (
        <section
          aria-labelledby={`${baseId}-tab-${tab}`}
          className={`min-w-0 rounded-card outline-none focus-visible:ring-2 focus-visible:ring-tapit-accent focus-visible:ring-offset-4 ${barePanels ? "focus-visible:ring-offset-tapit-paper" : ""}`}
          hidden={activeTab !== tab}
          id={`${baseId}-panel-${tab}`}
          key={tab}
          ref={(element) => {
            panelRefs.current[tab] = element;
          }}
          role="tabpanel"
          tabIndex={-1}
        >
          {panels[tab]}
        </section>
      ))}
    </div>
  );
}
