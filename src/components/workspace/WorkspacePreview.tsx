"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";

import type { ProfileTheme, PublicProfileProjection } from "@/lib/domain";
import { resolveProfileAppearance } from "@/lib/profile-appearance";
import { normalizeProfileCustomization } from "@/lib/profile-customization";
import { PublicProfile } from "@/components/profile/PublicProfile";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { Segmented } from "@/components/ui/Segmented";

export type PreviewDevice = "phone" | "desktop";

/** Logical screen sizes. The preview lays the profile out at this size, then scales it to fit. */
const DEVICE_SIZES: Record<PreviewDevice, { width: number; height: number; minScale: number }> = {
  phone: { width: 360, height: 780, minScale: 0.58 },
  desktop: { width: 1120, height: 780, minScale: 0 },
};
const COMPACT_HEIGHT = 232;
const COMPACT_SCALE = 0.42;
const SIDE_BY_SIDE_WIDTH = 1024;
/** Sticky offset above the panel plus breathing room below it. */
const VIEWPORT_RESERVE = 128;

async function writeClipboard(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const field = document.createElement("textarea");
    field.value = text;
    field.setAttribute("readonly", "");
    field.style.position = "fixed";
    field.style.opacity = "0";
    document.body.append(field);
    field.select();
    try {
      return document.execCommand("copy");
    } catch {
      return false;
    } finally {
      field.remove();
    }
  }
}

export function WorkspacePreview({
  preview,
  profileUrl,
  showProfileUrl = false,
  compact = false,
  device = "phone",
  onDeviceChange,
  theme = preview.theme,
}: {
  preview: PublicProfileProjection;
  profileUrl: string;
  showProfileUrl?: boolean;
  /** A short preview that stays on screen above the controls on small screens. */
  compact?: boolean;
  device?: PreviewDevice;
  onDeviceChange?: (device: PreviewDevice) => void;
  theme?: ProfileTheme;
}) {
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");
  const copyResetRef = useRef<number>(undefined);
  const [fitScale, setFitScale] = useState(1);
  const panelRef = useRef<HTMLElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const activeDevice = compact ? "phone" : device;
  const size = DEVICE_SIZES[activeDevice];
  const scale = compact ? COMPACT_SCALE : fitScale;
  const height = compact ? COMPACT_HEIGHT / COMPACT_SCALE : size.height;

  useEffect(() => () => window.clearTimeout(copyResetRef.current), []);

  useLayoutEffect(() => {
    const panel = panelRef.current;
    const canvas = canvasRef.current;
    if (!panel || !canvas || compact) return;

    const measureFit = () => {
      const style = getComputedStyle(canvas);
      const paddingX = Number.parseFloat(style.paddingLeft) + Number.parseFloat(style.paddingRight);
      const paddingY = Number.parseFloat(style.paddingTop) + Number.parseFloat(style.paddingBottom);
      const availableWidth = canvas.clientWidth - paddingX;
      if (!(availableWidth > 0)) return;
      const chromeHeight = panel.offsetHeight - canvas.offsetHeight;
      const availableHeight =
        window.innerWidth < SIDE_BY_SIDE_WIDTH
          ? Number.POSITIVE_INFINITY
          : window.innerHeight - VIEWPORT_RESERVE - chromeHeight - paddingY;
      const widthScale = Math.min(1, availableWidth / size.width);
      const next = Math.min(
        widthScale,
        Math.max(size.minScale, availableHeight / size.height, 0.2),
      );
      setFitScale((current) => (Math.abs(current - next) < 0.005 ? current : next));
    };

    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measureFit);
    observer?.observe(canvas);
    window.addEventListener("resize", measureFit);
    measureFit();
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", measureFit);
    };
  }, [compact, size]);

  async function copyUrl() {
    const absoluteUrl = new URL(profileUrl, window.location.origin).href;
    const copied = await writeClipboard(absoluteUrl);
    setCopyState(copied ? "copied" : "failed");
    window.clearTimeout(copyResetRef.current);
    copyResetRef.current = window.setTimeout(() => setCopyState("idle"), 2000);
  }

  const profilePath = profileUrl.startsWith("/") ? profileUrl : `/${profileUrl}`;
  const pageColor = resolveProfileAppearance(
    normalizeProfileCustomization(preview.customization, theme),
    theme,
  ).colors.page;

  return (
    <section
      ref={panelRef}
      data-compact-preview={compact || undefined}
      className="tapit-preview-entry flex h-fit min-w-0 flex-col overflow-hidden rounded-card bg-tapit-surface shadow-card"
    >
      <div className={compact ? "hidden" : "grid shrink-0 gap-1 px-4 py-4 sm:px-6"}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="inline-flex items-center gap-2 text-sm font-semibold text-tapit-ink">
            <Icon name="eye" size={18} weight="bold" />
            Preview
          </h2>
          {onDeviceChange ? (
            <Segmented
              label="Preview size"
              onChange={onDeviceChange}
              options={[
                { label: "Phone", value: "phone" },
                { label: "Desktop", value: "desktop" },
              ]}
              tone="soft"
              value={device}
            />
          ) : null}
        </div>
        <p className="text-xs leading-5 text-tapit-muted">
          Only you can see this draft until you publish it.
        </p>
      </div>
      <div
        ref={canvasRef}
        className={`overflow-hidden ${compact ? "p-2" : "p-3"}`}
        style={{ backgroundColor: pageColor }}
      >
        <div
          className="relative mx-auto"
          data-testid="profile-preview-frame"
          style={{ height: height * scale, width: size.width * scale }}
        >
          <div
            aria-label={
              activeDevice === "phone"
                ? "Mobile web profile preview"
                : "Desktop web profile preview"
            }
            className="absolute left-0 top-0 flex origin-top-left flex-col overflow-hidden rounded-card bg-tapit-surface p-1 shadow-card"
            data-testid="profile-preview-viewport"
            role="group"
            style={{ height, transform: `scale(${scale})`, width: size.width }}
          >
            {compact ? null : (
              <div className="flex h-10 shrink-0 items-center justify-center px-4">
                <div className="flex h-6 w-full items-center justify-center gap-2 rounded-control bg-tapit-soft-surface px-2 text-xs text-tapit-muted">
                  <Icon className="shrink-0" name="globeSimple" size={12} />
                  <span className="truncate">{`tapit.app${profilePath}`}</span>
                </div>
              </div>
            )}
            <div
              aria-label="Profile preview"
              className="relative flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain rounded-card bg-tapit-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-tapit-focus"
              data-testid="profile-preview-device"
              role="region"
              tabIndex={0}
            >
              {/* The compact preview is too small to operate, so only scrolling stays active. */}
              <div className="flex shrink-0 grow flex-col" inert={compact}>
                <PublicProfile
                  preview
                  profile={preview}
                  profileUrl={profileUrl}
                  theme={theme}
                  trackClicks={false}
                  trackView={false}
                />
              </div>
            </div>
          </div>
        </div>
      </div>
      {showProfileUrl && !compact ? (
        <div className="flex shrink-0 flex-wrap items-center gap-4 bg-tapit-surface px-4 py-4 sm:px-6">
          <div className="flex min-w-0 basis-full items-center gap-3 sm:basis-auto sm:flex-1">
            <Icon name="link" className="shrink-0 text-tapit-accent" size={22} />
            <div className="min-w-0">
              <a
                className="flex min-h-11 scroll-mb-44 items-center truncate text-sm font-medium text-tapit-accent-strong hover:underline"
                href={profileUrl}
                rel="noopener noreferrer"
                target="_blank"
              >
                {profileUrl}
              </a>
            </div>
          </div>
          <Button
            aria-label="Copy URL"
            className="w-11 scroll-mb-44 px-0!"
            onClick={() => void copyUrl()}
            title={
              copyState === "failed" ? "Could not copy. Select the link and copy it." : "Copy URL"
            }
            type="button"
            variant="secondary"
          >
            <Icon
              name={copyState === "copied" ? "check" : copyState === "failed" ? "warning" : "copy"}
              size={17}
            />
          </Button>
          <span className="sr-only" role="status">
            {copyState === "copied" ? "Copied" : copyState === "failed" ? "Copy failed" : ""}
          </span>
        </div>
      ) : null}
    </section>
  );
}
