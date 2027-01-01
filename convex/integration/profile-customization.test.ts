import { convexTest } from "convex-test";
import { expect, test } from "vitest";

import { api } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import {
  DEFAULT_CUSTOM_PROFILE_COLORS,
  PROFILE_STYLE_FIELDS,
  PROFILE_STYLE_OPTIONS,
  READY_MADE_PROFILE_THEMES,
} from "../../src/lib/profile-customization";
import schema from "../schema";

const modules = import.meta.glob("../**/*.{ts,js}");

const identity = (userId: Id<"users">) => ({
  issuer: "https://tapit.test",
  subject: userId,
  tokenIdentifier: `https://tapit.test|${userId}`,
});

const customization = {
  preset: "warm-studio" as const,
  accent: "coral" as const,
  typeScale: "comfortable" as const,
  linkTreatment: "filled" as const,
  contentOrder: "links-first" as const,
  identityColors: {
    name: { kind: "preset" as const, value: "coral" as const },
    bio: { kind: "custom" as const, hex: "#a84431" },
  },
  section: { kind: "about" as const, body: "A small studio." },
};

const draft = (slug: string, extra: Record<string, unknown> = {}) => ({
  name: "Owner",
  slug,
  theme: "paper" as const,
  links: [
    {
      id: "site",
      label: "Website",
      destination: "https://example.com",
      enabled: true,
    },
  ],
  ...extra,
});

async function seed(t: ReturnType<typeof convexTest>) {
  return await t.run(async (ctx) => {
    const ownerUserId = await ctx.db.insert("users", {
      email: "owner@example.com",
      emailVerificationTime: 1,
    });
    const otherUserId = await ctx.db.insert("users", {
      email: "other@example.com",
      emailVerificationTime: 1,
    });
    const ownerCustomerId = await ctx.db.insert("customers", {
      userId: ownerUserId,
      email: "owner@example.com",
      role: "customer",
      status: "active",
      deletionStatus: "active",
      createdAt: 1,
      updatedAt: 1,
    });
    const otherCustomerId = await ctx.db.insert("customers", {
      userId: otherUserId,
      email: "other@example.com",
      role: "customer",
      status: "active",
      deletionStatus: "active",
      createdAt: 1,
      updatedAt: 1,
    });
    const profileId = await ctx.db.insert("profiles", {
      ownerId: ownerCustomerId,
      slug: "owner",
      status: "published",
      draft: draft("owner"),
      published: { ...draft("owner"), publishedAt: 1 },
      createdAt: 1,
      updatedAt: 1,
      publishedAt: 1,
    });
    const otherProfileId = await ctx.db.insert("profiles", {
      ownerId: otherCustomerId,
      slug: "other",
      status: "draft",
      draft: draft("other"),
      createdAt: 1,
      updatedAt: 1,
    });
    await ctx.db.patch(ownerCustomerId, { profileId });
    await ctx.db.patch(otherCustomerId, { profileId: otherProfileId });
    await ctx.db.insert("cards", {
      cardUrl: "https://cards.example/c/owner-card",
      token: "owner-card",
      profileId,
      status: "active",
      createdAt: 1,
      updatedAt: 1,
      assignedAt: 1,
      claimCodeClaimedAt: 1,
    });
    return { ownerUserId, otherUserId, profileId, otherProfileId };
  });
}

test("customization stays private in drafts and is shared by public projections after publish", async () => {
  const t = convexTest(schema, modules);
  const data = await seed(t);
  const owner = t.withIdentity(identity(data.ownerUserId));

  await expect(t.query(api.profiles.publicBySlug, { slug: "owner" })).resolves.toMatchObject({
    theme: "paper",
  });
  const savedDraft = await owner.mutation(api.profiles.saveDraft, {
    profileId: data.profileId,
    draft: draft("owner", { customization }),
    expectedDraftRevision: 0,
  });
  expect(savedDraft).toMatchObject({ customization });
  await expect(t.query(api.profiles.publicBySlug, { slug: "owner" })).resolves.toMatchObject({
    theme: "paper",
  });
  await expect(t.query(api.profiles.publicBySlug, { slug: "owner" })).resolves.not.toHaveProperty(
    "customization",
  );
  await expect(t.query(api.cards.resolve, { token: "owner-card" })).resolves.toMatchObject({
    profile: { theme: "paper" },
  });

  await owner.mutation(api.profiles.publish, { profileId: data.profileId });
  const publicProfile = await t.query(api.profiles.publicBySlug, { slug: "owner" });
  const cardProfile = await t.query(api.cards.resolve, { token: "owner-card" });
  expect(publicProfile).toMatchObject({ customization });
  expect(cardProfile).toMatchObject({ status: "active", profile: { customization } });
});

test("server rejects invalid customization values and preserves ownership checks", async () => {
  const t = convexTest(schema, modules);
  const data = await seed(t);
  const owner = t.withIdentity(identity(data.ownerUserId));
  const other = t.withIdentity(identity(data.otherUserId));

  await expect(
    owner.mutation(api.profiles.saveDraft, {
      profileId: data.profileId,
      draft: draft("owner", { customization: { ...customization, accent: "violet" } }),
      expectedDraftRevision: 0,
    }),
  ).rejects.toThrow();
  await expect(
    owner.mutation(api.profiles.saveDraft, {
      profileId: data.profileId,
      draft: draft("owner", {
        customization: {
          ...customization,
          identityColors: {
            name: { kind: "custom", hex: "#fff" },
          },
        },
      }),
      expectedDraftRevision: 0,
    }),
  ).rejects.toThrow("The profile name color is invalid.");
  await expect(
    owner.mutation(api.profiles.saveDraft, {
      profileId: data.profileId,
      draft: draft("owner", {
        customization: {
          ...customization,
          section: { kind: "services", body: "Services", items: ["1", "2", "3", "4"] },
        },
      }),
      expectedDraftRevision: 0,
    }),
  ).rejects.toThrow();
  await expect(
    owner.mutation(api.profiles.saveDraft, {
      profileId: data.profileId,
      draft: draft("owner", {
        customization: {
          ...customization,
          section: { kind: "about", body: "x".repeat(281) },
        },
      }),
      expectedDraftRevision: 0,
    }),
  ).rejects.toThrow();
  await expect(
    other.mutation(api.profiles.saveDraft, {
      profileId: data.profileId,
      draft: draft("owner", { customization }),
      expectedDraftRevision: 0,
    }),
  ).rejects.toThrow("Profile access denied.");
});

const legacyBase = {
  accent: "jade" as const,
  typeScale: "comfortable" as const,
  linkTreatment: "filled" as const,
  contentOrder: "links-first" as const,
};
/** What the public projection fills in when a stored customization leaves these out. */
const projectedDefaults = {
  contactDisplay: "labels" as const,
  layoutOrder: ["slideshow", "links", "section"] as ("slideshow" | "links" | "section")[],
};
const baseCustomization = { ...legacyBase, ...projectedDefaults };

test("a card owner can save, publish, and publicly read every style option and theme", async () => {
  const t = convexTest(schema, modules);
  const data = await seed(t);
  const owner = t.withIdentity(identity(data.ownerUserId));
  const presets = [...READY_MADE_PROFILE_THEMES, "custom", "warm-studio"] as const;
  const published = new Set<string>();

  for (const [round, preset] of presets.entries()) {
    const styles = Object.fromEntries(
      PROFILE_STYLE_FIELDS.map((field) => {
        const options = PROFILE_STYLE_OPTIONS[field];
        const value = options[round % options.length];
        published.add(`${field}:${value}`);
        return [field, value];
      }),
    );
    const theme = preset === "warm-studio" ? "paper" : preset;
    const styled = {
      ...baseCustomization,
      preset,
      accentColor: "#6d4fd8",
      // White is readable on some of these themes only; the page adjusts it when it renders.
      identityColors: { bio: { kind: "custom", hex: "#ffffff" } },
      ...(preset === "custom" ? { customColors: DEFAULT_CUSTOM_PROFILE_COLORS } : {}),
      ...styles,
    };

    const saved = await owner.mutation(api.profiles.saveDraft, {
      profileId: data.profileId,
      draft: draft("owner", { theme, customization: styled }),
      expectedDraftRevision: round,
    });
    expect(saved.customization).toEqual(styled);
    await owner.mutation(api.profiles.publish, { profileId: data.profileId });
    const direct = await t.query(api.profiles.publicBySlug, { slug: "owner" });
    expect(direct).toMatchObject({ theme });
    expect(direct?.customization).toEqual(styled);
    await expect(t.query(api.cards.resolve, { token: "owner-card" })).resolves.toMatchObject({
      status: "active",
      profile: { theme, customization: styled },
    });
  }

  for (const field of PROFILE_STYLE_FIELDS)
    for (const value of PROFILE_STYLE_OPTIONS[field])
      expect(published).toContain(`${field}:${value}`);
});

test("a customer without a card can publish every ready-made theme", async () => {
  const t = convexTest(schema, modules);
  const data = await seed(t);
  const other = t.withIdentity(identity(data.otherUserId));

  for (const [round, theme] of READY_MADE_PROFILE_THEMES.entries()) {
    const plain = { ...baseCustomization, preset: theme };
    await other.mutation(api.profiles.saveDraft, {
      profileId: data.otherProfileId,
      draft: draft("other", { theme, customization: plain }),
      expectedDraftRevision: round,
    });
    await other.mutation(api.profiles.publish, { profileId: data.otherProfileId });
    const direct = await t.query(api.profiles.publicBySlug, { slug: "other" });
    expect(direct).toMatchObject({ theme });
    expect(direct?.customization).toEqual(plain);
  }
});

const FINE_TUNING_ERROR = "Use a ready-made profile theme without fine tuning.";
const cardOwnerOnly: [string, Record<string, unknown>, string][] = [
  ...PROFILE_STYLE_FIELDS.map((field): [string, Record<string, unknown>, string] => [
    field,
    {
      customization: {
        ...baseCustomization,
        preset: "paper",
        [field]: PROFILE_STYLE_OPTIONS[field][0],
      },
    },
    FINE_TUNING_ERROR,
  ]),
  [
    "accentColor",
    { customization: { ...baseCustomization, preset: "paper", accentColor: "#6d4fd8" } },
    FINE_TUNING_ERROR,
  ],
  [
    "the warm-studio theme",
    { customization: { ...baseCustomization, preset: "warm-studio" } },
    FINE_TUNING_ERROR,
  ],
  [
    "the custom theme",
    {
      theme: "custom",
      customization: {
        ...baseCustomization,
        preset: "custom",
        customColors: DEFAULT_CUSTOM_PROFILE_COLORS,
      },
    },
    "Choose a ready-made profile theme.",
  ],
];

test.each(cardOwnerOnly)(
  "a customer without a card cannot save or publish %s",
  async (_, content, message) => {
    const t = convexTest(schema, modules);
    const data = await seed(t);
    const other = t.withIdentity(identity(data.otherUserId));

    await expect(
      other.mutation(api.profiles.saveDraft, {
        profileId: data.otherProfileId,
        draft: draft("other", content),
        expectedDraftRevision: 0,
      }),
    ).rejects.toThrow(message);

    // A draft that already holds the option, for example after losing a card, cannot go live.
    await t.run(async (ctx) => {
      await ctx.db.patch(data.otherProfileId, { draft: draft("other", content) });
    });
    await expect(
      other.mutation(api.profiles.publish, { profileId: data.otherProfileId }),
    ).rejects.toThrow(message);
    await expect(t.query(api.profiles.publicBySlug, { slug: "other" })).resolves.toBeNull();
  },
);

test("the server rejects an invalid accent color and unknown style values", async () => {
  const t = convexTest(schema, modules);
  const data = await seed(t);
  const owner = t.withIdentity(identity(data.ownerUserId));
  const save = (extra: Record<string, unknown>) =>
    owner.mutation(api.profiles.saveDraft, {
      profileId: data.profileId,
      draft: draft("owner", extra),
      expectedDraftRevision: 0,
    });
  const paper = { ...baseCustomization, preset: "paper" };

  for (const accentColor of ["violet", "#12345", "#12345g", "red;}"]) {
    await expect(save({ customization: { ...paper, accentColor } }), accentColor).rejects.toThrow(
      "The profile customization accent color is invalid.",
    );
  }
  for (const field of PROFILE_STYLE_FIELDS) {
    await expect(save({ customization: { ...paper, [field]: "sideways" } }), field).rejects.toThrow(
      /validator error/i,
    );
  }
  await expect(save({ customization: { ...paper, preset: "neon" } })).rejects.toThrow(
    /validator error/i,
  );
  await expect(save({ theme: "neon" })).rejects.toThrow(/validator error/i);
  // None of the rejected drafts were stored.
  await expect(save({ customization: paper })).resolves.toMatchObject({ draftRevision: 1 });
});

test.each([
  [
    "a card owner",
    "owner",
    {
      ...customization,
      layoutOrder: ["section", "links", "slideshow"] as ("section" | "links" | "slideshow")[],
      contactDisplay: "icons-circle" as const,
    },
  ],
  ["a customer without a card", "other", { ...legacyBase, preset: "paper" as const }],
] as const)(
  "a profile %s stored before the style options still publishes unchanged",
  async (_, slug, stored) => {
    const t = convexTest(schema, modules);
    const data = await seed(t);
    const profileId = slug === "owner" ? data.profileId : data.otherProfileId;
    const customer = t.withIdentity(
      identity(slug === "owner" ? data.ownerUserId : data.otherUserId),
    );
    await t.run(async (ctx) => {
      const legacy = { ...draft(slug), customization: { ...stored } };
      await ctx.db.patch(profileId, {
        status: "published",
        draft: legacy,
        published: { ...legacy, publishedAt: 1 },
        publishedAt: 1,
      });
    });

    const before = await t.query(api.profiles.publicBySlug, { slug });
    expect(before?.customization).toEqual({ ...projectedDefaults, ...stored });
    await customer.mutation(api.profiles.publish, { profileId });
    const after = await t.query(api.profiles.publicBySlug, { slug });
    expect(after?.customization).toEqual(before?.customization);
    expect(after).toMatchObject({ name: "Owner", theme: "paper", links: before?.links });
  },
);
