"use client";

/* eslint-disable @next/next/no-img-element -- Profile uploads already have explicit 192px/384px variants for native srcSet selection. */
import Link from "next/link";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";

import type { ProfileTheme, PublicProfileProjection } from "@/lib/domain";
import { buildVCard } from "@/lib/vcard";
import type { VCardPhoto } from "@/lib/vcard";
import { Icon } from "@/components/ui/Icon";
import {
  PROFILE_FONT_FAMILIES,
  profileAppearanceVariables,
  resolveProfileAppearance,
  type ResolvedProfileAppearance,
} from "@/lib/profile-appearance";
import {
  getAutomaticContactActions,
  normalizeProfileCustomization,
  type ProfileAvatarShape,
  type ProfileLayoutBlock,
  type ProfileLinkStyle,
  type ProfileTypeScale,
} from "@/lib/profile-customization";
import { ProfileContactStrip } from "./ProfileContactStrip";
import { ProfileMediaSurface } from "./ProfileMediaSurface";
import { ProfileSlideshow } from "./ProfileSlideshow";
import { ProfileSectionDisclosure } from "./ProfileSectionDisclosure";

const MAX_VCARD_PHOTO_BYTES = 5 * 1024 * 1024;
const MAX_VCARD_PHOTO_PIXELS = 16_000_000;

const nameSizeClasses: Record<ProfileTypeScale, string> = {
  compact: "text-lg",
  comfortable: "text-xl",
  editorial: "text-2xl",
};

const linkStyleClasses: Record<ProfileLinkStyle, string> = {
  card: "bg-tapit-surface text-tapit-ink shadow-card hover:bg-tapit-soft-surface",
  tint: "bg-tapit-accent-soft text-tapit-ink hover:bg-tapit-soft-surface",
  solid: "bg-tapit-accent text-tapit-accent-foreground hover:bg-tapit-accent-hover",
  outline: "tapit-profile-outline bg-transparent text-tapit-accent-text hover:bg-tapit-accent-soft",
  plain: "bg-transparent text-tapit-accent-text hover:bg-tapit-accent-soft",
};

const avatarRadius: Record<ProfileAvatarShape, string> = {
  circle: "9999px",
  rounded: "28px",
  square: "4px",
};

// White text on a light page keeps its own dark label.
const identityLabelClasses =
  "box-decoration-clone rounded-control bg-tapit-warm-studio-identity px-2 py-1 shadow-card";

const actionLinkClasses =
  "inline-flex min-h-11 items-center gap-2 rounded-control bg-tapit-surface px-3 text-sm font-semibold text-tapit-ink shadow-card transition-colors hover:bg-tapit-soft-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tapit-focus";

function ProfileBanner({ appearance }: { appearance: ResolvedProfileAppearance }) {
  const { bannerStyle, colors } = appearance;
  if (bannerStyle === "none") return <div aria-hidden="true" className="h-24" />;
  if (bannerStyle === "tiles") {
    return (
      <div aria-hidden="true" className="grid h-[180px] grid-cols-3 gap-1 p-1">
        {colors.banner.map((backgroundColor, index) => (
          <span
            key={index}
            // Pill corners would turn the tall tiles into ovals.
            style={{
              backgroundColor,
              borderRadius: "min(var(--tapit-radius-control), var(--tapit-radius-card))",
            }}
          />
        ))}
      </div>
    );
  }
  return (
    <div
      aria-hidden="true"
      className="h-[180px]"
      style={
        bannerStyle === "solid"
          ? { backgroundColor: colors.accent }
          : {
              backgroundImage: `linear-gradient(135deg, ${colors.accent}, ${colors.banner[2]} 60%, ${colors.accentSoft})`,
            }
      }
    />
  );
}

async function convertWebPToPng(image: Blob): Promise<Blob> {
  const objectUrl = URL.createObjectURL(image);
  try {
    const decodedImage = new Image();
    decodedImage.src = objectUrl;
    await decodedImage.decode();

    const width = decodedImage.naturalWidth;
    const height = decodedImage.naturalHeight;
    if (!width || !height || width * height > MAX_VCARD_PHOTO_PIXELS) {
      throw new Error("The profile photo dimensions are not supported in a contact file.");
    }

    const cropSize = Math.min(width, height);
    const canvas = document.createElement("canvas");
    canvas.width = 384;
    canvas.height = 384;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("This browser cannot convert the profile photo.");
    context.drawImage(
      decodedImage,
      (width - cropSize) / 2,
      (height - cropSize) / 2,
      cropSize,
      cropSize,
      0,
      0,
      canvas.width,
      canvas.height,
    );

    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (png) =>
          png
            ? resolve(png)
            : reject(new Error("The profile photo could not be converted to PNG.")),
        "image/png",
      );
    });
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

async function loadVCardPhoto(imageUrl?: string): Promise<VCardPhoto | undefined> {
  if (!imageUrl) return undefined;
  const response = await fetch(imageUrl, { credentials: "omit" });
  if (!response.ok) throw new Error("The profile photo could not be downloaded.");

  let image = await response.blob();
  if (image.size > MAX_VCARD_PHOTO_BYTES) {
    throw new Error("The profile photo is too large to include in a contact file.");
  }
  let type = image.type.split(";")[0]?.trim().toLowerCase();
  if (type === "image/webp") {
    image = await convertWebPToPng(image);
    type = "image/png";
  }
  if (image.size > MAX_VCARD_PHOTO_BYTES) {
    throw new Error("The profile photo is too large to include in a contact file.");
  }
  if (type !== "image/jpeg" && type !== "image/png") {
    throw new Error("The profile photo format is not supported in a contact file.");
  }

  const bytes = new Uint8Array(await image.arrayBuffer());
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  }
  return { type: type === "image/png" ? "PNG" : "JPEG", base64: window.btoa(binary) };
}

const linkIcons = {
  link: "linkSimple",
  mail: "email",
  phone: "phone",
  calendar: "calendar",
  linkedin: "linkedin",
  instagram: "instagram",
  globe: "globe",
  briefcase: "briefcase",
  images: "images",
  palette: "palette",
  code: "code",
  camera: "camera",
  github: "github",
} as const;

export function PublicProfile({
  profile,
  profileUrl,
  profileId,
  showOwnerShortcut = false,
  claimHref,
  footerLinkTarget,
  preview = false,
  theme: themeOverride,
  trackClicks = true,
  trackView = true,
  onLinkClick,
  onView,
}: {
  profile: PublicProfileProjection;
  profileUrl?: string;
  profileId?: string;
  showOwnerShortcut?: boolean;
  claimHref?: string;
  footerLinkTarget?: "_self" | "_blank";
  /** Embeds the live layout in a flex column instead of rendering it as the page. */
  preview?: boolean;
  theme?: ProfileTheme;
  trackClicks?: boolean;
  trackView?: boolean;
  onLinkClick?: (linkId: string, profileId?: string) => void;
  onView?: (profileId?: string) => void;
}) {
  const tracked = useRef(false);
  useEffect(() => {
    if (trackView && !tracked.current) {
      tracked.current = true;
      onView?.(profileId);
    }
  }, [onView, profileId, trackView]);
  const selectedTheme = themeOverride ?? profile.theme;
  const customization = normalizeProfileCustomization(profile.customization, selectedTheme);
  const appearance = resolveProfileAppearance(customization, selectedTheme);
  const media = profile.media;
  const background = media?.background;
  const leftAligned = appearance.headerAlign === "left";
  const fonts = PROFILE_FONT_FAMILIES[appearance.fontPairing];
  void profileUrl;
  const automaticContactActions = getAutomaticContactActions(profile);
  const hasVCardContactAction = automaticContactActions.some(
    (action) => action.kind === "email" || action.kind === "phone" || action.kind === "website",
  );
  const canSaveContact = Boolean(
    profile.name && (hasVCardContactAction || profile.imageUrl || profile.links.length),
  );
  const [savingContact, setSavingContact] = useState(false);
  const [contactError, setContactError] = useState("");
  const links = profile.links;
  const section = customization?.section;
  async function saveContact() {
    if (savingContact) return;
    setSavingContact(true);
    setContactError("");
    const email = automaticContactActions.find((action) => action.kind === "email");
    const phone = automaticContactActions.find((action) => action.kind === "phone");
    const website = automaticContactActions.find((action) => action.kind === "website");
    let photo: VCardPhoto | undefined;
    try {
      photo = await loadVCardPhoto(profile.imageUrl);
    } catch {
      setContactError(
        "The profile photo could not be included. Your contact will still be downloaded.",
      );
    }
    try {
      const vCard = buildVCard({
        name: profile.name,
        email: email?.href.replace(/^mailto:/, ""),
        phone: phone?.href.replace(/^tel:/, ""),
        website: website?.href,
        links: profile.links.map(({ label, destination }) => ({ label, destination })),
        photo,
      });
      const blob = new Blob([vCard], { type: "text/vcard;charset=utf-8" });
      const downloadUrl = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = downloadUrl;
      anchor.download = `${profile.slug}.vcf`;
      anchor.click();
      URL.revokeObjectURL(downloadUrl);
    } catch {
      setContactError("We couldn't prepare your contact file. Please try again.");
    } finally {
      setSavingContact(false);
    }
  }
  function renderLink(link: PublicProfileProjection["links"][number]) {
    const iconKey =
      link.icon !== undefined && Object.prototype.hasOwnProperty.call(linkIcons, link.icon)
        ? (link.icon as keyof typeof linkIcons)
        : "link";
    const icon = <Icon aria-hidden="true" name={linkIcons[iconKey]} size={20} />;
    return (
      <li key={link.id}>
        <a
          className={`flex min-h-11 items-center justify-between rounded-control px-4 py-2 text-sm font-semibold transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tapit-focus ${linkStyleClasses[appearance.linkStyle]}`}
          data-icon={iconKey}
          href={link.destination}
          onClick={() => {
            if (trackClicks) onLinkClick?.(link.id, profileId);
          }}
          rel="noreferrer"
          target="_blank"
        >
          <span
            className={`flex min-w-0 items-center ${appearance.linkIconTile ? "gap-3" : "gap-2"}`}
          >
            {appearance.linkIconTile ? (
              <span
                className={`grid size-9 shrink-0 place-items-center rounded-control text-tapit-accent-text ${appearance.linkStyle === "tint" ? "bg-tapit-surface" : "bg-tapit-accent-soft"}`}
              >
                {icon}
              </span>
            ) : (
              <span className="shrink-0">{icon}</span>
            )}
            <span className="min-w-0 wrap-anywhere text-left">{link.label}</span>
          </span>
          <Icon aria-hidden="true" className="shrink-0" name="arrowUpRight" size={19} />
        </a>
      </li>
    );
  }
  const saveContactAction = canSaveContact ? (
    <div className="grid gap-2">
      <button
        className={`inline-flex h-11 w-full items-center justify-center gap-2 rounded-control px-3 font-semibold transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tapit-focus focus-visible:ring-offset-2 focus-visible:ring-offset-tapit-paper ${linkStyleClasses[appearance.linkTreatment === "outlined" ? "plain" : "solid"]}`}
        onClick={saveContact}
        disabled={savingContact}
        type="button"
      >
        <Icon aria-hidden="true" name="download" size={19} />
        {savingContact ? "Preparing contact..." : "Save contact"}
      </button>
      {contactError ? (
        <p className="text-center text-sm text-tapit-danger" role="alert">
          {contactError}
        </p>
      ) : null}
    </div>
  ) : null;
  const NameHeading = preview ? "h2" : "h1";
  const avatarClasses = "size-[104px] ring-4 ring-tapit-paper";
  const avatarStyle = { borderRadius: avatarRadius[appearance.avatarShape] };
  const identity = (
    <div className="grid min-w-0 gap-4">
      <div
        className={`flex min-w-0 flex-col gap-4 ${leftAligned ? "items-start text-left" : "items-center text-center"}`}
      >
        {profile.imageUrl ? (
          <img
            alt={`${profile.name} profile`}
            className={`${avatarClasses} object-cover shadow-image tapit-image-outline`}
            height={96}
            src={profile.imageUrl}
            srcSet={profile.imageSrcSet}
            sizes={profile.imageSrcSet ? "104px" : undefined}
            style={avatarStyle}
            width={96}
          />
        ) : (
          <div
            aria-hidden="true"
            className={`${avatarClasses} grid place-items-center text-xl font-semibold shadow-card ${appearance.theme === "warm-studio" ? "bg-tapit-accent-soft text-tapit-accent-text" : "bg-tapit-accent text-tapit-accent-foreground"}`}
            style={avatarStyle}
          >
            {profile.name.slice(0, 1).toUpperCase()}
          </div>
        )}
        <div className="min-w-0 max-w-full">
          <NameHeading
            className={`${nameSizeClasses[appearance.typeScale]} max-w-full break-words font-semibold leading-tight tracking-tight`}
            style={{ color: appearance.nameColor, fontFamily: fonts.heading }}
          >
            <span className={appearance.nameLabelled ? identityLabelClasses : undefined}>
              {profile.name}
            </span>
          </NameHeading>
          {profile.bio ? (
            <p className="mt-2 max-w-sm whitespace-pre-line break-words text-base leading-7">
              <span
                className={appearance.bioLabelled ? identityLabelClasses : undefined}
                style={{ color: appearance.bioColor }}
              >
                {profile.bio}
              </span>
            </p>
          ) : null}
        </div>
      </div>
      <ProfileContactStrip
        className={`text-tapit-muted ${leftAligned ? "justify-start" : "justify-center"}`}
        display={appearance.contactDisplay}
        email={profile.email}
        phone={profile.phone}
        website={profile.website}
      />
    </div>
  );
  const orderedBlocks: Record<ProfileLayoutBlock, ReactNode> = {
    slideshow:
      media && media.slideshow.length > 0 ? (
        <ProfileSlideshow autoplay={media.autoplay ?? true} images={media.slideshow} />
      ) : null,
    links:
      links.length > 0 || saveContactAction ? (
        <div className="grid gap-2">
          {links.length > 0 ? (
            <ul aria-label="Profile links" className="tapit-profile-stagger grid gap-2">
              {links.map((link) => renderLink(link))}
            </ul>
          ) : null}
          {saveContactAction}
        </div>
      ) : null,
    section: section ? (
      <ProfileSectionDisclosure
        className="text-tapit-muted"
        headingFont={fonts.heading}
        section={section}
      />
    ) : null,
  };
  const showEditProfileLink = showOwnerShortcut && !preview;
  const ownerShortcut =
    !preview && (showEditProfileLink || claimHref !== undefined) ? (
      <nav aria-label="Profile actions" className="absolute right-4 top-4 z-20 flex gap-2">
        {claimHref ? (
          <Link aria-label="Claim this card" className={actionLinkClasses} href={claimHref}>
            Claim card
          </Link>
        ) : null}
        {showEditProfileLink ? (
          <Link aria-label="Edit profile" className={actionLinkClasses} href="/app/profile">
            <Icon aria-hidden="true" name="edit" size={16} />
            Edit
          </Link>
        ) : null}
      </nav>
    ) : null;
  const header = background ? (
    <ProfileMediaSurface background={background} heroHeight={media?.heroHeight ?? 320}>
      {identity}
    </ProfileMediaSurface>
  ) : (
    <div aria-label="Profile hero" role="region">
      <ProfileBanner appearance={appearance} />
      <div className="relative z-10 -mt-12 px-4 pb-4">{identity}</div>
    </div>
  );
  const Container = preview ? "div" : "main";
  const footerTarget = footerLinkTarget ?? (preview ? "_blank" : undefined);
  return (
    <Container
      className={`tapit-profile-entry bg-tapit-paper text-tapit-ink ${preview ? "flex w-full grow flex-col" : "min-h-[100dvh]"}`}
      style={
        {
          ...profileAppearanceVariables(appearance),
          fontFamily: fonts.body,
        } as CSSProperties
      }
    >
      <div
        className={`mx-auto flex w-full max-w-md flex-col justify-between ${preview ? "grow" : "min-h-[100dvh]"}`}
      >
        <section>
          <div className="relative min-w-0">
            {ownerShortcut}
            {header}
          </div>
          <div className="grid min-w-0 gap-4 px-4 pb-6">
            {appearance.layoutOrder.map((block) => {
              const content = orderedBlocks[block];
              return content ? <div key={block}>{content}</div> : null;
            })}
          </div>
        </section>
        <footer className="py-6 text-center text-xs text-tapit-muted">
          <Link
            aria-label="Made with Tapit"
            className="mx-auto inline-flex min-h-11 items-center gap-2 rounded-control px-2 font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tapit-focus"
            href="/"
            rel={footerTarget === "_blank" ? "noreferrer" : undefined}
            target={footerTarget}
          >
            <span className="grid size-5 place-items-center rounded-control bg-tapit-accent text-tapit-accent-foreground">
              <Icon aria-hidden="true" name="fingerprint" size={12} />
            </span>
            Made with Tapit
          </Link>
        </footer>
      </div>
    </Container>
  );
}
