import { useId, type ReactNode } from "react";

import type { PublicProfileMediaPresentation } from "@/lib/profile-media";

/** How far the profile photo and name overlap the bottom of the banner. */
const BANNER_OVERLAP_PX = 52;

export function ProfileMediaSurface({
  background,
  children,
  heroHeight,
}: {
  background: NonNullable<PublicProfileMediaPresentation["background"]>;
  children?: ReactNode;
  heroHeight: number;
}) {
  const height = Math.min(520, Math.max(220, heroHeight));
  const descriptionId = useId();

  return (
    <section
      aria-describedby={descriptionId}
      aria-label="Profile hero"
      className="relative isolate"
      data-hero-height={height}
      role="region"
    >
      <div
        aria-hidden="true"
        className="absolute inset-x-0 top-0 bg-cover"
        style={{
          backgroundImage: `url(${JSON.stringify(background.src)})`,
          backgroundPosition: `${background.positionX}% ${background.positionY}%`,
          height,
        }}
      />
      <div
        aria-hidden="true"
        className="absolute inset-x-0 top-0"
        style={{
          height,
          backgroundImage:
            "linear-gradient(to bottom, rgb(44 36 32 / 0%) 0%, rgb(44 36 32 / 8%) 48%, transparent 100%)",
        }}
      />
      <div className="relative z-10 px-4 pb-4" style={{ paddingTop: height - BANNER_OVERLAP_PX }}>
        {children}
      </div>
      <p className="sr-only" id={descriptionId}>
        {background.alt}
      </p>
    </section>
  );
}
