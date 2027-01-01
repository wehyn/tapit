/** Shared, persistence-agnostic domain rules for profiles, links, cards, and access. */

import type { Id } from "../../../convex/_generated/dataModel";
import { isReservedProfileSlug } from "./reserved-profile-slug";
import {
  canTransitionCardStatus,
  transitionCardStatus,
  transitionDeletionStatus,
  transitionProfileStatus,
  type CardStatus,
  type DeletionStatus,
  type ProfileStatus,
} from "./state-machines";

export type { CardStatus, DeletionStatus, ProfileStatus };
import {
  defaultProfileLayoutOrder,
  defaultProfileCustomizationForTheme,
  isReadyMadeProfileTheme,
  normalizeProfileCustomization,
  PROFILE_STYLE_FIELDS,
  type ProfileAppearanceTheme,
  type ProfileCustomization,
  type ProfileCustomizationValidationOptions,
  validateProfileCustomization,
} from "../profile-customization";
import {
  normalizeProfileMedia,
  type ProfileMediaNormalizationOptions,
  stripProfileMediaUrls,
  validateProfileMedia,
  type PublicProfileMediaImage,
  type PublicProfileMediaPresentation,
  type ProfileMediaPresentation,
} from "../profile-media";

export type Role = "customer" | "admin";
export type AnalyticsSource = "nfc" | "qr" | "direct" | "unknown";
export type ProfileTheme = ProfileAppearanceTheme;
export type PublicationIssueKind = "profile" | "links" | "customization" | "media";
export type PublicationIssue = { kind: PublicationIssueKind; message: string };

export interface Actor {
  id: string;
  role: Role;
}

export type LinkIcon =
  | "link"
  | "mail"
  | "phone"
  | "calendar"
  | "linkedin"
  | "instagram"
  | "globe"
  | "briefcase"
  | "images"
  | "palette"
  | "code"
  | "camera"
  | "github";

export interface ProfileLink {
  id: string;
  label: string;
  destination: string;
  enabled: boolean;
  icon?: LinkIcon;
}

export interface ProfileRedirect {
  enabled: boolean;
  destination: string;
}

export interface ProfileContent {
  name: string;
  slug: string;
  bio?: string;
  imageUrl?: string;
  imageStorageId?: Id<"_storage">;
  email?: string;
  phone?: string;
  website?: string;
  theme?: ProfileTheme;
  customization?: ProfileCustomization;
  media?: ProfileMediaPresentation;
  redirect?: ProfileRedirect;
  links: ProfileLink[];
}

export interface PublishedProfileSnapshot extends ProfileContent {
  publishedAt: string;
}

export interface ProfileRecord {
  id: string;
  ownerId: string;
  status: ProfileStatus;
  draft: ProfileContent;
  published: PublishedProfileSnapshot | null;
}

export interface PublicProfileProjection {
  id: string;
  slug: string;
  name: string;
  bio?: string;
  imageUrl?: string;
  imageSrcSet?: string;
  email?: string;
  phone?: string;
  website?: string;
  theme: ProfileTheme;
  customization?: ProfileCustomization;
  media?: PublicProfileMediaPresentation;
  links: ProfileLink[];
}

export type PublicProfileProjectionOptions = {
  allowIncompleteMedia?: boolean;
};

export interface CardRecord {
  id: string;
  cardUrl: string;
  status: CardStatus;
  profileId?: string;
  replacedByCardId?: string;
  archivedAt?: number;
  lostCardResolution?: "return" | "inactive";
  ownerDisabledAt?: number;
}

export interface DeletionAuditPayload {
  action: "account.deletion";
  actorId: string;
  accountId: string;
  profileId: string;
  occurredAt: string;
  before: {
    profileStatus: ProfileStatus;
    cardIds: string[];
  };
  after: {
    profileStatus: "unpublished";
    cardStatus: "inactive";
    cardIds: string[];
  };
}

export interface DeletionTransition {
  profile: ProfileRecord;
  cards: CardRecord[];
}

export interface ProfileSlugValidationOptions {
  existingSlugs?: readonly string[];
  immutableSlug?: string;
  activeTheme?: ProfileTheme;
}

export const MAX_PROFILE_SLUG_LENGTH = 64;
export const MAX_LIMITED_PROFILE_LINKS = 3;

/** Content rules applied when a customer has not claimed a card for this profile. */
export function validateLimitedProfileContent(content: {
  links: readonly unknown[];
  theme?: ProfileTheme;
  customization?: ProfileCustomization;
}): string[] {
  const errors: string[] = [];
  if (content.links.length > MAX_LIMITED_PROFILE_LINKS)
    errors.push(`A profile cannot contain more than ${MAX_LIMITED_PROFILE_LINKS} links.`);
  const theme = content.theme ?? "paper";
  if (!isReadyMadeProfileTheme(theme)) errors.push("Choose a ready-made profile theme.");
  const customization = content.customization;
  if (customization !== undefined) {
    const defaults = defaultProfileCustomizationForTheme(theme);
    if (
      customization.preset !== theme ||
      customization.accent !== defaults.accent ||
      customization.typeScale !== defaults.typeScale ||
      customization.linkTreatment !== defaults.linkTreatment ||
      customization.contentOrder !== defaults.contentOrder ||
      (customization.layoutOrder !== undefined &&
        JSON.stringify(customization.layoutOrder) !==
          JSON.stringify(defaultProfileLayoutOrder(defaults.contentOrder))) ||
      (customization.contactDisplay !== undefined &&
        customization.contactDisplay !== defaults.contactDisplay &&
        // Profiles saved before icons became the default still carry labels.
        customization.contactDisplay !== "labels") ||
      customization.accentColor !== undefined ||
      PROFILE_STYLE_FIELDS.some((field) => customization[field] !== undefined) ||
      customization.customColors !== undefined ||
      customization.identityColors !== undefined
    )
      errors.push("Use a ready-made profile theme without fine tuning.");
  }
  return errors;
}

export type AccountStatus = "invited" | "active" | "deleted";

const LINK_SCHEMES = new Set(["https:", "mailto:", "tel:"]);
const INVALID_REDIRECT_DESTINATION =
  "Redirect destination must be a valid HTTPS URL without credentials.";
const INVALID_WEBSITE = "A profile website must be a valid HTTPS URL without credentials.";

function nonblank(value: string): boolean {
  return value.trim().length > 0;
}

const PROFILE_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function normalizeProfileSlug(value: string): string {
  return value.trim().toLowerCase();
}

/** Returns a contract-compatible error for an invalid, duplicate, or changed slug. */
export function validateProfileSlug(
  slug: string,
  options: ProfileSlugValidationOptions = {},
): string | null {
  if (
    slug.length === 0 ||
    slug.length > MAX_PROFILE_SLUG_LENGTH ||
    !PROFILE_SLUG_PATTERN.test(slug)
  )
    return "The profile slug is invalid.";
  if (isReservedProfileSlug(slug)) return "That profile slug is reserved.";
  if (options.immutableSlug !== undefined && slug !== options.immutableSlug) {
    return "The assigned profile slug cannot change except through an administrator.";
  }
  if (options.existingSlugs?.some((existingSlug) => existingSlug === slug)) {
    return "That profile slug is already in use.";
  }
  return null;
}

export function isActiveAccount(
  accountStatus: AccountStatus | undefined,
  deletionStatus: DeletionStatus | undefined,
): boolean {
  return accountStatus === "active" && deletionStatus === "active";
}

/** Returns true only for non-empty HTTPS, mailto, or tel destinations. */
export function isAllowedLinkDestination(destination: string): boolean {
  if (!nonblank(destination)) return false;

  let parsed: URL;
  try {
    parsed = new URL(destination);
  } catch {
    return false;
  }

  if (!LINK_SCHEMES.has(parsed.protocol.toLowerCase())) return false;
  if (parsed.protocol.toLowerCase() === "https:") return nonblank(parsed.hostname);
  if (parsed.protocol.toLowerCase() === "mailto:") {
    return nonblank(parsed.pathname) && !/[\s<>]/.test(parsed.pathname);
  }
  return nonblank(parsed.pathname) && /^[0-9+().\- x#*]+$/.test(parsed.pathname);
}

export function validateLinkDestination(destination: string): string | null {
  return isAllowedLinkDestination(destination)
    ? null
    : "Link destination must be a valid HTTPS, mailto, or tel address.";
}

export function validateRedirectDestination(destination: string): string | null {
  if (!nonblank(destination)) return INVALID_REDIRECT_DESTINATION;

  try {
    const parsed = new URL(destination);
    if (
      parsed.protocol.toLowerCase() !== "https:" ||
      !nonblank(parsed.hostname) ||
      parsed.username.length > 0 ||
      parsed.password.length > 0
    ) {
      return INVALID_REDIRECT_DESTINATION;
    }
  } catch {
    return INVALID_REDIRECT_DESTINATION;
  }

  return null;
}

export function validateProfileRedirect(redirect: ProfileRedirect | undefined): string | null {
  if (redirect === undefined || !redirect.enabled) return null;
  return validateRedirectDestination(redirect.destination);
}

function validateWebsite(website: string | undefined): string | null {
  if (website === undefined || !nonblank(website)) return null;
  try {
    const parsed = new URL(website);
    return parsed.protocol.toLowerCase() === "https:" &&
      nonblank(parsed.hostname) &&
      parsed.username.length === 0 &&
      parsed.password.length === 0
      ? null
      : INVALID_WEBSITE;
  } catch {
    return INVALID_WEBSITE;
  }
}

export function validatePublicationAccess(
  profileStatus: ProfileStatus,
  accountStatus: AccountStatus | undefined,
  deletionStatus: DeletionStatus | undefined,
): string[] {
  return [
    ...(accountStatus !== "active" || deletionStatus !== "active"
      ? [
          "Your customer account is inactive or pending deletion. Contact support before publishing.",
        ]
      : []),
    ...(profileStatus === "suspended"
      ? ["This profile is suspended. Contact an administrator before publishing."]
      : []),
  ];
}

export function validEnabledLinks(links: readonly ProfileLink[]): ProfileLink[] {
  return links.filter(
    (link) => link.enabled && nonblank(link.label) && isAllowedLinkDestination(link.destination),
  );
}

function invalidEnabledLinks(links: readonly ProfileLink[]): boolean {
  return links.some(
    (link) =>
      link.enabled && (!nonblank(link.label) || !isAllowedLinkDestination(link.destination)),
  );
}

function duplicateEnabledLinkDestinations(links: readonly ProfileLink[]): boolean {
  const destinations = new Set<string>();
  for (const link of links) {
    if (!link.enabled) continue;
    const destination = link.destination.trim().toLowerCase();
    if (destination.length === 0) continue;
    if (destinations.has(destination)) return true;
    destinations.add(destination);
  }
  return false;
}

export function validatePublicationIssues(
  draft: ProfileContent,
  previous: PublishedProfileSnapshot | null,
  options: ProfileSlugValidationOptions = {},
): PublicationIssue[] {
  const issues: PublicationIssue[] = [];
  const add = (kind: PublicationIssueKind, messages: readonly string[]) => {
    issues.push(...messages.map((message) => ({ kind, message })));
  };
  if (!nonblank(draft.name)) add("profile", ["A nonblank profile name is required."]);
  if (!nonblank(draft.slug)) {
    add("profile", ["A profile slug is required."]);
  } else {
    const slugError = validateProfileSlug(draft.slug, {
      ...options,
      immutableSlug: options.immutableSlug ?? previous?.slug,
    });
    if (slugError !== null) add("profile", [slugError]);
  }
  const linkErrors = [
    ...(validEnabledLinks(draft.links).length === 0
      ? ["At least one valid enabled link is required."]
      : []),
    ...(invalidEnabledLinks(draft.links)
      ? ["Every enabled link needs a label and safe destination."]
      : []),
    ...(duplicateEnabledLinkDestinations(draft.links)
      ? ["Duplicate enabled link destinations are not allowed."]
      : []),
  ];
  add("links", linkErrors);
  const redirectError = validateProfileRedirect(draft.redirect);
  if (redirectError !== null) add("profile", [redirectError]);
  const websiteError = validateWebsite(draft.website);
  if (websiteError !== null) add("profile", [websiteError]);
  const customizationErrors = validateProfileCustomization(draft.customization, {
    activeTheme: draft.theme ?? options.activeTheme,
  } satisfies ProfileCustomizationValidationOptions);
  for (const message of customizationErrors) add("customization", [message]);
  add("media", validateProfileMedia(draft.media));
  return issues;
}

export function validatePublication(
  draft: ProfileContent,
  previous: PublishedProfileSnapshot | null,
  options: ProfileSlugValidationOptions = {},
): string[] {
  return validatePublicationIssues(draft, previous, options).map((issue) => issue.message);
}

/** Promotes a valid draft while retaining the previous snapshot until success. */
export function publishProfile(
  profile: ProfileRecord,
  publishedAt: string,
  options: ProfileSlugValidationOptions = {},
): ProfileRecord {
  const errors = validatePublication(profile.draft, profile.published, options);
  if (errors.length > 0) throw new Error(errors.join(" "));

  const snapshot: PublishedProfileSnapshot = {
    ...profile.draft,
    links: profile.draft.links.map((link) => ({ ...link })),
    ...(profile.draft.redirect === undefined ? {} : { redirect: { ...profile.draft.redirect } }),
    ...(profile.draft.customization === undefined
      ? {}
      : { customization: structuredClone(profile.draft.customization) }),
    ...(profile.draft.media === undefined
      ? {}
      : (() => {
          const media = stripProfileMediaUrls(structuredClone(profile.draft.media));
          return media === undefined ? {} : { media };
        })()),
    publishedAt,
  };
  return {
    ...profile,
    status: transitionProfileStatus(profile.status, "published", "owner"),
    published: snapshot,
  };
}

function stableSerialize(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableSerialize).join(",")}]`;
  if (value !== null && typeof value === "object") {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record)
      .filter((key) => record[key] !== undefined)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableSerialize(record[key])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value) ?? "undefined";
}

function canonicalizeRedirect(content: ProfileContent): ProfileContent {
  const media = stripProfileMediaUrls(content.media);
  return {
    ...content,
    redirect: content.redirect ?? { enabled: false, destination: "" },
    ...(media === undefined ? {} : { media }),
  };
}

function projectPublicProfileMedia(
  value: unknown,
  options: PublicProfileProjectionOptions = {},
): PublicProfileMediaPresentation | undefined {
  const normalizationOptions: ProfileMediaNormalizationOptions = {
    allowIncompleteBackground: options.allowIncompleteMedia === true,
  };
  const normalized = normalizeProfileMedia(value, normalizationOptions);
  if (normalized === undefined) return undefined;

  const projectImage = (
    image: ProfileMediaPresentation["slideshow"][number],
  ): PublicProfileMediaImage | undefined => {
    const src = image.previewUrl ?? image.url;
    return typeof src === "string" && src.trim().length > 0
      ? { src: src.trim(), alt: image.altText }
      : undefined;
  };
  const slideshow = normalized.slideshow.flatMap((image) => {
    const projected = projectImage(image);
    return projected === undefined ? [] : [projected];
  });
  const background =
    normalized.background === undefined
      ? undefined
      : (() => {
          const projected = projectImage(normalized.background);
          return projected === undefined
            ? undefined
            : {
                ...projected,
                positionX: normalized.background.positionX,
                positionY: normalized.background.positionY,
              };
        })();

  if (background === undefined && slideshow.length === 0) return undefined;
  return {
    ...(background === undefined ? {} : { background }),
    heroHeight: normalized.heroHeight,
    slideshow,
    autoplay: normalized.autoplay,
  };
}

export function hasUnpublishedChanges(
  draft: ProfileContent,
  published: PublishedProfileSnapshot | null | undefined,
): boolean {
  if (published === null || published === undefined) return true;
  const publishedContent = Object.fromEntries(
    Object.entries(published).filter(([key]) => key !== "publishedAt"),
  );
  return (
    stableSerialize(canonicalizeRedirect(draft)) !==
    stableSerialize(canonicalizeRedirect(publishedContent as ProfileContent))
  );
}

/** Projects only the last published snapshot; draft fields can never leak here. */
export function projectPublicProfile(
  profile: ProfileRecord,
  options: PublicProfileProjectionOptions = {},
): PublicProfileProjection | null {
  if (profile.status !== "published" || profile.published === null) return null;
  const snapshot = profile.published;
  const media = projectPublicProfileMedia(snapshot.media, options);
  const customization = normalizeProfileCustomization(
    snapshot.customization,
    snapshot.theme ?? "paper",
  );
  return {
    id: profile.id,
    slug: snapshot.slug,
    name: snapshot.name,
    ...(snapshot.bio === undefined ? {} : { bio: snapshot.bio }),
    ...(snapshot.imageUrl === undefined ? {} : { imageUrl: snapshot.imageUrl }),
    ...(snapshot.email === undefined ? {} : { email: snapshot.email }),
    ...(snapshot.phone === undefined ? {} : { phone: snapshot.phone }),
    ...(snapshot.website === undefined ? {} : { website: snapshot.website }),
    theme: snapshot.theme ?? "paper",
    ...(customization === undefined ? {} : { customization }),
    ...(media === undefined ? {} : { media }),
    links: snapshot.links.filter((link) => link.enabled).map((link) => ({ ...link })),
  };
}

export function isAdministrator(actor: Actor): boolean {
  return actor.role === "admin";
}

export function ownsProfile(actor: Actor, profile: ProfileRecord): boolean {
  return actor.role === "customer" && actor.id === profile.ownerId;
}

export const isProfileOwner = ownsProfile;

export function canEditProfile(actor: Actor, profile: ProfileRecord): boolean {
  return isAdministrator(actor) || ownsProfile(actor, profile);
}

export function canPublishProfile(actor: Actor, profile: ProfileRecord): boolean {
  return canEditProfile(actor, profile);
}

export function canManageCard(actor: Actor): boolean {
  return isAdministrator(actor);
}

export function canTransitionCard(from: CardStatus, to: CardStatus): boolean {
  return canTransitionCardStatus(from, to);
}

export function transitionCard(
  card: CardRecord,
  to: CardStatus,
  profileId?: string,
  replacedByCardId?: string,
): CardRecord {
  if (!canTransitionCard(card.status, to)) {
    throw new Error(`Invalid card transition: ${card.status} -> ${to}.`);
  }
  if (to === "active" && (!profileId || !nonblank(profileId))) {
    throw new Error("An active card must be assigned to a profile.");
  }
  if (to === "replaced" && (!replacedByCardId || !nonblank(replacedByCardId))) {
    throw new Error("A replaced card must identify its replacement.");
  }
  return {
    ...card,
    status: to,
    ...(to === "active" ? { profileId } : {}),
    ...(to === "replaced" ? { replacedByCardId } : {}),
  };
}

export function requestDeletion(status: DeletionStatus): DeletionStatus {
  try {
    return transitionDeletionStatus(status, "request");
  } catch {
    throw new Error("Only an active account can request deletion.");
  }
}

export function approveDeletion(status: DeletionStatus): DeletionStatus {
  try {
    return transitionDeletionStatus(status, "approve");
  } catch {
    throw new Error("Deletion must be requested before approval.");
  }
}

/** Immediately hides a profile and retires every card assigned to it. */
export function applyDeletion(
  profile: ProfileRecord,
  cards: readonly CardRecord[],
): DeletionTransition {
  return {
    profile: {
      ...profile,
      status: transitionProfileStatus(profile.status, "unpublished", "system"),
    },
    cards: cards.map((card) =>
      card.profileId === profile.id &&
      (card.status === "active" || card.status === "claimable" || card.status === "registered")
        ? {
            ...card,
            status: transitionCardStatus(card.status, { type: "retire_for_deletion" }),
          }
        : { ...card },
    ),
  };
}

export function createDeletionAuditPayload(
  actor: Actor,
  accountId: string,
  profile: ProfileRecord,
  cards: readonly CardRecord[],
  occurredAt: string,
): DeletionAuditPayload {
  if (!isAdministrator(actor)) throw new Error("Only an administrator can approve deletion.");
  return {
    action: "account.deletion",
    actorId: actor.id,
    accountId,
    profileId: profile.id,
    occurredAt,
    before: { profileStatus: profile.status, cardIds: cards.map((card) => card.id) },
    after: {
      profileStatus: "unpublished",
      cardStatus: "inactive",
      cardIds: cards.map((card) => card.id),
    },
  };
}
