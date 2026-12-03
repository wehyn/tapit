import { beforeEach, describe, expect, it, vi } from "vitest";

import { projectPublicProfile } from "../../src/lib/domain";
import { createDefaultDemoState } from "../../src/lib/demo/fixtures";

type DemoStore = typeof import("../../src/lib/demo/store");

async function loadStore(): Promise<DemoStore> {
  vi.resetModules();
  return import("../../src/lib/demo/store");
}

const account = {
  email: "  New.Person@Example.com ",
  name: " New Person ",
  website: " https://new-person.example ",
  bio: " New bio ",
  slug: " new-person ",
  passwordHash: "sha256:secret-hash",
};

describe("demo self-service signup", () => {
  let store: DemoStore;

  beforeEach(async () => {
    localStorage.clear();
    store = await loadStore();
    store.resetDemoState();
  });

  it("defaults the primary and claimable demo profiles to Paper", () => {
    const state = createDefaultDemoState();
    expect(state.profile.theme).toBe("paper");
    expect(state.profile.draft.customization).toBeUndefined();
    expect(state.profile.published?.customization).toBeUndefined();
    expect(state.profiles[1]?.draft.customization).toBeUndefined();
    expect(state.profiles[1]?.theme).toBe("paper");
  });

  it("reloads legacy theme-only profiles without adding customization or changing themes", async () => {
    const fixture = createDefaultDemoState();
    const profiles = fixture.profiles.map((profile, index) => {
      const { customization: _draftCustomization, ...draft } = profile.draft;
      const published =
        profile.published === null
          ? null
          : (({ customization: _publishedCustomization, ...legacyPublished }) => legacyPublished)(
              profile.published,
            );
      return {
        ...profile,
        theme: index === 0 ? "night" : "moss",
        draft,
        published,
      };
    });
    const legacyState = {
      ...fixture,
      profile: profiles[0],
      profiles,
      theme: "night" as const,
      themes: {
        [profiles[0]!.id]: "night" as const,
        [profiles[1]!.id]: "moss" as const,
      },
    };
    localStorage.setItem("tapit:demo-state:v1", JSON.stringify(legacyState));
    const storedBeforeReload = localStorage.getItem("tapit:demo-state:v1");

    const reloaded = await loadStore();
    const state = reloaded.getDemoState();
    const primary = state.profiles.find((profile) => profile.id === profiles[0]!.id);
    const claimable = state.profiles.find((profile) => profile.id === profiles[1]!.id);

    expect(primary?.theme).toBe("night");
    expect(primary?.draft.customization).toBeUndefined();
    expect(primary?.published?.customization).toBeUndefined();
    expect(claimable?.theme).toBe("moss");
    expect(claimable?.draft.customization).toBeUndefined();
    expect(state.themes).toEqual({
      [profiles[0]!.id]: "night",
      [profiles[1]!.id]: "moss",
      [profiles[2]!.id]: "paper",
      [profiles[3]!.id]: "paper",
    });
    expect(localStorage.getItem("tapit:demo-state:v1")).toBe(storedBeforeReload);
  });

  it("creates an owned draft account and persists it across a local reload", async () => {
    const created = store.createDemoSelfServiceAccount(account);
    const state = store.getDemoState();
    const customer = state.customers.find((candidate) => candidate.id === created.customerId);
    const profile = state.profiles.find((candidate) => candidate.id === created.profileId);

    expect(created.slug).toBe("new-person");
    expect(customer).toMatchObject({
      email: "new.person@example.com",
      role: "customer",
      profileId: created.profileId,
      status: "active",
      deletionStatus: "active",
      passwordHash: account.passwordHash,
    });
    expect(customer?.setupToken).toBeUndefined();
    expect(profile).toMatchObject({
      id: created.profileId,
      ownerId: created.customerId,
      status: "draft",
      theme: "paper",
      draft: {
        name: "New Person",
        slug: "new-person",
        email: "new.person@example.com",
        bio: "New bio",
        website: "https://new-person.example",
        links: [
          {
            label: "Website",
            destination: "https://new-person.example",
            enabled: true,
            icon: "globe",
          },
        ],
      },
      published: null,
    });
    expect(profile?.draft.customization).toBeUndefined();
    expect(profile && projectPublicProfile(profile)).toBeNull();
    expect(state.profile.id).toBe("profile-mara");
    expect(
      state.customers.find((candidate) => candidate.email === "admin@tapit.local"),
    ).toBeDefined();
    expect(state.audits.at(-1)).toMatchObject({
      action: "customer.self_service_created",
      target: "new.person@example.com / new-person",
    });
    expect(JSON.stringify(state.audits.at(-1))).not.toContain(account.passwordHash);
    expect(
      store.getDemoProfileForSession(state, { email: "new.person@example.com", role: "customer" }),
    ).toEqual(profile);

    const reloaded = await loadStore();
    expect(reloaded.getDemoState().customers).toEqual(state.customers);
    expect(
      reloaded.getDemoProfileForSession(reloaded.getDemoState(), {
        email: "new.person@example.com",
        role: "customer",
      }).id,
    ).toBe(created.profileId);
  });

  it("gives each new local profile the Paper default without customization", () => {
    const first = store.createDemoSelfServiceAccount({
      ...account,
      email: "first@example.com",
      slug: "first",
    });
    const second = store.createDemoSelfServiceAccount({
      ...account,
      email: "second@example.com",
      slug: "second",
    });
    const state = store.getDemoState();
    const firstProfile = state.profiles.find((profile) => profile.id === first.profileId);
    const secondProfile = state.profiles.find((profile) => profile.id === second.profileId);
    expect(firstProfile?.theme).toBe("paper");
    expect(secondProfile?.theme).toBe("paper");
    expect(firstProfile?.draft.customization).toBeUndefined();
    expect(secondProfile?.draft.customization).toBeUndefined();
  });

  it("rejects duplicate email and slug without mutating state", () => {
    store.createDemoSelfServiceAccount(account);
    const before = localStorage.getItem("tapit:demo-state:v1");

    expect(() =>
      store.createDemoSelfServiceAccount({ ...account, name: "Other", slug: "other" }),
    ).toThrow(
      "That email already has a Tapit account or invitation. Sign in or use the setup link.",
    );
    expect(localStorage.getItem("tapit:demo-state:v1")).toBe(before);

    expect(() =>
      store.createDemoSelfServiceAccount({ ...account, email: "other@example.com" }),
    ).toThrow("That profile slug is already in use.");
    expect(localStorage.getItem("tapit:demo-state:v1")).toBe(before);
  });

  it("rejects invalid, reserved, blank, and oversized signup values", () => {
    const before = localStorage.getItem("tapit:demo-state:v1");
    for (const [input, message] of [
      [{ ...account, slug: "not valid" }, "The profile slug is invalid."],
      [{ ...account, slug: "admin" }, "That profile slug is reserved."],
      [{ ...account, name: "   " }, "Enter your display name."],
      [{ ...account, name: "x".repeat(121) }, "Your display name is too long."],
      [
        { ...account, website: "http://new-person.example" },
        "A profile website must be a valid HTTPS URL without credentials.",
      ],
      [
        { ...account, website: "https://user:pass@new-person.example" },
        "A profile website must be a valid HTTPS URL without credentials.",
      ],
    ] as const) {
      expect(() => store.createDemoSelfServiceAccount(input)).toThrow(message);
    }
    expect(localStorage.getItem("tapit:demo-state:v1")).toBe(before);
  });

  it("rejects slugs already used by draft or published profiles", () => {
    const baseProfile = createDefaultDemoState().profiles[0];
    if (baseProfile === undefined) throw new Error("Missing demo profile fixture.");
    store.updateDemoState((current) => ({
      ...current,
      profiles: [
        ...current.profiles,
        {
          ...baseProfile,
          id: "profile-draft",
          ownerId: "customer-draft",
          status: "draft",
          theme: "paper",
          draft: { ...baseProfile.draft, slug: "draft-slug" },
          published: null,
        },
      ],
    }));

    expect(() => store.createDemoSelfServiceAccount({ ...account, slug: "draft-slug" })).toThrow(
      "That profile slug is already in use.",
    );
    expect(() =>
      store.createDemoSelfServiceAccount({ ...account, slug: "mara-velasquez" }),
    ).toThrow("That profile slug is already in use.");
  });
});
