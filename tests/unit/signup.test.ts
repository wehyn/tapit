import { readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import {
  normalizeSignupEmail,
  normalizeSignupInput,
  validateSignupEmail,
  validateSignupInput,
  type SignupFormValues,
} from "../../src/lib/auth/signup";

const values = (overrides: Partial<SignupFormValues> = {}): SignupFormValues => ({
  email: " Ada@Example.com ",
  password: "password",
  confirmation: "password",
  name: " Ada Lovelace ",
  website: " https://ada.example ",
  bio: " Mathematician ",
  slug: " Ada-Lovelace ",
  ...overrides,
});

function staticRootRouteSegments(
  directory: string,
  routeSegments: readonly string[] = [],
): string[] {
  const entries = readdirSync(directory, { withFileTypes: true });
  const rootSegment = routeSegments.find((segment) => !segment.startsWith("("));
  const hasRouteFile = entries.some(
    (entry) => entry.isFile() && /^(page|route)\.(js|jsx|ts|tsx)$/.test(entry.name),
  );
  const currentRoute =
    hasRouteFile && rootSegment !== undefined && !rootSegment.startsWith("[") ? [rootSegment] : [];

  return [
    ...currentRoute,
    ...entries.flatMap((entry) => {
      if (!entry.isDirectory() || entry.name.startsWith("_") || entry.name.startsWith("@"))
        return [];
      const nextSegments = entry.name.startsWith("(")
        ? routeSegments
        : [...routeSegments, entry.name];
      return staticRootRouteSegments(join(directory, entry.name), nextSegments);
    }),
  ];
}

const appDirectory = join(dirname(fileURLToPath(import.meta.url)), "../../src/app");
const signupRouteSlugs = [...new Set(staticRootRouteSegments(appDirectory))]
  .filter((segment) => /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(segment))
  .sort();

describe("signup contracts", () => {
  it("normalizes signup details while excluding confirmation", () => {
    expect(normalizeSignupEmail(" Ada@Example.com ")).toBe("ada@example.com");
    expect(normalizeSignupInput(values())).toEqual({
      email: "ada@example.com",
      password: "password",
      name: "Ada Lovelace",
      website: "https://ada.example",
      bio: "Mathematician",
      slug: "ada-lovelace",
    });
  });

  it.each(["", "   ", "ada example.com", "ada@example", "ada@example.com other"])(
    "rejects malformed email %j",
    (email) => {
      expect(validateSignupEmail(email)).toBeTruthy();
    },
  );

  it("reports field errors and returns no payload", () => {
    const result = validateSignupInput(
      values({
        email: "bad email",
        password: "short",
        confirmation: "different",
        name: " ",
        website: " ",
        slug: "bad_slug",
      }),
    );
    expect(result.payload).toBeNull();
    expect(result.errors).toMatchObject({
      email: expect.any(String),
      password: expect.any(String),
      confirmation: expect.any(String),
      name: expect.any(String),
      website: expect.any(String),
      slug: expect.any(String),
    });
  });

  it("accepts an exact eight-character password and matching confirmation", () => {
    expect(validateSignupInput(values({ password: "12345678", confirmation: "12345678" }))).toEqual(
      {
        errors: {},
        payload: {
          email: "ada@example.com",
          password: "12345678",
          name: "Ada Lovelace",
          website: "https://ada.example",
          bio: "Mathematician",
          slug: "ada-lovelace",
        },
      },
    );
  });

  it.each(["", "http://ada.example", "https://user:pass@ada.example", "not a url"])(
    "requires a credential-free HTTPS website (%j)",
    (website) => {
      const result = validateSignupInput(values({ website }));
      expect(result.payload).toBeNull();
      expect(result.errors.website).toBeTruthy();
    },
  );

  it.each(signupRouteSlugs)("reserves the static /%s route from signup slugs", (slug) => {
    expect(validateSignupInput(values({ slug })).errors.slug).toBe(
      "That profile slug is reserved.",
    );
  });
});
