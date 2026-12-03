"use client";

import { useSyncExternalStore } from "react";

import { isValidSignupWebsite, normalizeSignupEmail, validateSignupEmail } from "../auth/signup";
import { cardTokenFromUrl, normalizeCardUrl } from "../card-url";
import { isValidReferralFixedPriceCentavos, manilaStartOfDayTimestamp } from "../card-ordering";
import { normalizeProfileSlug, validateProfileSlug, type AnalyticsSource } from "../domain";
import {
  invitationState,
  transitionCardStatus,
  transitionCustomerStatus,
  transitionInvitationState,
  transitionPreparedSetup,
} from "../domain/state-machines";
import { validateProfileContent } from "../../../convex/validators";
import {
  createDefaultDemoState,
  type AnalyticsBucket,
  type DemoCardOrder,
  type DemoCardOrderOffer,
  type DemoCardOrderPaymentMethod,
  type DemoCardOrderReferralCode,
  type DemoCard,
  type DemoCustomer,
  type DemoSetupInvitation,
  type DemoSetupState,
  type DemoProfile,
  type DemoState,
  type ProfileTheme,
} from "./fixtures";
import {
  deserializeDemoState,
  serializeDemoState,
  UnsupportedDemoStorageVersionError,
} from "./storage-codec";
import { hashSetupToken } from "../auth/setup-token";
import { DEFAULT_SUPPORT_URL } from "../support";

const STORAGE_KEY = "tapit:demo-state:v1";
const SESSION_KEY = "tapit:demo-session:v1";
export type DemoSession = {
  email: string;
  role: "customer" | "admin";
};

export type DemoAccessSnapshot = Readonly<{
  state: DemoState;
  session: DemoSession | null;
}>;

export type DemoAccessUnavailableReason =
  | "storage-unavailable"
  | "saved-demo-data-unreadable"
  | "saved-demo-data-unsupported"
  | "changed-during-refresh";

export type DemoAccessRefresh =
  | { kind: "ready"; snapshot: DemoAccessSnapshot }
  | { kind: "unavailable"; reason: DemoAccessUnavailableReason };

export type DemoSelfServiceAccountInput = {
  email: string;
  name: string;
  website: string;
  bio?: string;
  slug: string;
  passwordHash: string;
};

function validateRequiredDemoWebsite(website: string): void {
  if (isValidSignupWebsite(website)) return;
  throw new Error("A profile website must be a valid HTTPS URL without credentials.");
}

const serverSnapshot = createDefaultDemoState();
let state = serverSnapshot;
let session: DemoSession | null = null;
let loaded = false;
let sessionLoaded = false;
let persistedRaw: string | null = null;
let storageWriteBlock: StateWriteBlock | null = null;
let storageListenerAttached = false;
const listeners = new Set<() => void>();
let reservedSetupTokenId = 1;

type StateStorageRead =
  | { kind: "supported"; raw: string; state: DemoState; migratedCardUrls?: boolean }
  | { kind: "missing" }
  | { kind: "malformed"; raw: string }
  | { kind: "unsupported"; raw: string; error: UnsupportedDemoStorageVersionError }
  | { kind: "unavailable"; error: unknown };

type StateWriteBlock = Extract<
  StateStorageRead,
  { kind: "malformed" | "unsupported" | "unavailable" }
>;

type SessionStorageRead =
  | { kind: "supported"; raw: string | null; session: DemoSession | null }
  | { kind: "malformed"; raw: string }
  | { kind: "unavailable"; error: unknown };

type StorageValueRead =
  { kind: "read"; raw: string | null } | { kind: "unavailable"; error: unknown };

function notify() {
  for (const listener of listeners) listener();
}

function readStorageValue(key: string): StorageValueRead {
  if (typeof window === "undefined") return { kind: "unavailable", error: new Error() };
  try {
    return { kind: "read", raw: window.localStorage.getItem(key) };
  } catch (error) {
    return { kind: "unavailable", error };
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isNonNegativeSafeInteger(value: unknown): value is number {
  return Number.isSafeInteger(value) && typeof value === "number" && value >= 0;
}

function isDemoCustomer(value: unknown): value is DemoCustomer {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.email === "string" &&
    (value.role === "customer" || value.role === "admin") &&
    (value.status === "invited" || value.status === "active" || value.status === "deleted") &&
    (value.deletionStatus === "active" ||
      value.deletionStatus === "requested" ||
      value.deletionStatus === "deleted") &&
    (value.profileId === undefined || typeof value.profileId === "string") &&
    (value.setupToken === undefined || typeof value.setupToken === "string") &&
    (value.passwordHash === undefined || typeof value.passwordHash === "string") &&
    (value.cardOwnerAccessOverride === undefined ||
      typeof value.cardOwnerAccessOverride === "boolean") &&
    (value.isDemo === undefined || typeof value.isDemo === "boolean") &&
    (value.demoResetInProgress === undefined || typeof value.demoResetInProgress === "boolean") &&
    (value.demoOnboardingPending === undefined ||
      typeof value.demoOnboardingPending === "boolean") &&
    (value.claimedCardIds === undefined ||
      (Array.isArray(value.claimedCardIds) &&
        value.claimedCardIds.every((id) => typeof id === "string")))
  );
}

function isDemoSetupInvitation(value: unknown): value is DemoSetupInvitation {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.customerId === "string" &&
    typeof value.tokenHash === "string" &&
    isFiniteNumber(value.expiresAt) &&
    (value.invalidatedAt === undefined || isFiniteNumber(value.invalidatedAt)) &&
    (value.usedAt === undefined || isFiniteNumber(value.usedAt))
  );
}

function isDemoCard(value: unknown): value is DemoState["cards"][number] {
  if (
    !isRecord(value) ||
    typeof value.id !== "string" ||
    typeof value.cardUrl !== "string" ||
    !["registered", "claimable", "active", "inactive", "replaced", "lost"].includes(
      String(value.status),
    )
  )
    return false;
  return (
    (value.profileId === undefined || typeof value.profileId === "string") &&
    (value.replacedByCardId === undefined || typeof value.replacedByCardId === "string") &&
    (value.archivedAt === undefined || isFiniteNumber(value.archivedAt)) &&
    (value.lostCardResolution === undefined ||
      value.lostCardResolution === "return" ||
      value.lostCardResolution === "inactive") &&
    (value.ownerDisabledAt === undefined || isFiniteNumber(value.ownerDisabledAt)) &&
    (value.createdAt === undefined || isFiniteNumber(value.createdAt)) &&
    (value.claimedAt === undefined || isFiniteNumber(value.claimedAt)) &&
    (value.claimCode === undefined || typeof value.claimCode === "string") &&
    (value.claimCodeGeneration === undefined ||
      (typeof value.claimCodeGeneration === "number" &&
        Number.isSafeInteger(value.claimCodeGeneration) &&
        value.claimCodeGeneration >= 0)) &&
    (value.claimCodeExpiresAt === undefined || isFiniteNumber(value.claimCodeExpiresAt)) &&
    (value.claimCodeInvalidatedAt === undefined || isFiniteNumber(value.claimCodeInvalidatedAt)) &&
    (value.correctionRequestedAt === undefined || isFiniteNumber(value.correctionRequestedAt)) &&
    (value.claimChallenge === undefined || typeof value.claimChallenge === "string") &&
    (value.claimChallengeCode === undefined || typeof value.claimChallengeCode === "string") &&
    (value.claimChallengeExpiresAt === undefined ||
      isFiniteNumber(value.claimChallengeExpiresAt)) &&
    (value.claimChallengeEmail === undefined || typeof value.claimChallengeEmail === "string") &&
    typeof value.token === "string"
  );
}

function isAnalyticsBucket(value: unknown): value is AnalyticsBucket {
  return (
    isRecord(value) &&
    (value.profileId === undefined || typeof value.profileId === "string") &&
    isFiniteNumber(value.bucketStart) &&
    (value.source === undefined ||
      value.source === "nfc" ||
      value.source === "qr" ||
      value.source === "direct" ||
      value.source === "unknown") &&
    isFiniteNumber(value.views) &&
    isFiniteNumber(value.uniqueViews) &&
    isFiniteNumber(value.clicks) &&
    isRecord(value.linkClicks) &&
    Object.values(value.linkClicks).every(isFiniteNumber)
  );
}

function isHttpsCardDesignUrl(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 2_048) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.username === "" && url.password === "";
  } catch {
    return false;
  }
}

function isCardOrderPaymentMethod(value: unknown): value is DemoCardOrderPaymentMethod {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.provider === "string" &&
    typeof value.label === "string" &&
    typeof value.accountDetails === "string" &&
    typeof value.instructions === "string" &&
    typeof value.active === "boolean" &&
    (value.qrAssetKey === undefined || typeof value.qrAssetKey === "string") &&
    isFiniteNumber(value.createdAt) &&
    isFiniteNumber(value.updatedAt)
  );
}

function isCardOrderReferralCode(value: unknown): value is DemoCardOrderReferralCode {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.code === "string" &&
    (value.offerId === undefined || value.offerId === null || typeof value.offerId === "string") &&
    (value.referrerCode === undefined ||
      value.referrerCode === null ||
      typeof value.referrerCode === "string") &&
    (value.referrerLabel === undefined || typeof value.referrerLabel === "string") &&
    (value.fixedPriceCentavos === undefined ||
      isValidReferralFixedPriceCentavos(value.fixedPriceCentavos)) &&
    (value.usageCount === undefined || isNonNegativeSafeInteger(value.usageCount)) &&
    (value.usageLimit === undefined ||
      (Number.isSafeInteger(value.usageLimit) && (value.usageLimit as number) > 0)) &&
    typeof value.active === "boolean" &&
    isFiniteNumber(value.createdAt) &&
    isFiniteNumber(value.updatedAt)
  );
}

function isCardOrderOffer(value: unknown): value is DemoCardOrderOffer {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.code === "string" &&
    (value.scope === undefined || value.scope === "demo") &&
    (value.fixedPriceCentavos === undefined ||
      isValidReferralFixedPriceCentavos(value.fixedPriceCentavos)) &&
    (value.percentOff === undefined ||
      (typeof value.percentOff === "number" &&
        Number.isSafeInteger(value.percentOff) &&
        value.percentOff >= 1 &&
        value.percentOff <= 99)) &&
    !(value.fixedPriceCentavos !== undefined && value.percentOff !== undefined) &&
    (value.usageCount === undefined || isNonNegativeSafeInteger(value.usageCount)) &&
    (value.usageLimit === undefined ||
      (Number.isSafeInteger(value.usageLimit) && (value.usageLimit as number) > 0)) &&
    isFiniteNumber(value.createdAt) &&
    isFiniteNumber(value.updatedAt)
  );
}

function isCardOrder(value: unknown): value is DemoCardOrder {
  if (!isRecord(value) || !isRecord(value.paymentSnapshot) || !isRecord(value.designSource)) {
    return false;
  }

  const { designSource, backDesignSource, paymentSnapshot, referralSnapshot } = value;
  const isCardOrderDesignSource = (source: unknown): boolean => {
    if (!isRecord(source)) return false;
    return (
      (source.kind === "upload" &&
        !("url" in source) &&
        typeof source.assetKey === "string" &&
        typeof source.fileName === "string" &&
        (source.contentType === "image/jpeg" || source.contentType === "image/png") &&
        isNonNegativeSafeInteger(source.byteSize)) ||
      (source.kind === "url" &&
        !("assetKey" in source) &&
        !("fileName" in source) &&
        !("contentType" in source) &&
        !("byteSize" in source) &&
        isHttpsCardDesignUrl(source.url))
    );
  };
  const hasValidReferralSnapshot =
    referralSnapshot === undefined ||
    (isRecord(referralSnapshot) &&
      typeof referralSnapshot.code === "string" &&
      typeof referralSnapshot.referrerLabel === "string");
  const hasValidOfferSnapshot =
    value.offerSnapshot === undefined ||
    (isRecord(value.offerSnapshot) &&
      typeof value.offerSnapshot.code === "string" &&
      (value.offerSnapshot.fixedPriceCentavos === undefined ||
        isValidReferralFixedPriceCentavos(value.offerSnapshot.fixedPriceCentavos)) &&
      (value.offerSnapshot.percentOff === undefined ||
        (typeof value.offerSnapshot.percentOff === "number" &&
          Number.isSafeInteger(value.offerSnapshot.percentOff) &&
          value.offerSnapshot.percentOff >= 1 &&
          value.offerSnapshot.percentOff <= 99)));

  return (
    typeof value.id === "string" &&
    typeof value.customerId === "string" &&
    value.quantity === 1 &&
    isCardOrderDesignSource(designSource) &&
    (backDesignSource === undefined || isCardOrderDesignSource(backDesignSource)) &&
    typeof value.deliveryName === "string" &&
    typeof value.deliveryPhone === "string" &&
    typeof value.deliveryAddress === "string" &&
    isNonNegativeSafeInteger(value.cardPriceCentavos) &&
    isNonNegativeSafeInteger(value.discountCentavos) &&
    (value.shippingQuoteCentavos === undefined ||
      isNonNegativeSafeInteger(value.shippingQuoteCentavos)) &&
    typeof value.paymentMethodId === "string" &&
    typeof paymentSnapshot.provider === "string" &&
    typeof paymentSnapshot.label === "string" &&
    typeof paymentSnapshot.accountDetails === "string" &&
    typeof paymentSnapshot.instructions === "string" &&
    (paymentSnapshot.qrAssetKey === undefined || typeof paymentSnapshot.qrAssetKey === "string") &&
    (value.referralCodeId === undefined || typeof value.referralCodeId === "string") &&
    (value.offerId === undefined || typeof value.offerId === "string") &&
    hasValidReferralSnapshot &&
    hasValidOfferSnapshot &&
    (value.paymentStatus === "unpaid" ||
      value.paymentStatus === "received" ||
      value.paymentStatus === "refunded") &&
    (value.fulfillmentStatus === "awaiting_shipping_quote" ||
      value.fulfillmentStatus === "awaiting_payment" ||
      value.fulfillmentStatus === "processing" ||
      value.fulfillmentStatus === "delivered" ||
      value.fulfillmentStatus === "cancelled") &&
    (value.commissionStatus === "none" ||
      value.commissionStatus === "pending" ||
      value.commissionStatus === "eligible" ||
      value.commissionStatus === "paid" ||
      value.commissionStatus === "void") &&
    isNonNegativeSafeInteger(value.commissionCentavos) &&
    (value.payoutReference === undefined || typeof value.payoutReference === "string") &&
    isFiniteNumber(value.createdAt) &&
    isFiniteNumber(value.updatedAt)
  );
}

function normalizeCollection<T>(value: unknown, isItem: (item: unknown) => item is T): T[] {
  return Array.isArray(value) ? value.filter(isItem) : [];
}

function normalizeStoredState(raw: string): StateStorageRead {
  let decoded: unknown;
  try {
    decoded = deserializeDemoState(raw);
  } catch (error) {
    return error instanceof UnsupportedDemoStorageVersionError
      ? { kind: "unsupported", raw, error }
      : { kind: "malformed", raw };
  }

  if (
    !isRecord(decoded) ||
    !isRecord(decoded.profile) ||
    typeof decoded.profile.id !== "string" ||
    (decoded.profile.draft !== undefined && !isRecord(decoded.profile.draft)) ||
    !Array.isArray(decoded.cards) ||
    !Array.isArray(decoded.customers) ||
    (decoded.lostCardReturnInstructions !== undefined &&
      typeof decoded.lostCardReturnInstructions !== "string") ||
    !decoded.cards.every(isDemoCard) ||
    !decoded.customers.every(isDemoCustomer) ||
    (decoded.setupInvitations !== undefined &&
      (!Array.isArray(decoded.setupInvitations) ||
        !decoded.setupInvitations.every(isDemoSetupInvitation))) ||
    (decoded.nextSetupTokenId !== undefined &&
      !isNonNegativeSafeInteger(decoded.nextSetupTokenId)) ||
    (decoded.analytics !== undefined &&
      (!Array.isArray(decoded.analytics) || !decoded.analytics.every(isAnalyticsBucket))) ||
    (decoded.profiles !== undefined &&
      (!Array.isArray(decoded.profiles) ||
        decoded.profiles.some(
          (profile) =>
            !isRecord(profile) ||
            (profile.draft !== undefined && !isRecord(profile.draft)) ||
            (profile.published !== undefined &&
              profile.published !== null &&
              !isRecord(profile.published)),
        )))
  ) {
    return { kind: "malformed", raw };
  }

  const parsed = decoded as Partial<DemoState> & {
    profile: DemoProfile;
    cards: DemoState["cards"];
    customers: DemoState["customers"];
  };
  const persistedState = { ...parsed };
  Reflect.deleteProperty(persistedState, "cardOrderLaunchEndDate");
  if (persistedState.supportUrl === "mailto:support@example.test")
    persistedState.supportUrl = DEFAULT_SUPPORT_URL;
  const fallback = createDefaultDemoState();
  const profiles =
    Array.isArray(parsed.profiles) && parsed.profiles.length > 0
      ? parsed.profiles
      : [{ ...parsed.profile, theme: parsed.theme ?? fallback.theme }];
  const adminProfile = fallback.profiles.find((profile) => profile.ownerId === "admin-demo");
  if (adminProfile && !profiles.some((profile) => profile.ownerId === "admin-demo")) {
    profiles.push(adminProfile);
  }
  const customers = parsed.customers.map((customer) =>
    customer.id === "admin-demo" && !customer.profileId
      ? { ...customer, profileId: adminProfile?.id }
      : customer,
  );
  let migratedCardUrls = false;
  const cards = parsed.cards.map((card, index) => {
    let legacyPath: string | null = /^\/c\/[A-Za-z0-9_-]{1,160}(?:\?[^#]*)?$/.test(card.cardUrl)
      ? card.cardUrl
      : null;
    if (!legacyPath && typeof window !== "undefined") {
      try {
        const legacyUrl = new URL(card.cardUrl);
        if (
          legacyUrl.origin === window.location.origin &&
          !legacyUrl.username &&
          !legacyUrl.password &&
          !legacyUrl.hash
        )
          legacyPath = `${legacyUrl.pathname}${legacyUrl.search}`;
      } catch {
        // Preserve malformed legacy values for explicit repair.
      }
    }
    const normalizedUrl = legacyPath ? normalizeCardUrl(legacyPath) : null;
    const cardUrl =
      normalizedUrl && cardTokenFromUrl(normalizedUrl) === card.token
        ? normalizedUrl
        : card.cardUrl;
    migratedCardUrls ||= cardUrl !== card.cardUrl;
    return {
      ...card,
      cardUrl,
      // Older demo records were appended in creation order and had no timestamp.
      createdAt: card.createdAt ?? index,
    };
  });
  const themes =
    parsed.themes ??
    Object.fromEntries(profiles.map((profile) => [profile.id, profile.theme ?? fallback.theme]));
  const referralCodes = normalizeCollection(parsed.cardOrderReferralCodes, isCardOrderReferralCode);
  const offers = normalizeCollection(
    (parsed as Partial<DemoState>).cardOrderOffers,
    isCardOrderOffer,
  ).map((offer) => {
    if (
      offer.expiresOn === undefined ||
      (typeof offer.expiresOn === "string" && manilaStartOfDayTimestamp(offer.expiresOn) !== null)
    )
      return offer;
    const validOffer = { ...offer };
    delete validOffer.expiresOn;
    return validOffer;
  });
  const cardOrders = normalizeCollection(parsed.cardOrders, isCardOrder);
  const foundingAliases = referralCodes.filter(
    (code) => code.code === "FOUNDING" || code.code === "FOUNDING-AHRON",
  );
  const foundingOfferIds = new Set([
    "offer-founding",
    ...foundingAliases.flatMap((code) => (code.offerId ? [code.offerId] : [])),
    ...offers
      .filter((offer) => offer.code === "FOUNDING" || offer.code === "FOUNDING-AHRON")
      .map((offer) => offer.id),
  ]);
  const hasFoundingOrderHistory = cardOrders.some(
    (order) =>
      order.referralSnapshot?.code === "FOUNDING" ||
      order.referralSnapshot?.code === "FOUNDING-AHRON" ||
      order.offerSnapshot?.code === "FOUNDING" ||
      order.offerSnapshot?.code === "FOUNDING-AHRON",
  );
  const needsFoundingOffer =
    foundingAliases.length > 0 || foundingOfferIds.size > 1 || hasFoundingOrderHistory;
  const offerFor = (code: DemoCardOrderReferralCode): string | null | undefined => {
    if (code.offerId === null) return null;
    if ((code.code === "FOUNDING" || code.code === "FOUNDING-AHRON") && code.offerId === undefined)
      return "offer-founding";
    return code.offerId;
  };
  for (const code of referralCodes) {
    const offerId = offerFor(code);
    code.offerId = offerId;
    if (code.code === "FOUNDING-AHRON" && code.referrerCode === undefined) {
      code.referrerCode = "AHRON";
      code.referrerLabel ??= "Ahron";
    }
    if (code.code === "FOUNDING") {
      code.referrerCode = undefined;
      code.referrerLabel = undefined;
    }
    const offer = !offerId ? undefined : offers.find((item) => item.id === offerId);
    if (offer) offer.scope = "demo";
  }
  const foundingOffers = offers.filter((offer) => foundingOfferIds.has(offer.id));
  const canonicalFoundingOffer = foundingOffers.find((offer) => offer.id === "offer-founding");
  if (needsFoundingOffer && !canonicalFoundingOffer) {
    const source = foundingOffers.find((offer) => offer.code === "FOUNDING") ?? foundingOffers[0];
    offers.push({
      ...source,
      id: "offer-founding",
      code: "FOUNDING",
      scope: "demo",
      fixedPriceCentavos: source ? source.fixedPriceCentavos : 29_900,
      usageLimit: source ? source.usageLimit : 25,
      usageCount: source?.usageCount,
      createdAt: source?.createdAt ?? 0,
      updatedAt: source?.updatedAt ?? 0,
    });
  }
  if (needsFoundingOffer) {
    const foundingUsageCount = Math.max(
      ...foundingOffers.map((offer) => offer.usageCount ?? 0),
      5, // The local demo mirrors the five reconciled FOUNDING uses.
    );
    for (let index = offers.length - 1; index >= 0; index -= 1) {
      const offer = offers[index];
      if (offer && foundingOfferIds.has(offer.id) && offer.id !== "offer-founding") {
        offers.splice(index, 1);
      }
    }
    const canonicalFoundingOffer = offers.find((offer) => offer.id === "offer-founding");
    if (canonicalFoundingOffer) canonicalFoundingOffer.usageCount = foundingUsageCount;
    referralCodes.forEach((code) => {
      if (code.offerId !== null && foundingOfferIds.has(code.offerId ?? "")) {
        code.offerId = "offer-founding";
      }
    });
  }
  offers.forEach((offer) => {
    offer.scope = "demo";
  });
  const normalizedOrders = cardOrders.map((order) => {
    const alias = referralCodes.find((code) => code.id === order.referralCodeId);
    const savedCode = order.referralSnapshot?.code;
    const offerId =
      (order.offerId !== undefined && foundingOfferIds.has(order.offerId)) ||
      savedCode === "FOUNDING" ||
      savedCode === "FOUNDING-AHRON" ||
      order.offerSnapshot?.code === "FOUNDING" ||
      order.offerSnapshot?.code === "FOUNDING-AHRON" ||
      (savedCode === undefined && (alias?.code === "FOUNDING" || alias?.code === "FOUNDING-AHRON"))
        ? "offer-founding"
        : (order.offerId ?? alias?.offerId ?? undefined);
    return offerId === order.offerId ? order : { ...order, offerId };
  });
  offers.forEach((offer) => {
    const orderCount = normalizedOrders.filter((order) => order.offerId === offer.id).length;
    offer.usageCount = Math.max(offer.usageCount ?? 0, orderCount, 0);
  });
  const nextState = {
    ...fallback,
    ...persistedState,
    cards,
    cardOrderPaymentMethods: normalizeCollection(
      parsed.cardOrderPaymentMethods,
      isCardOrderPaymentMethod,
    ),
    cardOrderReferralCodes: referralCodes,
    cardOrderOffers: offers,
    cardOrders: normalizedOrders,
    customers,
    setupInvitations: parsed.setupInvitations ?? [],
    nextSetupTokenId: parsed.nextSetupTokenId ?? 1,
    profiles,
    themes: { ...fallback.themes, ...themes },
    profile: parsed.profile,
    analytics: (parsed.analytics ?? fallback.analytics).map((bucket) => ({
      ...bucket,
      profileId: bucket.profileId ?? parsed.profile?.id,
    })),
  } as DemoState;

  return { kind: "supported", raw, state: nextState, migratedCardUrls };
}

function readStoredState(): StateStorageRead {
  const stored = readStorageValue(STORAGE_KEY);
  if (stored.kind === "unavailable") return stored;
  if (stored.raw === null) return { kind: "missing" };
  if (stored.raw === persistedRaw && storageWriteBlock === null) {
    return { kind: "supported", raw: stored.raw, state };
  }
  return normalizeStoredState(stored.raw);
}

function isDemoSession(value: unknown): value is DemoSession {
  return (
    isRecord(value) &&
    typeof value.email === "string" &&
    value.email === value.email.trim().toLowerCase() &&
    value.email.includes("@") &&
    (value.role === "customer" || value.role === "admin")
  );
}

function readStoredSession(): SessionStorageRead {
  const stored = readStorageValue(SESSION_KEY);
  if (stored.kind === "unavailable") return stored;
  if (stored.raw === null) return { kind: "supported", raw: null, session: null };
  try {
    const parsed: unknown = JSON.parse(stored.raw);
    return isDemoSession(parsed)
      ? { kind: "supported", raw: stored.raw, session: parsed }
      : { kind: "malformed", raw: stored.raw };
  } catch {
    return { kind: "malformed", raw: stored.raw };
  }
}

function safeDemoState(): DemoState {
  return { ...createDefaultDemoState(), customers: [] };
}

function isSameStorageBlock(previous: StateWriteBlock | null, next: StateWriteBlock): boolean {
  if (previous === null || previous.kind !== next.kind) return false;
  if ("raw" in previous && "raw" in next) return previous.raw === next.raw;
  return true;
}

function installStoredState(read: StateStorageRead): boolean {
  if (read.kind === "supported") {
    const changed = read.raw !== persistedRaw || storageWriteBlock !== null;
    if (changed) state = read.state;
    persistedRaw = read.raw;
    storageWriteBlock = null;
    return changed;
  }
  if (read.kind === "missing") {
    const changed = persistedRaw !== null || storageWriteBlock !== null || state !== serverSnapshot;
    state = serverSnapshot;
    persistedRaw = null;
    storageWriteBlock = null;
    return changed;
  }

  const changed = !isSameStorageBlock(storageWriteBlock, read);
  const safeStateChanged = changed || state.customers.length > 0;
  storageWriteBlock = read;
  if (safeStateChanged) state = safeDemoState();
  return safeStateChanged;
}

function sameSession(left: DemoSession | null, right: DemoSession | null): boolean {
  return (
    left === right ||
    (left !== null && right !== null && left.email === right.email && left.role === right.role)
  );
}

function installStoredSession(read: SessionStorageRead): boolean {
  const nextSession = read.kind === "supported" ? read.session : null;
  const changed = !sameSession(session, nextSession);
  if (changed) session = nextSession;
  sessionLoaded = true;
  return changed;
}

function loadFromStorage() {
  if (typeof window === "undefined" || loaded) return;
  loaded = true;
  const read = readStoredState();
  installStoredState(read);
  if (read.kind === "supported" && read.migratedCardUrls) {
    try {
      persist(state);
    } catch {
      // Keep readable legacy data available; the guarded migration retries after reload.
    }
  }
}

function loadSession() {
  if (typeof window === "undefined" || sessionLoaded) return;
  sessionLoaded = true;
  installStoredSession(readStoredSession());
}

function reconcileStoredState(): boolean {
  return installStoredState(readStoredState());
}

function reconcileStoredSession(): boolean {
  return installStoredSession(readStoredSession());
}

function onDemoStorage(event: StorageEvent) {
  if (typeof window === "undefined") return;
  let storage: Storage;
  try {
    storage = window.localStorage;
  } catch {
    return;
  }
  if (event.storageArea !== storage) return;

  let changed = false;
  if (event.key === null || event.key === STORAGE_KEY) {
    changed = reconcileStoredState() || changed;
  }
  if (event.key === null || event.key === SESSION_KEY) {
    changed = reconcileStoredSession() || changed;
  }
  if (changed) notify();
}

function blockError(block: StateWriteBlock): Error {
  switch (block.kind) {
    case "malformed":
      return new Error("Saved demo data is malformed.");
    case "unsupported":
      return block.error;
    case "unavailable":
      return block.error instanceof Error
        ? block.error
        : new Error("Saved demo data is unavailable.");
  }
}

function refreshFailureReason(
  stateRead: StateStorageRead,
  sessionRead: SessionStorageRead,
): DemoAccessUnavailableReason | null {
  if (stateRead.kind === "unsupported") return "saved-demo-data-unsupported";
  if (stateRead.kind === "malformed" || sessionRead.kind === "malformed") {
    return "saved-demo-data-unreadable";
  }
  if (stateRead.kind === "unavailable" || sessionRead.kind === "unavailable") {
    return "storage-unavailable";
  }
  return null;
}

export function refreshDemoAccessSnapshot(): DemoAccessRefresh {
  loadFromStorage();
  loadSession();
  const stateRead = readStoredState();
  const sessionRead = readStoredSession();
  const failureReason = refreshFailureReason(stateRead, sessionRead);
  if (failureReason !== null) {
    let changed = false;
    if (stateRead.kind !== "supported" && stateRead.kind !== "missing") {
      changed = installStoredState(stateRead) || changed;
    }
    if (sessionRead.kind !== "supported") {
      changed = installStoredSession(sessionRead) || changed;
    }
    if (changed) notify();
    return { kind: "unavailable", reason: failureReason };
  }
  if (stateRead.kind !== "supported" && stateRead.kind !== "missing") {
    return { kind: "unavailable", reason: "storage-unavailable" };
  }
  if (sessionRead.kind !== "supported") {
    return { kind: "unavailable", reason: "storage-unavailable" };
  }

  const expectedStateRaw = stateRead.kind === "supported" ? stateRead.raw : null;
  const currentState = readStorageValue(STORAGE_KEY);
  const currentSession = readStorageValue(SESSION_KEY);
  if (currentState.kind === "unavailable" || currentSession.kind === "unavailable") {
    return { kind: "unavailable", reason: "storage-unavailable" };
  }
  if (currentState.raw !== expectedStateRaw || currentSession.raw !== sessionRead.raw) {
    return { kind: "unavailable", reason: "changed-during-refresh" };
  }

  const stateChanged = installStoredState(stateRead);
  const sessionChanged = installStoredSession(sessionRead);
  if (stateChanged || sessionChanged) notify();
  return { kind: "ready", snapshot: { state, session } };
}

function persist(nextState: DemoState, allowChangedStorage = false, expectedRaw?: string | null) {
  if (typeof window === "undefined") return;
  if (!loaded) loadFromStorage();
  if (!allowChangedStorage && storageWriteBlock !== null) {
    throw persistenceError(blockError(storageWriteBlock));
  }
  let storage: Storage;
  let previousRaw: string | null;
  try {
    storage = window.localStorage;
    previousRaw = storage.getItem(STORAGE_KEY);
  } catch (error) {
    throw persistenceError(error);
  }
  if (allowChangedStorage) {
    const currentRead: StateStorageRead =
      previousRaw === null ? { kind: "missing" } : normalizeStoredState(previousRaw);
    if (
      currentRead.kind === "malformed" ||
      currentRead.kind === "unsupported" ||
      currentRead.kind === "unavailable"
    ) {
      if (installStoredState(currentRead)) notify();
      throw persistenceError(blockError(currentRead));
    }
    if (expectedRaw !== undefined && previousRaw !== expectedRaw)
      throw persistenceError(new Error("Saved data changed in another tab. Reload before saving."));
    storageWriteBlock = null;
  }
  if (!allowChangedStorage && previousRaw !== persistedRaw) {
    throw persistenceError(new Error("Saved data changed in another tab. Reload before saving."));
  }
  let serialized: string;
  try {
    serialized = serializeDemoState(nextState);
  } catch (error) {
    throw persistenceError(error);
  }
  let currentRaw: string | null;
  try {
    currentRaw = storage.getItem(STORAGE_KEY);
  } catch (error) {
    throw persistenceError(error);
  }
  if (currentRaw !== previousRaw) {
    throw persistenceError(new Error("Saved data changed in another tab. Reload before saving."));
  }
  try {
    storage.setItem(STORAGE_KEY, serialized);
    persistedRaw = serialized;
  } catch (error) {
    try {
      if (previousRaw === null) storage.removeItem(STORAGE_KEY);
      else storage.setItem(STORAGE_KEY, previousRaw);
    } catch {
      // The in-memory state is still unchanged. Report the original write failure.
    }
    throw persistenceError(error);
  }
}

function persistenceError(error: unknown): Error {
  const detail = error instanceof Error && error.message ? ` ${error.message}` : "";
  return new Error(`Could not save Tapit data locally. Your changes were not saved.${detail}`);
}

function isPersistenceError(error: unknown): boolean {
  return (
    error instanceof Error &&
    error.message.startsWith("Could not save Tapit data locally. Your changes were not saved.")
  );
}

export function subscribeDemoState(listener: () => void): () => void {
  loadFromStorage();
  loadSession();
  const isFirstSubscriber = listeners.size === 0;
  listeners.add(listener);
  if (isFirstSubscriber && typeof window !== "undefined") {
    window.addEventListener("storage", onDemoStorage);
    storageListenerAttached = true;
    const stateChanged = reconcileStoredState();
    const sessionChanged = reconcileStoredSession();
    if (stateChanged || sessionChanged) notify();
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && storageListenerAttached && typeof window !== "undefined") {
      window.removeEventListener("storage", onDemoStorage);
      storageListenerAttached = false;
    }
  };
}

function getStateSnapshot(): DemoState {
  return state;
}

export function getDemoState(): DemoState {
  loadFromStorage();
  return state;
}

export function getDemoProfiles(current: DemoState): DemoProfile[] {
  return current.profiles.length > 0
    ? current.profiles
    : [{ ...current.profile, theme: current.theme }];
}

export function getDemoProfileById(
  current: DemoState,
  profileId: string | undefined,
): DemoProfile | undefined {
  if (profileId === undefined) return undefined;
  return getDemoProfiles(current).find((profile) => profile.id === profileId);
}

export type DemoSessionResolution =
  | { kind: "guest" }
  | {
      kind: "active";
      account: DemoCustomer & { role: "customer" };
      profile: DemoProfile;
      hasCardOwnerFeatures: boolean;
    }
  | {
      kind: "active";
      account: DemoCustomer & { role: "admin" };
      profile: DemoProfile | null;
      hasCardOwnerFeatures: true;
    }
  | { kind: "restricted"; reason: "invitation" | "inactive" };

export function resolveDemoSessionAccess(
  current: DemoState,
  currentSession: DemoSession | null,
): DemoSessionResolution {
  if (currentSession === null) return { kind: "guest" };

  const account = current.customers.find((candidate) => candidate.email === currentSession.email);
  if (account === undefined) return { kind: "restricted", reason: "inactive" };
  if (
    account.deletionStatus !== "active" ||
    account.status === "deleted" ||
    account.demoResetInProgress === true
  ) {
    return { kind: "restricted", reason: "inactive" };
  }
  if (account.status === "invited") return { kind: "restricted", reason: "invitation" };
  if (account.demoOnboardingPending === true) return { kind: "restricted", reason: "inactive" };
  if (account.status !== "active") return { kind: "restricted", reason: "inactive" };

  const profile = getDemoProfileById(current, account.profileId);
  if (account.profileId !== undefined && profile?.ownerId !== account.id) {
    return { kind: "restricted", reason: "inactive" };
  }
  if (account.role === "customer") {
    if (profile === undefined || profile.ownerId !== account.id) {
      return { kind: "restricted", reason: "inactive" };
    }
    const customer = { ...account, role: "customer" } satisfies DemoCustomer & {
      role: "customer";
    };
    return {
      kind: "active",
      account: customer,
      profile,
      hasCardOwnerFeatures:
        account.cardOwnerAccessOverride === true ||
        current.cards.some((card) => card.profileId === profile.id && card.claimedAt !== undefined),
    };
  }
  if (account.role === "admin") {
    const admin = { ...account, role: "admin" } satisfies DemoCustomer & { role: "admin" };
    return { kind: "active", account: admin, profile: profile ?? null, hasCardOwnerFeatures: true };
  }
  return { kind: "restricted", reason: "inactive" };
}

export function getDemoProfileForSession(
  current: DemoState,
  currentSession: DemoSession | null,
): DemoProfile {
  const access = resolveDemoSessionAccess(current, currentSession);
  if (access.kind === "active" && access.profile !== null) return access.profile;
  throw new Error("Personal profile access denied.");
}

export function getDemoTheme(current: DemoState, profileId: string): ProfileTheme {
  return (
    current.themes[profileId] ?? getDemoProfileById(current, profileId)?.theme ?? current.theme
  );
}

export function updateDemoProfile(
  current: DemoState,
  profileId: string,
  updater: (profile: DemoProfile) => DemoProfile,
): DemoState {
  const existing = getDemoProfileById(current, profileId);
  if (existing === undefined) return current;
  const updated = updater(existing);
  const profiles = getDemoProfiles(current).map((profile) =>
    profile.id === profileId ? updated : profile,
  );
  return {
    ...current,
    profiles,
    profile: current.profile.id === profileId ? updated : current.profile,
    themes: current.themes,
  };
}

export function updateDemoTheme(
  current: DemoState,
  profileId: string,
  theme: ProfileTheme,
): DemoState {
  const existing = getDemoProfileById(current, profileId);
  if (existing === undefined) return current;
  const profiles = getDemoProfiles(current).map((profile) =>
    profile.id === profileId ? { ...profile, theme } : profile,
  );
  return {
    ...current,
    profiles,
    profile: current.profile.id === profileId ? { ...current.profile, theme } : current.profile,
    themes: { ...current.themes, [profileId]: theme },
  };
}

export function useDemoState(): DemoState {
  return useSyncExternalStore(subscribeDemoState, getStateSnapshot, () => serverSnapshot);
}

export function useHydratedDemoState(): { hydrated: boolean; state: DemoState } {
  const state = useDemoState();
  const hydrated = useSyncExternalStore(
    subscribeDemoState,
    () => loaded,
    () => false,
  );
  return { hydrated, state };
}

export function updateDemoState(updater: (current: DemoState) => DemoState): void {
  loadFromStorage();
  const latest = readStoredState();
  const changedStorage = latest.kind === "supported" && latest.raw !== persistedRaw;
  const current = changedStorage ? latest.state : state;
  const nextState = updater(current);
  if (changedStorage && nextState === current) return;
  persist(nextState, changedStorage, changedStorage ? latest.raw : undefined);
  state = nextState;
  notify();
}

export type PreparedProfileInput = {
  name: string;
  slug: string;
  bio?: string;
  contactEmail?: string;
  phone?: string;
  website?: string;
  links: { label: string; url: string }[];
};

export type DemoCustomerListRow = DemoCustomer & {
  setupState: DemoSetupState | null;
  linkExpiresAt: number | null;
  profileName: string;
  profileSlug: string;
};

const SETUP_LINK_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000;

function preparedSetupNow(): number {
  return Date.now();
}

function isPreparedSetupState(state: DemoSetupState | null): state is "waiting" | "draft" {
  return state === "waiting" || state === "draft";
}

function reserveSetupTokenId(): number {
  const id = Math.max(reservedSetupTokenId, getDemoState().nextSetupTokenId);
  reservedSetupTokenId = id + 1;
  return id;
}

function deriveSetupLifecycle(
  customer: DemoCustomer,
  invitations: DemoSetupInvitation[],
  now: number,
): {
  state: DemoSetupState | null;
  invitation: DemoSetupInvitation | null;
  liveInvitations: DemoSetupInvitation[];
  linkExpiresAt: number | null;
} {
  if (customer.status === "active") {
    return { state: "active", invitation: null, liveInvitations: [], linkExpiresAt: null };
  }
  const preparedInvitations = invitations.filter(
    (candidate) => candidate.customerId === customer.id,
  );
  if (preparedInvitations.length === 0) {
    return { state: null, invitation: null, liveInvitations: [], linkExpiresAt: null };
  }
  const liveInvitations = invitations.filter(
    (candidate) =>
      candidate.customerId === customer.id && invitationState(candidate, now) === "usable",
  );
  const invitation = liveInvitations.at(-1);
  return invitation === undefined
    ? { state: "draft", invitation: null, liveInvitations, linkExpiresAt: null }
    : { state: "waiting", invitation, liveInvitations, linkExpiresAt: invitation.expiresAt };
}

function validatePreparedProfile(profile: PreparedProfileInput, current: DemoState): void {
  const name = profile.name.trim();
  if (name.length === 0 || name.length > 120) throw new Error("Enter a valid profile name.");
  const slug = profile.slug.trim();
  const slugError = validateProfileSlug(slug, {
    existingSlugs: getDemoProfiles(current).map((candidate) => candidate.draft.slug),
  });
  if (slugError !== null) throw new Error(slugError);
  for (const value of [profile.website, ...profile.links.map((link) => link.url)]) {
    if (value === undefined) continue;
    let url: URL;
    try {
      url = new URL(value);
    } catch {
      throw new Error("Profile website and links must use HTTPS URLs.");
    }
    if (url.protocol !== "https:" || url.username !== "" || url.password !== "") {
      throw new Error("Profile website and links must use HTTPS URLs.");
    }
  }
  if (profile.links.some((link) => link.label.trim().length === 0)) {
    throw new Error("Enter a label for each profile link.");
  }
}

function preparedProfileContent(profile: PreparedProfileInput) {
  return {
    name: profile.name.trim(),
    slug: profile.slug.trim(),
    ...(profile.bio?.trim() ? { bio: profile.bio.trim() } : {}),
    ...(profile.contactEmail?.trim() ? { email: profile.contactEmail.trim().toLowerCase() } : {}),
    ...(profile.phone?.trim() ? { phone: profile.phone.trim() } : {}),
    ...(profile.website?.trim() ? { website: profile.website.trim() } : {}),
    links: profile.links.map((link, index) => ({
      id: `prepared-link-${index + 1}`,
      label: link.label.trim(),
      destination: link.url.trim(),
      enabled: true,
      icon: "link" as const,
    })),
  };
}

export async function createPrepared(
  profile: PreparedProfileInput,
): Promise<{ customerId: string; token: string; expiresAt: number }> {
  const current = getDemoState();
  validatePreparedProfile(profile, current);
  const tokenNumber = reserveSetupTokenId();
  const customerId = `prepared-customer-${tokenNumber}`;
  const profileId = `prepared-profile-${tokenNumber}`;
  const invitationId = `prepared-invitation-${tokenNumber}`;
  const token = `demo-setup-${tokenNumber}`;
  const tokenHash = await hashSetupToken(token);
  const now = preparedSetupNow();
  const expiresAt = now + SETUP_LINK_LIFETIME_MS;
  const content = preparedProfileContent(profile);

  updateDemoState((latest) => {
    validatePreparedProfile(profile, latest);
    const prepared: DemoProfile = {
      id: profileId,
      ownerId: customerId,
      status: "draft",
      theme: "paper",
      draft: content,
      published: null,
    };
    return {
      ...latest,
      customers: [
        ...latest.customers,
        {
          id: customerId,
          email: "",
          role: "customer",
          profileId,
          status: "invited",
          deletionStatus: "active",
        },
      ],
      profiles: [...getDemoProfiles(latest), prepared],
      themes: { ...latest.themes, [profileId]: "paper" },
      setupInvitations: [
        ...latest.setupInvitations,
        { id: invitationId, customerId, tokenHash, expiresAt },
      ],
      nextSetupTokenId: Math.max(latest.nextSetupTokenId, tokenNumber + 1),
      audits: [
        ...latest.audits,
        {
          id: `prepared-audit-${tokenNumber}-created`,
          actor: getDemoSession()?.email ?? "admin@tapit.local",
          action: "customer.prepared",
          target: `${content.name} / ${content.slug}`,
          occurredAt: new Date(now).toISOString(),
          after: "waiting",
        },
      ],
    };
  });
  return { customerId, token, expiresAt };
}

export function updatePrepared(customerId: string, profile: PreparedProfileInput): void {
  const current = getDemoState();
  const customer = current.customers.find((candidate) => candidate.id === customerId);
  if (
    customer === undefined ||
    !isPreparedSetupState(
      deriveSetupLifecycle(customer, current.setupInvitations, preparedSetupNow()).state,
    )
  ) {
    throw new Error("Prepared customer cannot be updated.");
  }
  validatePreparedProfile(profile, {
    ...current,
    profiles: getDemoProfiles(current).filter((candidate) => candidate.id !== customer.profileId),
  });
  updateDemoState((latest) => {
    const latestCustomer = latest.customers.find((candidate) => candidate.id === customerId);
    if (
      latestCustomer === undefined ||
      !isPreparedSetupState(
        deriveSetupLifecycle(latestCustomer, latest.setupInvitations, preparedSetupNow()).state,
      )
    ) {
      throw new Error("Prepared customer cannot be updated.");
    }
    const preparedProfile = getDemoProfileById(latest, latestCustomer.profileId);
    if (preparedProfile === undefined) throw new Error("Prepared profile was not found.");
    validatePreparedProfile(profile, {
      ...latest,
      profiles: getDemoProfiles(latest).filter((candidate) => candidate.id !== preparedProfile.id),
    });
    const updated = updateDemoProfile(latest, preparedProfile.id, (existing) => ({
      ...existing,
      status: "draft",
      draft: preparedProfileContent(profile),
      published: null,
    }));
    const now = preparedSetupNow();
    const operationId = reserveSetupTokenId();
    return {
      ...updated,
      nextSetupTokenId: Math.max(updated.nextSetupTokenId, operationId + 1),
      audits: [
        ...updated.audits,
        {
          id: `prepared-audit-${operationId}-updated`,
          actor: getDemoSession()?.email ?? "admin@tapit.local",
          action: "customer.prepared_updated",
          target: `${profile.name.trim()} / ${profile.slug.trim()}`,
          occurredAt: new Date(now).toISOString(),
        },
      ],
    };
  });
}

export async function generateLink(
  customerId: string,
): Promise<{ token: string; expiresAt: number }> {
  const tokenNumber = reserveSetupTokenId();
  const token = `demo-setup-${tokenNumber}`;
  const tokenHash = await hashSetupToken(token);
  const now = preparedSetupNow();
  const expiresAt = now + SETUP_LINK_LIFETIME_MS;
  updateDemoState((current) => {
    const customer = current.customers.find((candidate) => candidate.id === customerId);
    if (
      customer === undefined ||
      !isPreparedSetupState(deriveSetupLifecycle(customer, current.setupInvitations, now).state)
    ) {
      throw new Error("Prepared customer cannot receive a setup link.");
    }
    const lifecycle = deriveSetupLifecycle(customer, current.setupInvitations, now);
    transitionPreparedSetup(lifecycle.state, "issue_link");
    const liveInvitationIds = new Set(lifecycle.liveInvitations.map((invitation) => invitation.id));
    const invitations = current.setupInvitations.map((invitation) =>
      liveInvitationIds.has(invitation.id) ? { ...invitation, invalidatedAt: now } : invitation,
    );
    return {
      ...current,
      setupInvitations: [
        ...invitations,
        { id: `prepared-invitation-${tokenNumber}`, customerId, tokenHash, expiresAt },
      ],
      nextSetupTokenId: Math.max(current.nextSetupTokenId, tokenNumber + 1),
      audits: [
        ...current.audits,
        {
          id: `prepared-audit-${tokenNumber}-generated`,
          actor: getDemoSession()?.email ?? "admin@tapit.local",
          action: "customer.setup_link_generated",
          target: customerId,
          occurredAt: new Date(now).toISOString(),
          after: new Date(expiresAt).toISOString(),
        },
      ],
    };
  });
  return { token, expiresAt };
}

export function revokeLink(customerId: string): void {
  const now = preparedSetupNow();
  updateDemoState((current) => {
    const customer = current.customers.find((candidate) => candidate.id === customerId);
    if (
      customer === undefined ||
      deriveSetupLifecycle(customer, current.setupInvitations, now).state !== "waiting"
    ) {
      throw new Error("Setup link cannot be revoked.");
    }
    const lifecycle = deriveSetupLifecycle(customer, current.setupInvitations, now);
    transitionPreparedSetup(lifecycle.state, "revoke_link");
    const operationId = reserveSetupTokenId();
    const liveInvitationIds = new Set(lifecycle.liveInvitations.map((invitation) => invitation.id));
    return {
      ...current,
      nextSetupTokenId: Math.max(current.nextSetupTokenId, operationId + 1),
      setupInvitations: current.setupInvitations.map((invitation) =>
        liveInvitationIds.has(invitation.id) ? { ...invitation, invalidatedAt: now } : invitation,
      ),
      audits: [
        ...current.audits,
        {
          id: `prepared-audit-${operationId}-revoked`,
          actor: getDemoSession()?.email ?? "admin@tapit.local",
          action: "customer.setup_link_revoked",
          target: customerId,
          occurredAt: new Date(now).toISOString(),
          before: "waiting",
          after: "draft",
        },
      ],
    };
  });
}

export function deletePreparedDraft(customerId: string): void {
  const now = preparedSetupNow();
  updateDemoState((current) => {
    const customer = current.customers.find((candidate) => candidate.id === customerId);
    if (
      customer === undefined ||
      deriveSetupLifecycle(customer, current.setupInvitations, now).state !== "draft"
    ) {
      throw new Error("Prepared customer cannot be deleted.");
    }
    transitionPreparedSetup(
      deriveSetupLifecycle(customer, current.setupInvitations, now).state,
      "delete_draft",
    );
    const profile = getDemoProfileById(current, customer.profileId);
    const profiles = getDemoProfiles(current).filter(
      (profile) => profile.id !== customer.profileId,
    );
    const themes = Object.fromEntries(
      Object.entries(current.themes).filter(([profileId]) => profileId !== customer.profileId),
    );
    const operationId = reserveSetupTokenId();
    return {
      ...current,
      nextSetupTokenId: Math.max(current.nextSetupTokenId, operationId + 1),
      customers: current.customers.filter((candidate) => candidate.id !== customerId),
      profiles,
      profile:
        current.profile.id === customer.profileId
          ? (profiles[0] ?? current.profile)
          : current.profile,
      themes,
      setupInvitations: current.setupInvitations.filter(
        (invitation) => invitation.customerId !== customerId,
      ),
      audits: [
        ...current.audits,
        {
          id: `prepared-audit-${operationId}-deleted`,
          actor: getDemoSession()?.email ?? "admin@tapit.local",
          action: "customer.prepared_deleted",
          target: `${profile?.draft.name ?? customerId} / ${profile?.draft.slug ?? ""}`,
          occurredAt: new Date(now).toISOString(),
          before: "draft",
          after: "deleted",
        },
      ],
    };
  });
}

export async function setupPreview(token: string): Promise<{
  name: string;
  slug: string;
  bio?: string;
  contactEmail?: string;
  phone?: string;
  website?: string;
  links: { label: string; url: string }[];
} | null> {
  const tokenHash = await hashSetupToken(token);
  const current = getDemoState();
  const invitation = current.setupInvitations.find(
    (candidate) => candidate.tokenHash === tokenHash,
  );
  if (invitation === undefined) return null;
  const customer = current.customers.find((candidate) => candidate.id === invitation.customerId);
  if (
    customer === undefined ||
    deriveSetupLifecycle(customer, current.setupInvitations, preparedSetupNow()).invitation?.id !==
      invitation.id
  ) {
    return null;
  }
  const profile = getDemoProfileById(current, customer.profileId);
  if (profile === undefined) return null;
  const { name, slug, bio, email, phone, website, links } = profile.draft;
  return {
    name,
    slug,
    ...(bio === undefined ? {} : { bio }),
    ...(email === undefined ? {} : { contactEmail: email }),
    ...(phone === undefined ? {} : { phone }),
    ...(website === undefined ? {} : { website }),
    links: links.map((link) => ({ label: link.label, url: link.destination })),
  };
}

export async function claimSetup(token: string): Promise<boolean> {
  const tokenHash = await hashSetupToken(token);
  const now = preparedSetupNow();
  const claimingSession = getDemoSession();
  if (claimingSession === null || claimingSession.role !== "customer") return false;
  let claimed = false;
  updateDemoState((current) => {
    const invitation = current.setupInvitations.find(
      (candidate) => candidate.tokenHash === tokenHash,
    );
    if (invitation === undefined) return current;
    const customer = current.customers.find((candidate) => candidate.id === invitation.customerId);
    if (
      customer === undefined ||
      deriveSetupLifecycle(customer, current.setupInvitations, now).invitation?.id !==
        invitation.id ||
      current.customers.some(
        (candidate) => candidate.id !== customer.id && candidate.email === claimingSession.email,
      )
    )
      return current;
    transitionInvitationState(invitationState(invitation, now), "accept");
    transitionPreparedSetup(
      deriveSetupLifecycle(customer, current.setupInvitations, now).state,
      "claim",
    );
    claimed = true;
    const operationId = reserveSetupTokenId();
    return {
      ...current,
      nextSetupTokenId: Math.max(current.nextSetupTokenId, operationId + 1),
      customers: current.customers.map((candidate) =>
        candidate.id === customer.id
          ? {
              ...candidate,
              email: claimingSession.email,
              status: transitionCustomerStatus(candidate.status, "accept_invitation"),
            }
          : candidate,
      ),
      setupInvitations: current.setupInvitations.map((candidate) =>
        candidate.id === invitation.id ? { ...candidate, usedAt: now } : candidate,
      ),
      audits: [
        ...current.audits,
        {
          id: `prepared-audit-${operationId}-claimed`,
          actor: claimingSession.email,
          action: "customer.prepared_claimed",
          target: customer.id,
          occurredAt: new Date(now).toISOString(),
          before: "waiting",
          after: "active",
        },
      ],
    };
  });
  return claimed;
}

export function listCustomers(filter?: {
  setupState?: DemoSetupState | null;
}): DemoCustomerListRow[] {
  const current = getDemoState();
  const now = preparedSetupNow();
  return current.customers
    .map((customer) => {
      const lifecycle = deriveSetupLifecycle(customer, current.setupInvitations, now);
      const profile = getDemoProfileById(current, customer.profileId);
      return {
        ...customer,
        setupState: lifecycle.state,
        linkExpiresAt: lifecycle.linkExpiresAt,
        profileName: profile?.draft.name ?? "",
        profileSlug: profile?.draft.slug ?? "",
      };
    })
    .filter(
      (customer) => filter?.setupState === undefined || customer.setupState === filter.setupState,
    );
}

export function createDemoSelfServiceAccount(input: DemoSelfServiceAccountInput): {
  customerId: string;
  profileId: string;
  slug: string;
} {
  const email = normalizeSignupEmail(input.email);
  const name = input.name.trim();
  const website = input.website.trim();
  const bio = input.bio?.trim() ?? "";
  const slug = normalizeProfileSlug(input.slug);
  const emailError = validateSignupEmail(email);
  if (emailError !== null) throw new Error(emailError);
  if (name.length === 0) throw new Error("Enter your display name.");
  if (name.length > 120) throw new Error("Your display name is too long.");
  validateRequiredDemoWebsite(website);
  if (bio.length > 140) throw new Error("Your bio is too long.");

  const customerId = crypto.randomUUID();
  const profileId = crypto.randomUUID();
  const auditId = crypto.randomUUID();

  updateDemoState((current) => {
    if (current.customers.some((customer) => customer.email === email)) {
      throw new Error(
        "That email already has a Tapit account or invitation. Sign in or use the setup link.",
      );
    }
    const slugError = validateProfileSlug(slug, {
      existingSlugs: getDemoProfiles(current).map((profile) => profile.draft.slug),
    });
    if (slugError !== null) throw new Error(slugError);

    const profile: DemoProfile = {
      id: profileId,
      ownerId: customerId,
      status: "draft",
      theme: "paper",
      draft: {
        name,
        slug,
        ...(bio ? { bio } : {}),
        email,
        website,
        links: [
          {
            id: crypto.randomUUID(),
            label: "Website",
            destination: website,
            enabled: true,
            icon: "globe",
          },
        ],
      },
      published: null,
    };
    const customer = {
      id: customerId,
      email,
      role: "customer" as const,
      profileId,
      status: "active" as const,
      deletionStatus: "active" as const,
      passwordHash: input.passwordHash,
    };
    return {
      ...current,
      customers: [...current.customers, customer],
      profiles: [...getDemoProfiles(current), profile],
      themes: { ...current.themes, [profileId]: profile.theme },
      audits: [
        ...current.audits,
        {
          id: auditId,
          actor: name,
          action: "customer.self_service_created",
          target: `${email} / ${slug}`,
          occurredAt: new Date().toISOString(),
        },
      ],
    };
  });

  return { customerId, profileId, slug };
}

export function completeDemoReOnboarding(input: {
  name: string;
  website: string;
  bio?: string;
  slug: string;
}): void {
  const currentSession = getDemoSession();
  if (!currentSession) throw new Error("Sign in to continue onboarding.");
  const state = getDemoState();
  const account = state.customers.find((customer) => customer.email === currentSession.email);
  if (
    !account ||
    account.role !== "customer" ||
    account.isDemo !== true ||
    account.status !== "active" ||
    account.deletionStatus !== "active" ||
    account.demoOnboardingPending !== true
  ) {
    throw new Error("Pending Demo account required.");
  }
  const name = input.name.trim();
  const website = input.website.trim();
  const bio = input.bio?.trim() ?? "";
  const slug = normalizeProfileSlug(input.slug);
  if (!name || name.length > 120) throw new Error("Enter a valid display name.");
  validateRequiredDemoWebsite(website);
  if (bio.length > 140) throw new Error("Your bio is too long.");
  const slugError = validateProfileSlug(slug, {
    existingSlugs: getDemoProfiles(state).map((p) => p.draft.slug),
  });
  if (slugError) throw new Error(slugError);
  const profileId = crypto.randomUUID();
  updateDemoState((current) => ({
    ...current,
    customers: current.customers.map((customer) =>
      customer.id === account.id
        ? { ...customer, profileId, demoOnboardingPending: undefined }
        : customer,
    ),
    profiles: [
      ...getDemoProfiles(current),
      {
        id: profileId,
        ownerId: account.id,
        status: "draft",
        theme: "paper",
        draft: {
          name,
          slug,
          ...(bio ? { bio } : {}),
          email: account.email,
          website,
          links: [
            {
              id: crypto.randomUUID(),
              label: "Website",
              destination: website,
              enabled: true,
              icon: "globe",
            },
          ],
        },
        published: null,
      },
    ],
    themes: { ...current.themes, [profileId]: "paper" },
    audits: [
      ...current.audits,
      {
        id: crypto.randomUUID(),
        actor: name,
        action: "customer.demo_reonboarded",
        target: account.id,
        occurredAt: new Date().toISOString(),
      },
    ],
  }));
}

export function beginCurrentDemoAccountReset(): string {
  const currentSession = getDemoSession();
  const current = getDemoState();
  const account =
    currentSession && current.customers.find((customer) => customer.email === currentSession.email);
  if (
    !account ||
    account.role !== "customer" ||
    account.isDemo !== true ||
    account.status !== "active" ||
    account.deletionStatus !== "active" ||
    (account.demoOnboardingPending === true && account.demoResetInProgress !== true)
  ) {
    throw new Error("Active Demo account required.");
  }
  if (account.demoResetInProgress !== true)
    updateDemoState((state) => ({
      ...state,
      customers: state.customers.map((customer) =>
        customer.id === account.id ? { ...customer, demoResetInProgress: true } : customer,
      ),
    }));
  return account.id;
}

export function finishCurrentDemoAccountReset(customerId: string): void {
  const currentSession = getDemoSession();
  const current = getDemoState();
  const account =
    currentSession && current.customers.find((customer) => customer.email === currentSession.email);
  if (
    !account ||
    account.id !== customerId ||
    account.role !== "customer" ||
    account.isDemo !== true ||
    account.demoResetInProgress !== true
  ) {
    throw new Error("Demo reset session changed. Try again.");
  }
  const profileIds = new Set(
    getDemoProfiles(current)
      .filter((profile) => profile.ownerId === account.id)
      .map((profile) => profile.id),
  );
  const ownedProfiles = getDemoProfiles(current).filter((profile) => profileIds.has(profile.id));
  const ownedCardIds = new Set([
    ...current.cards.filter((card) => profileIds.has(card.profileId ?? "")).map((card) => card.id),
    ...(account.claimedCardIds ?? []),
  ]);
  const orderIds = new Set(
    current.cardOrders.filter((order) => order.customerId === account.id).map((order) => order.id),
  );
  const ownedAuditActors = new Set([
    account.email,
    ...ownedProfiles.map((profile) => profile.draft.name),
  ]);
  const ownedAuditTargets = new Set([
    ...profileIds,
    ...ownedProfiles.map((profile) => profile.draft.slug),
    ...ownedCardIds,
    ...orderIds,
    account.id,
  ]);
  const claimedCardIds = new Set(account.claimedCardIds ?? []);
  const remainingProfiles = getDemoProfiles(current).filter(
    (profile) => !profileIds.has(profile.id),
  );
  updateDemoState((state) => ({
    ...state,
    customers: state.customers.map((customer) =>
      customer.id === account.id
        ? {
            ...customer,
            profileId: undefined,
            claimedCardIds: undefined,
            cardOwnerAccessOverride: undefined,
            demoResetInProgress: undefined,
            demoOnboardingPending: true,
          }
        : customer,
    ),
    profiles: getDemoProfiles(state).filter((profile) => !profileIds.has(profile.id)),
    profile: profileIds.has(state.profile.id)
      ? (remainingProfiles[0] ?? state.profile)
      : state.profile,
    themes: Object.fromEntries(Object.entries(state.themes).filter(([id]) => !profileIds.has(id))),
    cards: state.cards.filter(
      (card) => !profileIds.has(card.profileId ?? "") && !claimedCardIds.has(card.id),
    ),
    analytics: state.analytics.filter((bucket) => !profileIds.has(bucket.profileId ?? "")),
    cardOrders: state.cardOrders.filter((order) => order.customerId !== account.id),
    audits: state.audits.filter(
      (event) =>
        !ownedAuditTargets.has(event.target) &&
        !ownedAuditActors.has(event.actor) &&
        !event.target.startsWith(`${account.email} /`),
    ),
  }));
}

export function promoteDemoCustomerToDemo(customerId: string): void {
  updateDemoState((state) => {
    const actor = state.customers.find((customer) => customer.email === getDemoSession()?.email);
    const target = state.customers.find((customer) => customer.id === customerId);
    if (
      actor?.role !== "admin" ||
      target?.role !== "customer" ||
      target.isDemo === true ||
      target.status !== "active" ||
      target.deletionStatus !== "active" ||
      target.demoResetInProgress === true
    ) {
      throw new Error("Active administrator and customer accounts required.");
    }
    return {
      ...state,
      customers: state.customers.map((customer) =>
        customer.id === customerId ? { ...customer, isDemo: true } : customer,
      ),
      audits: [
        ...state.audits,
        {
          id: crypto.randomUUID(),
          actor: actor.email,
          action: "customer.promoted_to_demo",
          target: customerId,
          occurredAt: new Date().toISOString(),
        },
      ],
    };
  });
}

export function promoteDemoCustomerToAdmin(customerId: string): void {
  updateDemoState((state) => {
    const actor = state.customers.find((customer) => customer.email === getDemoSession()?.email);
    const target = state.customers.find((customer) => customer.id === customerId);
    if (
      actor?.role !== "admin" ||
      target?.role !== "customer" ||
      target.isDemo !== true ||
      target.status !== "active" ||
      target.deletionStatus !== "active" ||
      target.demoResetInProgress === true
    ) {
      throw new Error("Active Demo customer required.");
    }
    return {
      ...state,
      customers: state.customers.map((customer) =>
        customer.id === customerId ? { ...customer, role: "admin", isDemo: undefined } : customer,
      ),
      audits: [
        ...state.audits,
        {
          id: crypto.randomUUID(),
          actor: actor.email,
          action: "customer.promoted_to_admin",
          target: customerId,
          occurredAt: new Date().toISOString(),
        },
      ],
    };
  });
}

export function resetDemoState(): void {
  reservedSetupTokenId = 1;
  const nextState = createDefaultDemoState();
  persist(nextState, true);
  state = nextState;
  notify();
}

export function getDemoSession(): DemoSession | null {
  loadSession();
  return session;
}

export function setDemoSession(nextSession: DemoSession): void {
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(SESSION_KEY, JSON.stringify(nextSession));
    } catch (error) {
      throw persistenceError(error);
    }
  }
  session = nextSession;
  sessionLoaded = true;
  notify();
}

export function clearDemoSession(): boolean {
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem(SESSION_KEY);
    } catch {
      return false;
    }
  }
  session = null;
  sessionLoaded = true;
  notify();
  return true;
}

export function useDemoSession(): DemoSession | null {
  return useSyncExternalStore(
    subscribeDemoState,
    () => session,
    () => null,
  );
}

export type MyDemoCard = Pick<
  DemoState["cards"][number],
  "id" | "cardUrl" | "status" | "replacedByCardId" | "archivedAt" | "lostCardResolution"
> & { canReactivate: boolean };

function requireMyDemoOwner(current: DemoState): {
  account: DemoCustomer & { role: "customer" };
  profile: DemoProfile;
};
function requireMyDemoOwner(
  current: DemoState,
  cardId: string,
): {
  account: DemoCustomer & { role: "customer" };
  profile: DemoProfile;
  card: DemoCard;
};
function requireMyDemoOwner(current: DemoState, cardId?: string) {
  const access = resolveDemoSessionAccess(current, getDemoSession());
  if (access.kind !== "active" || access.account.role !== "customer")
    throw new Error("Customer card access denied.");
  if (!access.profile || access.profile.ownerId !== access.account.id)
    throw new Error("Customer card access denied.");
  if (cardId !== undefined) {
    const card = current.cards.find((candidate) => candidate.id === cardId);
    if (!card || card.profileId !== access.profile.id)
      throw new Error("This card is not assigned to your profile.");
    return { account: access.account, profile: access.profile, card };
  }
  return { account: access.account, profile: access.profile };
}

function hasPendingDemoCorrection(current: DemoState, card: DemoCard): boolean {
  return (
    card.correctionRequestedAt !== undefined ||
    (current.cardCorrectionRequests ?? []).some(
      (request) => request.token === card.token && request.status === "pending",
    )
  );
}

export function getMyDemoCards(): MyDemoCard[] {
  const current = getDemoState();
  const { profile } = requireMyDemoOwner(current);
  return current.cards
    .filter((card) => card.profileId === profile.id)
    .map((card) => ({
      id: card.id,
      cardUrl: card.cardUrl,
      status: card.status,
      replacedByCardId: card.replacedByCardId,
      archivedAt: card.archivedAt,
      lostCardResolution: card.lostCardResolution,
      canReactivate:
        card.status === "inactive" &&
        card.ownerDisabledAt !== undefined &&
        card.archivedAt === undefined &&
        !hasPendingDemoCorrection(current, card) &&
        (profile.status !== "published" ||
          (profile.published !== null && validateProfileContent(profile.published).length === 0)),
    }));
}

type OwnerCardAction =
  | "card.owner_disabled"
  | "card.owner_marked_lost"
  | "card.lost_resolution_changed"
  | "card.owner_reactivation_started";
function ownerCardAudit(
  action: OwnerCardAction,
  actorId: string,
  card: DemoCard,
  profileId: string,
  before: string,
  after: string,
  now: number,
): DemoState["audits"][number] {
  return {
    id: `audit-${now}-${card.id}-${action}`,
    actor: actorId,
    actorId,
    action,
    target: card.token,
    cardId: card.id,
    profileId,
    occurredAt: new Date(now).toISOString(),
    before,
    after,
  };
}

export function disableMyDemoCard(cardId: string): void {
  updateDemoState((current) => {
    const { account, profile, card } = requireMyDemoOwner(current, cardId);
    if (
      card.status !== "active" ||
      card.archivedAt !== undefined ||
      card.claimedAt === undefined ||
      card.claimCodeInvalidatedAt !== undefined ||
      hasPendingDemoCorrection(current, card)
    )
      throw new Error("This card cannot be disabled.");
    const now = Date.now();
    return {
      ...current,
      cards: current.cards.map((candidate) =>
        candidate.id === card.id
          ? {
              ...candidate,
              status: transitionCardStatus(candidate.status, { type: "deactivate" }),
              ownerDisabledAt: now,
            }
          : candidate,
      ),
      audits: [
        ownerCardAudit(
          "card.owner_disabled",
          account.id,
          card,
          profile.id,
          "active",
          "inactive",
          now,
        ),
        ...current.audits,
      ],
    };
  });
}

export function markMyDemoCardLost(
  cardId: string,
  resolution: "return" | "inactive" = "return",
): void {
  if (resolution !== "return" && resolution !== "inactive")
    throw new Error("Invalid lost card resolution.");
  updateDemoState((current) => {
    const { account, profile, card } = requireMyDemoOwner(current, cardId);
    if (
      card.status === "lost" ||
      card.claimedAt === undefined ||
      card.claimCodeInvalidatedAt !== undefined ||
      hasPendingDemoCorrection(current, card)
    )
      throw new Error("This card cannot be marked lost.");
    const now = Date.now();
    return {
      ...current,
      cards: current.cards.map((candidate) =>
        candidate.id === card.id
          ? {
              ...candidate,
              status: transitionCardStatus(card.status, { type: "mark_lost" }),
              ownerDisabledAt: undefined,
              lostCardResolution: resolution,
            }
          : candidate,
      ),
      audits: [
        ownerCardAudit(
          "card.owner_marked_lost",
          account.id,
          card,
          profile.id,
          `${card.status}:${card.lostCardResolution ?? "return"}`,
          `lost:${resolution}`,
          now,
        ),
        ...current.audits,
      ],
    };
  });
}

export function setMyLostDemoCardResolution(
  cardId: string,
  resolution: "return" | "inactive",
): void {
  if (resolution !== "return" && resolution !== "inactive")
    throw new Error("Invalid lost card resolution.");
  updateDemoState((current) => {
    const { account, profile, card } = requireMyDemoOwner(current, cardId);
    if (card.status !== "lost" || hasPendingDemoCorrection(current, card))
      throw new Error("The lost card resolution cannot be changed.");
    const before = card.lostCardResolution ?? "return";
    if (before === resolution) return current;
    const now = Date.now();
    return {
      ...current,
      cards: current.cards.map((candidate) =>
        candidate.id === card.id ? { ...candidate, lostCardResolution: resolution } : candidate,
      ),
      audits: [
        ownerCardAudit(
          "card.lost_resolution_changed",
          account.id,
          card,
          profile.id,
          before,
          resolution,
          now,
        ),
        ...current.audits,
      ],
    };
  });
}

export function startMyDemoCardReactivation(cardId: string): void {
  updateDemoState((current) => {
    const { account, profile, card } = requireMyDemoOwner(current, cardId);
    if (
      card.status !== "inactive" ||
      card.ownerDisabledAt === undefined ||
      card.archivedAt !== undefined ||
      hasPendingDemoCorrection(current, card) ||
      (profile.status === "published" &&
        (profile.published === null || validateProfileContent(profile.published).length > 0))
    )
      throw new Error("This card cannot be reactivated.");
    const now = Date.now();
    return {
      ...current,
      cards: current.cards.map((candidate) =>
        candidate.id === card.id
          ? {
              ...candidate,
              status: transitionCardStatus(card.status, {
                type: "reactivate_owner",
                published: profile.status === "published",
              }),
              claimCode: undefined,
              claimCodeExpiresAt: undefined,
              claimCodeInvalidatedAt: now,
              claimChallenge: undefined,
              claimChallengeCode: undefined,
              claimChallengeExpiresAt: undefined,
              claimChallengeEmail: undefined,
              claimedAt: undefined,
              ownerDisabledAt: undefined,
            }
          : candidate,
      ),
      customers: current.customers.map((customer) =>
        customer.id === account.id
          ? { ...customer, claimedCardIds: customer.claimedCardIds?.filter((id) => id !== card.id) }
          : customer,
      ),
      audits: [
        ownerCardAudit(
          "card.owner_reactivation_started",
          account.id,
          card,
          profile.id,
          "inactive",
          profile.status === "published" ? "active" : "claimable",
          now,
        ),
        ...current.audits,
      ],
    };
  });
}

function todayBucket(): number {
  const date = new Date();
  date.setHours(12, 0, 0, 0);
  return date.getTime();
}

function updateBucket(
  buckets: AnalyticsBucket[],
  profileId: string,
  source: AnalyticsSource,
  update: (bucket: AnalyticsBucket) => AnalyticsBucket,
): AnalyticsBucket[] {
  const bucketStart = todayBucket();
  const existing = buckets.find(
    (bucket) =>
      bucket.profileId === profileId &&
      bucket.bucketStart === bucketStart &&
      (bucket.source ?? "unknown") === source,
  );
  if (existing !== undefined) {
    return buckets.map((bucket) =>
      bucket.profileId === profileId &&
      bucket.bucketStart === bucketStart &&
      (bucket.source ?? "unknown") === source
        ? update(bucket)
        : bucket,
    );
  }
  return [
    ...buckets,
    update({ profileId, bucketStart, source, views: 0, uniqueViews: 0, clicks: 0, linkClicks: {} }),
  ];
}

export function recordProfileView(
  profileId = "profile-mara",
  source: AnalyticsSource = "unknown",
): void {
  try {
    updateDemoState((current) => ({
      ...current,
      analytics: updateBucket(current.analytics, profileId, source, (bucket) => ({
        ...bucket,
        views: bucket.views + 1,
        uniqueViews: bucket.uniqueViews + (bucket.views === 0 ? 1 : 0),
      })),
    }));
  } catch (error) {
    if (!isPersistenceError(error)) throw error;
  }
}

export function recordLinkClick(
  linkId: string,
  profileId = "profile-mara",
  source: AnalyticsSource = "unknown",
): void {
  try {
    updateDemoState((current) => ({
      ...current,
      analytics: updateBucket(current.analytics, profileId, source, (bucket) => ({
        ...bucket,
        clicks: bucket.clicks + 1,
        linkClicks: {
          ...bucket.linkClicks,
          [linkId]: (bucket.linkClicks[linkId] ?? 0) + 1,
        },
      })),
    }));
  } catch (error) {
    if (!isPersistenceError(error)) throw error;
  }
}

export function verifyDemoCardClaim(cardToken: string, code: string, email: string): string {
  const challenge = crypto.randomUUID();
  updateDemoState((current) => {
    const card = current.cards.find((candidate) => candidate.token === cardToken);
    const customer = current.customers.find((candidate) => candidate.email === email);
    if (
      !card ||
      (card.status !== "registered" && card.status !== "claimable" && card.status !== "active") ||
      card.correctionRequestedAt !== undefined ||
      (current.cardCorrectionRequests ?? []).some(
        (request) => request.token === cardToken && request.status === "pending",
      ) ||
      card.claimedAt !== undefined ||
      !customer ||
      customer.status !== "active" ||
      customer.deletionStatus !== "active" ||
      card.claimCode !== code ||
      card.claimCodeInvalidatedAt !== undefined
    )
      throw new Error("That code is invalid or unavailable.");
    return {
      ...current,
      cards: current.cards.map((candidate) =>
        candidate.id === card.id
          ? {
              ...candidate,
              claimChallenge: challenge,
              claimChallengeCode: code,
              claimChallengeExpiresAt: Date.now() + 10 * 60 * 1000,
              claimChallengeEmail: email,
            }
          : candidate,
      ),
    };
  });
  return challenge;
}

export function requestDemoCardCorrection(token: string, challenge: string, email: string): void {
  updateDemoState((current) => {
    const card = current.cards.find((candidate) => candidate.token === token);
    const requester = current.customers.find((candidate) => candidate.email === email);
    const profile = requester?.profileId
      ? getDemoProfileById(current, requester.profileId)
      : undefined;
    if (
      !card ||
      (card.status !== "active" && card.status !== "claimable") ||
      card.claimedAt !== undefined ||
      !challenge ||
      !email ||
      !profile ||
      requester?.role !== "customer" ||
      requester.status !== "active" ||
      requester.deletionStatus !== "active" ||
      !card.claimCode ||
      card.claimCodeInvalidatedAt !== undefined ||
      card.correctionRequestedAt !== undefined ||
      card.claimChallengeCode !== card.claimCode ||
      card.claimChallenge !== challenge ||
      card.claimChallengeEmail !== email ||
      (current.cardCorrectionRequests ?? []).some(
        (request) => request.token === token && request.status === "pending",
      ) ||
      (card.claimChallengeExpiresAt !== undefined && card.claimChallengeExpiresAt <= Date.now()) ||
      requester.id !== profile.ownerId
    )
      throw new Error("This card is not available for correction.");
    const request = {
      id: crypto.randomUUID(),
      token,
      challenge,
      profileId: profile.id,
      requestedBy: email,
      requestedAt: Date.now(),
      status: "pending" as const,
    };
    return {
      ...current,
      cards: current.cards.map((candidate) =>
        candidate.id === card.id
          ? {
              ...candidate,
              claimChallenge: undefined,
              claimChallengeCode: undefined,
              claimChallengeExpiresAt: undefined,
              claimChallengeEmail: undefined,
            }
          : candidate,
      ),
      cardCorrectionRequests: [...(current.cardCorrectionRequests ?? []), request],
    };
  });
}

export function completeDemoCardClaim(cardToken: string, challenge: string, email: string): void {
  if (!challenge || !email) throw new Error("The card claim is invalid.");
  updateDemoState((current) => {
    const card = current.cards.find((candidate) => candidate.token === cardToken);
    const customer = current.customers.find((candidate) => candidate.email === email);
    const profile = customer?.profileId
      ? getDemoProfileById(current, customer.profileId)
      : undefined;
    const owner = profile
      ? current.customers.find((candidate) => candidate.id === profile.ownerId)
      : undefined;
    const otherLiveCard =
      card?.profileId === undefined && profile
        ? current.cards.some(
            (candidate) =>
              candidate.id !== card?.id &&
              candidate.profileId === profile.id &&
              (candidate.status === "active" || candidate.status === "claimable"),
          )
        : false;
    if (
      !card ||
      (card.status !== "registered" && card.status !== "claimable" && card.status !== "active") ||
      card.correctionRequestedAt !== undefined ||
      (current.cardCorrectionRequests ?? []).some(
        (request) => request.token === cardToken && request.status === "pending",
      ) ||
      card.claimedAt !== undefined ||
      card.claimChallengeEmail !== email ||
      !card.claimCode ||
      card.claimChallengeCode !== card.claimCode ||
      card.claimCodeInvalidatedAt !== undefined ||
      !customer ||
      customer.status !== "active" ||
      customer.deletionStatus !== "active" ||
      owner?.email !== email ||
      owner.id !== customer.id ||
      owner?.status !== "active" ||
      owner.deletionStatus !== "active" ||
      !profile ||
      (card.profileId !== undefined && card.profileId !== profile.id) ||
      otherLiveCard ||
      card.claimChallenge !== challenge ||
      (card.claimChallengeExpiresAt !== undefined && card.claimChallengeExpiresAt <= Date.now())
    )
      throw new Error("The card claim is not available for this account.");
    const claimedAt = Date.now();
    return {
      ...current,
      cards: current.cards.map((candidate) =>
        candidate.id === card.id
          ? {
              ...candidate,
              claimCode: undefined,
              claimCodeExpiresAt: undefined,
              claimCodeInvalidatedAt: undefined,
              claimChallenge: undefined,
              claimChallengeCode: undefined,
              claimChallengeExpiresAt: undefined,
              claimChallengeEmail: undefined,
              claimedAt,
              profileId: profile.id,
              status: transitionCardStatus(card.status, {
                type: "claim",
                published: profile.status === "published",
              }),
            }
          : candidate,
      ),
      customers: current.customers.map((candidate) =>
        candidate.id === owner.id
          ? { ...candidate, claimedCardIds: [...(candidate.claimedCardIds ?? []), card.id] }
          : candidate,
      ),
    };
  });
}

export type AnalyticsRange = "lifetime" | "7d" | "30d" | "90d";

export function aggregateAnalytics(
  buckets: AnalyticsBucket[],
  range: AnalyticsRange,
  profileId?: string,
): { views: number; uniqueViews: number; clicks: number; linkClicks: Record<string, number> } {
  const days = range === "lifetime" ? Number.POSITIVE_INFINITY : Number(range.slice(0, -1));
  const cutoff = Number.isFinite(days) ? Date.now() - days * 24 * 60 * 60 * 1000 : 0;
  return buckets
    .filter(
      (bucket) =>
        (profileId === undefined || bucket.profileId === profileId) && bucket.bucketStart >= cutoff,
    )
    .reduce<{
      views: number;
      uniqueViews: number;
      clicks: number;
      linkClicks: Record<string, number>;
    }>(
      (total, bucket) => ({
        views: total.views + bucket.views,
        uniqueViews: total.uniqueViews + bucket.uniqueViews,
        clicks: total.clicks + bucket.clicks,
        linkClicks: Object.entries(bucket.linkClicks).reduce(
          (links, [linkId, count]) => ({ ...links, [linkId]: (links[linkId] ?? 0) + count }),
          total.linkClicks,
        ),
      }),
      { views: 0, uniqueViews: 0, clicks: 0, linkClicks: {} },
    );
}
