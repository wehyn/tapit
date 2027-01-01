import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Id } from "../../convex/_generated/dataModel";
import type { DemoProfile, DemoState } from "../../src/lib/demo/fixtures";

const pathMocks = vi.hoisted(() => ({
  state: undefined as DemoState | undefined,
  recordLinkClick: vi.fn(),
  recordProfileView: vi.fn(),
}));

vi.mock("../../src/lib/demo/mode", () => ({
  isLocalDemoMode: () => true,
}));
vi.mock("../../src/lib/demo/store", async () => {
  const actual = await vi.importActual<typeof import("../../src/lib/demo/store")>(
    "../../src/lib/demo/store",
  );
  return {
    ...actual,
    getDemoProfileById: (state: DemoState, id: string) =>
      state.profiles.find((profile: DemoProfile) => profile.id === id),
    getDemoProfiles: (state: DemoState) => state.profiles,
    recordLinkClick: pathMocks.recordLinkClick,
    recordProfileView: pathMocks.recordProfileView,
    useHydratedDemoState: () => ({ hydrated: true, state: pathMocks.state }),
  };
});

import { CardResolverClient } from "../../src/components/profile/CardResolverClient";
import { PublicProfileScreen } from "../../src/components/profile/PublicProfileScreen";
import { createDefaultDemoState } from "../../src/lib/demo/fixtures";

function renderPublishedPath(path: "direct" | "card") {
  return path === "direct"
    ? render(<PublicProfileScreen slug="mara-velasquez" />)
    : render(<CardResolverClient cardToken="mara-card-7f2q" source="qr" />);
}

function configureLegacyProfile(theme: "moss" | "night") {
  const state = pathMocks.state;
  if (state === undefined) throw new Error("The demo state is missing.");
  const profile = state.profiles[0];
  if (profile === undefined || profile.published === null) {
    throw new Error("The published demo profile fixture is missing.");
  }
  profile.theme = theme;
  state.themes[profile.id] = theme;
  profile.published.customization = undefined;
}

/** Reads the colour a Tapit utility resolves to inside the profile that contains `element`. */
function tokenColor(element: Element | null | undefined, kind: "bg" | "text") {
  const root = element?.closest<HTMLElement>(".tapit-profile-entry");
  if (!element || !root) throw new Error("The element is not inside a profile.");
  const utility = [...element.classList].find((name) => name.startsWith(`${kind}-tapit-`));
  if (utility === undefined) return undefined;
  const role = utility.slice(`${kind}-tapit-`.length);
  const value = root.style.getPropertyValue(
    `--tapit-${role === "accent-text" ? "accent-strong" : role}`,
  );
  if (value === "") throw new Error(`${utility} has no colour on this profile.`);
  return value;
}

describe("published demo profile paths", () => {
  beforeEach(() => {
    pathMocks.state = createDefaultDemoState();
    const published = pathMocks.state.profiles[0]?.published;
    if (published !== null && published !== undefined) {
      published.customization = {
        preset: "warm-studio",
        accent: "coral",
        typeScale: "comfortable",
        linkTreatment: "filled",
        contentOrder: "links-first",
        identityColors: {
          name: { kind: "preset", value: "jade" },
          bio: { kind: "preset", value: "coral" },
        },
        section: { kind: "about", body: "A published studio introduction." },
      };
      published.media = {
        heroHeight: 360,
        autoplay: false,
        background: {
          assetId: "demo-background" as Id<"profileMediaAssets">,
          altText: "Published demo backdrop",
          positionX: 40,
          positionY: 60,
          url: "data:image/png;base64,background",
        },
        slideshow: [
          {
            assetId: "demo-slide" as Id<"profileMediaAssets">,
            altText: "Published demo slide",
            url: "data:image/png;base64,slide",
          },
        ],
      };
    }
    pathMocks.recordLinkClick.mockReset();
    pathMocks.recordProfileView.mockReset();
  });

  it("renders the same complete published projection through direct and card resolvers", () => {
    const paths = (["direct", "card"] as const).map((path) => {
      const view = renderPublishedPath(path);
      const contact = screen
        .getByRole("navigation", { name: "Contact actions" })
        .querySelector('a[href="mailto:mara@example.test"]') as HTMLAnchorElement | null;
      if (contact === null) throw new Error("The published email action is missing.");
      const background = screen.getByRole("region", { name: "Profile hero" });
      const slide = screen.getByRole("img", { name: "Published demo slide" });
      const disclosure = screen.getByText("About").closest("summary");
      if (disclosure === null) throw new Error("The published disclosure is missing.");
      const marker = screen.getByRole("main");
      const projection = {
        contact: contact.getAttribute("href"),
        background: background.querySelector("p.sr-only")?.textContent,
        slide: slide.getAttribute("alt") ?? slide.getAttribute("aria-label"),
        className: marker.className,
        variables: marker.getAttribute("style"),
        pageColor: tokenColor(marker, "bg"),
        disclosure: disclosure.getAttribute("aria-expanded"),
      };
      view.unmount();
      return projection;
    });

    expect(paths[0]).toEqual(paths[1]);
    expect(paths[0]).toMatchObject({
      contact: "mailto:mara@example.test",
      background: "Published demo backdrop",
      slide: "Published demo slide",
      disclosure: "false",
      pageColor: "#fbf6ef",
    });
  });

  it("keeps an active unclaimed card unavailable when its owner is inactive", () => {
    const state = pathMocks.state;
    const card = state?.cards.find((candidate) => candidate.token === "active-unclaimed-card-demo");
    const profile = state?.profiles.find((candidate) => candidate.id === card?.profileId);
    const owner = state?.customers.find((customer) => customer.id === profile?.ownerId);
    if (!card || !profile || !owner)
      throw new Error("The active unclaimed card fixture is missing.");
    owner.status = "deleted";

    render(<CardResolverClient cardToken={card.token} />);

    expect(
      screen.getByRole("heading", { name: "This profile is currently unavailable" }),
    ).toBeVisible();
  });

  it("shows the unavailable page when a lost card opts out of return instructions", () => {
    const state = pathMocks.state;
    const card = state?.cards.find((candidate) => candidate.token === "mara-card-7f2q");
    if (!card) throw new Error("The demo card fixture is missing.");
    card.status = "lost";
    card.lostCardResolution = "inactive";

    render(<CardResolverClient cardToken={card.token} />);

    expect(
      screen.getByRole("heading", { name: "This profile is currently unavailable" }),
    ).toBeVisible();
  });

  it("does not record profile-link analytics for contact actions on either path", () => {
    for (const path of ["direct", "card"] as const) {
      const view = renderPublishedPath(path);
      pathMocks.recordLinkClick.mockClear();
      const contact = screen
        .getByRole("navigation", { name: "Contact actions" })
        .querySelector('a[href="mailto:mara@example.test"]') as HTMLAnchorElement | null;
      if (contact === null) throw new Error("The published email action is missing.");
      contact.addEventListener("click", (event) => event.preventDefault());
      contact.click();
      expect(pathMocks.recordLinkClick).not.toHaveBeenCalled();
      view.unmount();
    }
  });

  it("renders published identity colors identically through direct and active-card paths", () => {
    const state = pathMocks.state;
    if (state === undefined) throw new Error("The demo state is missing.");
    const profile = state.profiles[0];
    if (profile === undefined || profile.published === null) {
      throw new Error("The published demo profile fixture is missing.");
    }
    profile.published.media = undefined;

    const paths = (["direct", "card"] as const).map((path) => {
      const view = renderPublishedPath(path);
      const heading = screen.getByRole("heading", { name: "Mara Velasquez" });
      const bio = screen.getByText("Brand systems for independent teams.");
      const result = { heading: heading.getAttribute("style"), bio: bio.getAttribute("style") };
      view.unmount();
      return result;
    });

    expect(paths[0]).toEqual(paths[1]);
    expect(paths[0]).toEqual({
      heading: "color: rgb(60, 123, 105);",
      bio: "color: rgb(168, 68, 49);",
    });
  });

  it.each([
    [
      "moss",
      {
        page: "#e8f1eb",
        ink: "#17352b",
        surface: "#f7fbf8",
        accent: "#176b57",
        onAccent: "#ffffff",
      },
    ],
    [
      "night",
      {
        page: "#17211f",
        ink: "#f2f6f1",
        surface: "#22302b",
        accent: "#7bc2a9",
        onAccent: "#17211f",
      },
    ],
  ] as const)(
    "preserves the populated legacy %s profile through direct and card paths",
    (theme, colors) => {
      const markup = (["direct", "card"] as const).map((path) => {
        configureLegacyProfile(theme);
        const view = renderPublishedPath(path);
        const main = screen.getByRole("main");
        const link = screen.getByRole("link", { name: "LinkedIn" });
        const saveContact = screen.getByRole("button", { name: "Save contact" });

        expect(tokenColor(main, "bg")).toBe(colors.page);
        expect(tokenColor(main, "text")).toBe(colors.ink);
        expect(screen.getByRole("list", { name: "Profile links" })).toContainElement(link);
        expect(tokenColor(link, "bg")).toBe(colors.surface);
        expect(tokenColor(link, "text")).toBe(colors.ink);
        expect(link).not.toHaveClass("border");
        expect(saveContact).toBeVisible();
        expect(tokenColor(saveContact, "bg")).toBe(colors.accent);
        expect(tokenColor(saveContact, "text")).toBe(colors.onAccent);
        const contactActions = screen.getByRole("navigation", { name: "Contact actions" });
        expect(contactActions).toBeVisible();
        expect(contactActions.querySelector('a[href="mailto:mara@example.test"]')).not.toBeNull();

        const html = main.outerHTML.replace(/_r_[0-9a-z]+_/g, "generated-id");
        view.unmount();
        return html;
      });
      expect(markup[0]).toBe(markup[1]);
    },
  );

  it("tracks profile links, but not contact actions, on both paths", () => {
    for (const path of ["direct", "card"] as const) {
      const view = renderPublishedPath(path);
      pathMocks.recordLinkClick.mockClear();

      const booking = screen.getByRole("link", { name: "Book a conversation" });
      const ordinary = screen.getByRole("link", { name: "LinkedIn" });
      const contact = screen
        .getByRole("navigation", { name: "Contact actions" })
        .querySelector('a[href="mailto:mara@example.test"]');
      if (contact === null) throw new Error("The published email action is missing.");

      for (const link of [booking, ordinary, contact]) {
        link.addEventListener("click", (event) => event.preventDefault());
      }
      fireEvent.click(booking);
      fireEvent.click(ordinary);
      fireEvent.click(contact);

      const source = path === "direct" ? "direct" : "qr";
      expect(pathMocks.recordLinkClick).toHaveBeenCalledTimes(2);
      expect(pathMocks.recordLinkClick).toHaveBeenNthCalledWith(
        1,
        "booking",
        "profile-mara",
        source,
      );
      expect(pathMocks.recordLinkClick).toHaveBeenNthCalledWith(
        2,
        "linkedin",
        "profile-mara",
        source,
      );

      view.unmount();
    }
  });
});
