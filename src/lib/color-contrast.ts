const READABLE_TEXT_CONTRAST = 4.5;

export function isHexColor(value: unknown): value is string {
  return typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value);
}

function channelsOf(hex: string): [number, number, number] {
  return [1, 3, 5].map((index) => parseInt(hex.slice(index, index + 2), 16)) as [
    number,
    number,
    number,
  ];
}

function relativeLuminance(hex: string): number {
  const [red, green, blue] = channelsOf(hex).map((channel) => {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

export function contrastRatio(first: string, second: string): number {
  const a = relativeLuminance(first);
  const b = relativeLuminance(second);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

export function meetsContrast(
  color: string,
  surface: string,
  minimum = READABLE_TEXT_CONTRAST,
): boolean {
  return contrastRatio(color, surface) >= minimum;
}

/** Mixes `amount` (0 to 1) of `overlay` into `base`. */
export function mixHex(base: string, overlay: string, amount: number): string {
  const overlayChannels = channelsOf(overlay);
  return `#${channelsOf(base)
    .map((channel, index) => Math.round(channel * (1 - amount) + overlayChannels[index]! * amount))
    .map((channel) => channel.toString(16).padStart(2, "0"))
    .join("")}`;
}

export function isDarkSurface(hex: string): boolean {
  return relativeLuminance(hex) <= 0.179;
}

/** Returns white or a near-black, whichever stays readable on `background`. */
export function readableTextOn(background: string): string {
  if (meetsContrast("#ffffff", background)) return "#ffffff";
  return meetsContrast("#17211f", background) ? "#17211f" : "#000000";
}

/** Returns `color`, moved only as far toward black or white as every surface needs. */
export function ensureContrast(
  color: string,
  surfaces: readonly string[],
  minimum = READABLE_TEXT_CONTRAST,
): string {
  const passes = (candidate: string) =>
    surfaces.every((surface) => meetsContrast(candidate, surface, minimum));
  const normalized = color.toLowerCase();
  if (passes(normalized)) return normalized;
  const luminance = surfaces.reduce((total, surface) => total + relativeLuminance(surface), 0);
  const target = luminance / surfaces.length > 0.179 ? "#000000" : "#ffffff";
  for (let step = 1; step < 25; step += 1) {
    const candidate = mixHex(normalized, target, step / 25);
    if (passes(candidate)) return candidate;
  }
  return target;
}
