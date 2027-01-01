import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { LinkIcon } from "@/lib/domain";
import { PublicProfile } from "../../src/components/profile/PublicProfile";
import { projectPublicProfile } from "../../src/lib/domain";
import { createDefaultDemoState } from "../../src/lib/demo/fixtures";
import { getDemoState, resetDemoState } from "../../src/lib/demo/store";
import {
  DEFAULT_WARM_STUDIO_CUSTOMIZATION,
  type ProfileCustomization,
} from "../../src/lib/profile-customization";

const profile = createDefaultDemoState().profiles[0];
const projection = profile === undefined ? null : projectPublicProfile(profile);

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

describe("public profile preview behavior", () => {
  beforeEach(() => {
    localStorage.clear();
    resetDemoState();
  });

  it("does not record analytics when a preview link is clicked", () => {
    if (projection === null) throw new Error("The demo profile fixture is missing.");

    render(
      <PublicProfile
        preview
        profile={{
          ...projection,
          email: "mara@example.test",
          customization: DEFAULT_WARM_STUDIO_CUSTOMIZATION,
        }}
        profileId="profile-mara"
        trackClicks={false}
        trackView={false}
      />,
    );

    const before = JSON.stringify(getDemoState().analytics);
    fireEvent.click(screen.getByRole("link", { name: "Portfolio" }));
    const contactEmail = screen
      .getByRole("navigation", { name: "Contact actions" })
      .querySelector('a[href="mailto:mara@example.test"]');
    if (contactEmail === null) throw new Error("The contact email action is missing.");
    contactEmail.addEventListener("click", (event) => event.preventDefault());
    fireEvent.click(contactEmail);

    expect(JSON.stringify(getDemoState().analytics)).toBe(before);
  });

  it("falls back safely when a malformed persisted icon reaches the preview", () => {
    if (projection === null) throw new Error("The demo profile fixture is missing.");

    render(
      <PublicProfile
        preview
        profile={{
          ...projection,
          links: [
            {
              id: "malformed",
              label: "Malformed icon",
              destination: "https://example.com",
              enabled: true,
              icon: "constructor" as LinkIcon,
            },
          ],
        }}
        trackClicks={false}
        trackView={false}
      />,
    );

    expect(screen.getByRole("link", { name: "Malformed icon" })).toBeVisible();
  });

  it("renders the Warm Studio presentation from the public projection", () => {
    if (projection === null) throw new Error("The demo profile fixture is missing.");
    render(
      <PublicProfile
        profile={{
          ...projection,
          email: "hello@example.com",
          phone: "+1 555 0100",
          website: "https://example.com",
          customization: {
            preset: "warm-studio",
            accent: "coral",
            typeScale: "editorial",
            linkTreatment: "outlined",
            contentOrder: "section-first",
            identityColors: {
              name: { kind: "preset", value: "jade" },
              bio: { kind: "preset", value: "coral" },
            },
            section: { kind: "about", body: "A short studio introduction." },
          },
        }}
        profileUrl="/mara-velasquez"
        trackClicks={false}
        trackView={false}
      />,
    );

    expect(
      screen
        .getByRole("navigation", { name: "Contact actions" })
        .querySelector('a[href="mailto:hello@example.com"]'),
    ).toHaveAttribute("href", "mailto:hello@example.com");
    expect(
      screen
        .getByRole("navigation", { name: "Contact actions" })
        .querySelector('a[href="tel:+1 555 0100"]'),
    ).toHaveAttribute("href", "tel:+1 555 0100");
    expect(
      screen
        .getByRole("navigation", { name: "Contact actions" })
        .querySelector('a[href="https://example.com"]'),
    ).toHaveAttribute("href", "https://example.com");
    const link = screen.getByRole("link", { name: "LinkedIn" });
    expect(tokenColor(link, "bg")).toBeUndefined();
    expect(tokenColor(link, "text")).toBe("#a84431");
    expect(link).not.toHaveClass("border");
    // Jade is darkened slightly so it stays readable on the Warm Studio page.
    expect(screen.getByRole("heading", { name: projection.name })).toHaveStyle({
      color: "#3c7b69",
    });
    expect(screen.getByText("Brand systems for independent teams.")).toHaveStyle({
      color: "#a84431",
    });
    const summary = screen.getByText("About").closest("summary");
    if (summary === null) throw new Error("The About disclosure summary is missing.");
    expect(summary).toHaveAttribute("aria-expanded", "false");
    const disclosure = summary.parentElement;
    if (disclosure === null) throw new Error("The About disclosure is missing.");
    (disclosure as HTMLDetailsElement).open = true;
    fireEvent(disclosure, new Event("toggle", { bubbles: true }));
    expect(summary).toHaveAttribute("aria-expanded", "true");
  });

  it("applies saved layout and identity settings over a Night palette", () => {
    if (projection === null) throw new Error("The demo profile fixture is missing.");
    render(
      <PublicProfile
        preview
        profile={{
          ...projection,
          theme: "night",
          customization: {
            ...DEFAULT_WARM_STUDIO_CUSTOMIZATION,
            preset: "night",
            typeScale: "editorial",
            linkTreatment: "outlined",
            identityColors: { name: { kind: "custom", hex: "#ffffff" } },
          },
        }}
        trackClicks={false}
        trackView={false}
      />,
    );

    expect(screen.getByRole("heading", { name: projection.name })).toHaveClass("text-2xl");
    expect(screen.getByRole("heading", { name: projection.name })).toHaveStyle({
      color: "#ffffff",
    });
    const saveContact = screen.getByRole("button", { name: "Save contact" });
    expect(tokenColor(saveContact, "bg")).toBeUndefined();
    expect(tokenColor(saveContact, "text")).toBe("#a0dbc5");
    expect(saveContact).not.toHaveClass("border");
  });

  it("keeps Warm Studio while an About or Services section is still empty", () => {
    if (projection === null) throw new Error("The demo profile fixture is missing.");
    render(
      <PublicProfile
        profile={{
          ...projection,
          customization: {
            preset: "warm-studio",
            accent: "coral",
            typeScale: "comfortable",
            linkTreatment: "filled",
            contentOrder: "links-first",
            section: { kind: "about", body: "" },
          },
        }}
        profileUrl="/mara-velasquez"
        trackClicks={false}
        trackView={false}
      />,
    );

    expect(tokenColor(screen.getByRole("main"), "bg")).toBe("#fbf6ef");
    expect(screen.queryByText("About")).not.toBeInTheDocument();
  });

  it("lets the browser select a published image variant by rendered size", () => {
    if (projection === null) throw new Error("The demo profile fixture is missing.");
    render(
      <PublicProfile
        profile={{
          ...projection,
          imageUrl: "https://images.example/large.png",
          imageSrcSet:
            "https://images.example/small.png 192w, https://images.example/large.png 384w",
        }}
        trackClicks={false}
        trackView={false}
      />,
    );

    const image = screen.getByRole("img", { name: `${projection.name} profile` });
    expect(image).toHaveAttribute(
      "srcset",
      "https://images.example/small.png 192w, https://images.example/large.png 384w",
    );
    expect(image).toHaveAttribute("sizes", "104px");
    expect(image).toHaveAttribute("src", "https://images.example/large.png");
  });

  it("keeps the Warm Studio background and bounds the hero", () => {
    if (projection === null) throw new Error("The demo profile fixture is missing.");
    render(
      <PublicProfile
        profile={{
          ...projection,
          email: "mara@example.test",
          media: {
            heroHeight: 999,
            autoplay: false,
            background: {
              src: "https://images.example/hero.jpg",
              alt: "A warm studio wall",
              positionX: 25,
              positionY: 75,
            },
            slideshow: [],
          },
          customization: {
            preset: "warm-studio",
            accent: "coral",
            typeScale: "comfortable",
            linkTreatment: "filled",
            contentOrder: "links-first",
            identityColors: {
              name: { kind: "preset", value: "jade" },
              bio: { kind: "preset", value: "coral" },
            },
          },
        }}
        profileUrl="/mara-velasquez"
        trackClicks={false}
        trackView={false}
      />,
    );

    const hero = screen.getByRole("region", { name: "Profile hero" });
    expect(hero).toHaveAttribute("data-hero-height", "520");
    expect(hero).not.toHaveClass("bg-[#fffdf9]", "overflow-hidden");
    expect(hero).not.toHaveStyle({ backgroundColor: "#fffdf9" });
    expect(hero).toHaveTextContent("A warm studio wall");
    expect(hero).toContainElement(screen.getByRole("heading", { name: projection.name }));
    expect(screen.getByRole("heading", { name: projection.name })).toHaveStyle({
      color: "#3c7b69",
    });
    expect(screen.getByRole("heading", { name: projection.name })).not.toHaveClass("text-white");
    expect(screen.getByText("Brand systems for independent teams.")).toHaveStyle({
      color: "#a84431",
    });
    const surface = hero.querySelector("div");
    expect(surface).toHaveStyle({
      backgroundImage: 'url("https://images.example/hero.jpg")',
      backgroundPosition: "25% 75%",
    });
    expect(screen.queryByRole("region", { name: "Profile slideshow" })).not.toBeInTheDocument();
  });

  it("keeps identity and contact together above the ordered content rows", () => {
    if (projection === null) throw new Error("The demo profile fixture is missing.");
    render(
      <PublicProfile
        profile={{
          ...projection,
          media: {
            heroHeight: 320,
            autoplay: false,
            background: {
              src: "https://images.example/hero.jpg",
              alt: "A warm studio wall",
              positionX: 50,
              positionY: 50,
            },
            slideshow: [{ src: "https://images.example/slide.jpg", alt: "A studio detail" }],
          },
          customization: DEFAULT_WARM_STUDIO_CUSTOMIZATION,
        }}
        profileUrl="/mara-velasquez"
        trackClicks={false}
        trackView={false}
      />,
    );

    const identity = screen.getByRole("heading", { name: projection.name });
    const hero = screen.getByRole("region", { name: "Profile hero" });
    const slideshow = screen.getByRole("region", { name: "Profile slideshow" });
    const contact = screen.getByRole("navigation", { name: "Contact actions" });
    expect(hero).toContainElement(identity);
    expect(hero).toContainElement(contact);
    expect(hero.compareDocumentPosition(slideshow) & Node.DOCUMENT_POSITION_FOLLOWING).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    expect(contact.compareDocumentPosition(slideshow) & Node.DOCUMENT_POSITION_FOLLOWING).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
  });

  it("keeps identity above the slideshow when no background is configured", () => {
    if (projection === null) throw new Error("The demo profile fixture is missing.");
    render(
      <PublicProfile
        profile={{
          ...projection,
          media: {
            heroHeight: 320,
            autoplay: false,
            slideshow: [{ src: "https://images.example/slide.jpg", alt: "A studio detail" }],
          },
          customization: {
            preset: "warm-studio",
            accent: "coral",
            typeScale: "comfortable",
            linkTreatment: "filled",
            contentOrder: "links-first",
          },
        }}
        profileUrl="/mara-velasquez"
        trackClicks={false}
        trackView={false}
      />,
    );

    const heading = screen.getByRole("heading", { name: projection.name });
    const slideshow = screen.getByRole("region", { name: "Profile slideshow" });
    expect(heading.compareDocumentPosition(slideshow) & Node.DOCUMENT_POSITION_FOLLOWING).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    const hero = screen.getByRole("region", { name: "Profile hero" });
    expect(hero).toContainElement(heading);
    expect(hero).not.toContainElement(slideshow);
    expect(hero).not.toHaveAttribute("data-hero-height");
    expect(hero.innerHTML).not.toContain("url(");
  });

  it("keeps the integrated identity inside the full surface and honors phone sizing", () => {
    if (projection === null) throw new Error("The demo profile fixture is missing.");
    render(
      <PublicProfile
        preview
        profile={{
          ...projection,
          name: "A very long profile name that stays readable",
          bio: "A longer introduction that must remain visible below the image.",
          media: {
            heroHeight: 220,
            autoplay: false,
            background: {
              src: "https://images.example/hero.jpg",
              alt: "A warm studio wall",
              positionX: 50,
              positionY: 50,
            },
            slideshow: [],
          },
          customization: {
            preset: "warm-studio",
            accent: "coral",
            typeScale: "comfortable",
            linkTreatment: "filled",
            contentOrder: "links-first",
          },
        }}
        profileUrl="/mara-velasquez"
        trackClicks={false}
        trackView={false}
      />,
    );

    const hero = screen.getByRole("region", { name: "Profile hero" });
    const heading = screen.getByRole("heading", {
      name: "A very long profile name that stays readable",
    });
    expect(hero).toContainElement(heading);
    expect(hero).toHaveAttribute("data-hero-height", "220");
    expect(heading).toHaveClass("text-xl");
    expect(heading).not.toHaveClass("sm:text-2xl");
  });

  it("renders projected media for a legacy themed profile", () => {
    if (projection === null) throw new Error("The demo profile fixture is missing.");
    render(
      <PublicProfile
        profile={{
          ...projection,
          theme: "night",
          customization: undefined,
          media: {
            heroHeight: 320,
            autoplay: false,
            background: {
              src: "https://images.example/legacy-hero.jpg",
              alt: "A legacy profile hero",
              positionX: 50,
              positionY: 50,
            },
            slideshow: [{ src: "https://images.example/legacy-slide.jpg", alt: "Legacy slide" }],
          },
        }}
        profileUrl="/mara-velasquez"
        trackClicks={false}
        trackView={false}
      />,
    );

    expect(screen.getByRole("region", { name: "Profile hero" })).toBeVisible();
    expect(screen.getByRole("region", { name: "Profile slideshow" })).toBeVisible();
    expect(tokenColor(screen.getByRole("main"), "bg")).toBe("#17211f");
  });

  it("integrates identity into a themed profile background", () => {
    if (projection === null) throw new Error("The demo profile fixture is missing.");
    render(
      <PublicProfile
        profile={{
          ...projection,
          theme: "night",
          customization: undefined,
          media: {
            heroHeight: 320,
            autoplay: false,
            background: {
              src: "https://images.example/legacy-hero.jpg",
              alt: "A legacy profile hero",
              positionX: 50,
              positionY: 50,
            },
            slideshow: [{ src: "https://images.example/legacy-slide.jpg", alt: "Legacy slide" }],
          },
        }}
        profileUrl="/mara-velasquez"
        trackClicks={false}
        trackView={false}
      />,
    );

    const hero = screen.getByRole("region", { name: "Profile hero" });
    const slideshow = screen.getByRole("region", { name: "Profile slideshow" });
    const heading = screen.getByRole("heading", { name: projection.name });
    expect(hero.compareDocumentPosition(slideshow) & Node.DOCUMENT_POSITION_FOLLOWING).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    expect(hero).toContainElement(heading);
    expect(heading).not.toHaveClass("text-white");
  });

  // Name sizes: text-lg is 20px, text-xl is 28px, text-2xl is 40px.
  it.each([
    ["compact", "jade", "text-lg", "#e1f0ea", "#2e6958"],
    ["editorial", "ink", "text-2xl", "#e6e3df", "#2c2420"],
    ["comfortable", "coral", "text-xl", "#f5e7e1", "#a84431"],
  ] as const)(
    "applies the %s type scale and finite %s accent in preview",
    (typeScale, accent, headingClass, accentSoft, accentText) => {
      if (projection === null) throw new Error("The demo profile fixture is missing.");
      render(
        <PublicProfile
          preview
          profile={{
            ...projection,
            imageUrl: undefined,
            customization: {
              preset: "warm-studio",
              accent,
              typeScale,
              linkTreatment: "filled",
              contentOrder: "links-first",
            },
          }}
          profileUrl="/mara-velasquez"
          trackClicks={false}
          trackView={false}
        />,
      );

      expect(screen.getByRole("heading", { name: "Mara Velasquez" })).toHaveClass(headingClass);
      expect(tokenColor(screen.getByText("M"), "bg")).toBe(accentSoft);
      expect(tokenColor(screen.getByText("M"), "text")).toBe(accentText);
      const link = screen.getByRole("link", { name: "Portfolio" });
      expect(tokenColor(link, "bg")).toBeUndefined();
      expect(tokenColor(link, "text")).toBe(accentText);
      expect(link).not.toHaveClass("border");
    },
  );

  it("omits an empty contact strip and preserves the legacy theme", () => {
    if (projection === null) throw new Error("The demo profile fixture is missing.");
    render(
      <PublicProfile
        profile={{
          ...projection,
          email: undefined,
          phone: undefined,
          website: undefined,
          customization: undefined,
          theme: "night",
        }}
        profileUrl="/mara-velasquez"
        trackClicks={false}
        trackView={false}
      />,
    );
    expect(screen.queryByRole("navigation", { name: "Contact actions" })).not.toBeInTheDocument();
    expect(tokenColor(screen.getByRole("main"), "bg")).toBe("#17211f");
    expect(screen.getByRole("heading", { name: "Mara Velasquez" })).toHaveClass("text-xl");
  });

  it("keeps automatic contact actions available on a populated legacy theme", () => {
    if (projection === null) throw new Error("The demo profile fixture is missing.");
    render(
      <PublicProfile
        profile={{ ...projection, customization: undefined, theme: "night" }}
        profileUrl="/mara-velasquez"
        trackClicks={false}
        trackView={false}
      />,
    );

    const contacts = screen.getByRole("navigation", { name: "Contact actions" });
    expect(contacts).toBeInTheDocument();
    expect(within(contacts).getByRole("link", { name: "Email" })).toHaveAttribute(
      "href",
      "mailto:mara@example.test",
    );
    expect(within(contacts).getByRole("link", { name: "Phone" })).toHaveAttribute(
      "href",
      "tel:+63 917 555 0184",
    );
    expect(screen.getByRole("link", { name: "Portfolio" })).toBeVisible();
    expect(tokenColor(screen.getByRole("main"), "bg")).toBe("#17211f");
  });

  it("keeps links borderless while the Save contact button uses its filled treatment", () => {
    if (projection === null) throw new Error("The demo profile fixture is missing.");
    render(
      <PublicProfile
        profile={{
          ...projection,
          customization: {
            preset: "warm-studio",
            accent: "coral",
            typeScale: "comfortable",
            linkTreatment: "filled",
            contentOrder: "links-first",
          },
        }}
        profileUrl="/mara-velasquez"
        trackClicks={false}
        trackView={false}
      />,
    );

    const link = screen.getByRole("link", { name: "Portfolio" });
    expect(tokenColor(link, "bg")).toBeUndefined();
    expect(tokenColor(link, "text")).toBe("#a84431");
    expect(link).not.toHaveClass("border");
    const saveContact = screen.getByRole("button", { name: "Save contact" });
    expect(tokenColor(saveContact, "bg")).toBe("#a84431");
    expect(tokenColor(saveContact, "text")).toBe("#ffffff");
  });

  it("treats malformed customization as legacy and does not render its section", () => {
    if (projection === null) throw new Error("The demo profile fixture is missing.");
    render(
      <PublicProfile
        profile={{
          ...projection,
          customization: {
            ...projection.customization,
            preset: "invalid",
            section: { kind: "services", body: "", items: ["not-a-safe-item"] },
          } as never,
          theme: "night",
        }}
        profileUrl="/mara-velasquez"
        trackClicks={false}
        trackView={false}
      />,
    );
    expect(screen.queryByText("Services")).not.toBeInTheDocument();
    expect(tokenColor(screen.getByRole("main"), "bg")).toBe("#17211f");
  });

  it("exports validated phone contact data while omitting unsafe email and website values", async () => {
    if (projection === null) throw new Error("The demo profile fixture is missing.");
    const createObjectURL = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:test");
    const revokeObjectURL = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined);
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => undefined);
    const blob = vi.spyOn(globalThis, "Blob");
    render(
      <PublicProfile
        profile={{
          ...projection,
          email: "javascript:alert(1)",
          website: "javascript:alert(2)",
          phone: "+63 917 555 0184",
          imageUrl: undefined,
          customization: { ...projection.customization! },
        }}
        profileUrl="/mara-velasquez"
        trackClicks={false}
        trackView={false}
      />,
    );
    expect(screen.getByRole("button", { name: "Save contact" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Save contact" }));
    await waitFor(() =>
      expect(blob).toHaveBeenCalledWith(
        [expect.stringContaining("TEL;TYPE=VOICE:+63 917 555 0184")],
        {
          type: "text/vcard;charset=utf-8",
        },
      ),
    );
    expect(String(blob.mock.calls[0]?.[0])).not.toContain("javascript:");
    expect(createObjectURL).toHaveBeenCalled();
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:test");
    click.mockRestore();
    blob.mockRestore();
    createObjectURL.mockRestore();
    revokeObjectURL.mockRestore();
  });

  it("does not offer an empty legacy vCard for unsafe contact values", () => {
    if (projection === null) throw new Error("The demo profile fixture is missing.");
    render(
      <PublicProfile
        profile={{
          ...projection,
          email: "javascript:alert(1)",
          website: "javascript:alert(2)",
          phone: undefined,
          imageUrl: undefined,
          links: [],
          customization: undefined,
        }}
        profileUrl="/mara-velasquez"
        trackClicks={false}
        trackView={false}
      />,
    );

    expect(screen.queryByRole("button", { name: "Save contact" })).not.toBeInTheDocument();
  });

  it("offers a vCard for a phone-only customized profile", () => {
    if (projection === null) throw new Error("The demo profile fixture is missing.");
    render(
      <PublicProfile
        profile={{
          ...projection,
          email: undefined,
          website: undefined,
          phone: "+63 917 555 0184",
          customization: { ...projection.customization! },
        }}
        profileUrl="/mara-velasquez"
        trackClicks={false}
        trackView={false}
      />,
    );

    expect(screen.getByRole("button", { name: "Save contact" })).toBeVisible();
  });

  it("offers a phone-only vCard for a legacy profile", async () => {
    if (projection === null) throw new Error("The demo profile fixture is missing.");
    const blob = vi.spyOn(globalThis, "Blob");
    render(
      <PublicProfile
        profile={{
          ...projection,
          email: undefined,
          website: undefined,
          phone: "+63 917 555 0184",
          imageUrl: undefined,
          customization: undefined,
        }}
        profileUrl="/mara-velasquez"
        trackClicks={false}
        trackView={false}
      />,
    );

    expect(screen.getByRole("button", { name: "Save contact" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Save contact" }));
    await waitFor(() =>
      expect(blob).toHaveBeenCalledWith(
        [expect.stringContaining("TEL;TYPE=VOICE:+63 917 555 0184")],
        {
          type: "text/vcard;charset=utf-8",
        },
      ),
    );
    blob.mockRestore();
  });
});

describe("public profile style options", () => {
  const background = {
    src: "https://images.example/hero.jpg",
    alt: "A studio wall",
    positionX: 50,
    positionY: 50,
  };

  function renderStyled(
    patch: Partial<ProfileCustomization> = {},
    overrides: Partial<NonNullable<typeof projection>> = {},
    preview = false,
  ) {
    if (projection === null) throw new Error("The demo profile fixture is missing.");
    return render(
      <PublicProfile
        preview={preview}
        profile={{
          ...projection,
          theme: "moss",
          customization: { ...DEFAULT_WARM_STUDIO_CUSTOMIZATION, preset: "moss", ...patch },
          ...overrides,
        }}
        trackClicks={false}
        trackView={false}
      />,
    );
  }

  /** Markup with only the documented preview differences removed. */
  function comparableMarkup(preview: boolean, ...args: Parameters<typeof renderStyled>) {
    const view = renderStyled(args[0], args[1], preview);
    const root = view.container.firstElementChild as HTMLElement;
    expect(root.tagName).toBe(preview ? "DIV" : "MAIN");
    const heading = screen.getByRole("heading", { name: projection!.name });
    expect(heading.tagName).toBe(preview ? "H2" : "H1");
    const footerLink = screen.getByRole("link", { name: "Made with Tapit" });
    expect(footerLink.getAttribute("target")).toBe(preview ? "_blank" : null);
    footerLink.removeAttribute("target");
    footerLink.removeAttribute("rel");
    for (const element of [root, ...root.querySelectorAll("*")]) {
      element.classList.remove("flex", "w-full", "grow", "flex-col", "min-h-[100dvh]");
    }
    const result = {
      attributes: Object.fromEntries([...root.attributes].map(({ name, value }) => [name, value])),
      markup: root.innerHTML
        .replace(/<(\/?)h[12]\b/g, "<$1heading")
        .replace(/_r_[0-9a-z]+_/g, "generated-id"),
    };
    view.unmount();
    return result;
  }

  it.each<[string, Partial<ProfileCustomization>, Partial<NonNullable<typeof projection>>]>([
    ["a default theme", {}, {}],
    ["a legacy profile", {}, { customization: undefined, theme: "night" }],
    [
      "a fully styled profile",
      {
        accentColor: "#ffe600",
        avatarShape: "square",
        bannerStyle: "gradient",
        cornerStyle: "round",
        fontPairing: "serif",
        headerAlign: "left",
        linkStyle: "outline",
        section: { kind: "services", body: "What we do.", items: ["Identity"] },
      },
      {},
    ],
    [
      "a profile with a background and slideshow",
      { preset: "warm-studio" },
      {
        theme: "paper",
        media: {
          heroHeight: 320,
          autoplay: false,
          background,
          slideshow: [{ src: "https://images.example/slide.jpg", alt: "A studio detail" }],
        },
      },
    ],
  ])("renders %s the same in the preview and on the live page", (_, patch, overrides) => {
    const live = comparableMarkup(false, patch, overrides);
    expect(live.attributes.style).toContain("--tapit-accent");
    expect(comparableMarkup(true, patch, overrides)).toEqual(live);
  });

  it.each([
    ["card", "#f7fbf8", "#17352b", "#dcece2"],
    ["tint", "#dcece2", "#17352b", "#f7fbf8"],
    ["solid", "#176b57", "#ffffff", undefined],
    ["outline", undefined, "#105543", "#dcece2"],
    ["plain", undefined, "#105543", "#dcece2"],
  ] as const)("renders the %s link style", (linkStyle, fill, text, iconTile) => {
    renderStyled({ linkStyle });
    const links = within(screen.getByRole("list", { name: "Profile links" })).getAllByRole("link");
    expect(links).toHaveLength(projection!.links.length);
    for (const link of links) {
      expect(tokenColor(link, "bg")).toBe(fill);
      expect(tokenColor(link, "text")).toBe(text);
      expect(tokenColor(link.querySelector("svg")?.parentElement, "bg")).toBe(iconTile);
      expect(link.classList.contains("tapit-profile-outline")).toBe(linkStyle === "outline");
    }
    const saveContact = screen.getByRole("button", { name: "Save contact" });
    expect(tokenColor(saveContact, "bg")).toBe("#176b57");
  });

  it.each(["tiles", "gradient", "solid", "none"] as const)(
    "renders the %s banner behind the identity",
    (bannerStyle) => {
      renderStyled({ bannerStyle });
      const hero = screen.getByRole("region", { name: "Profile hero" });
      expect(hero).toContainElement(screen.getByRole("heading", { name: projection!.name }));
      const banner = hero.firstElementChild as HTMLElement;
      expect(banner).toHaveAttribute("aria-hidden", "true");
      expect(banner.children).toHaveLength(bannerStyle === "tiles" ? 3 : 0);
      for (const tile of banner.children) {
        expect((tile as HTMLElement).style.backgroundColor).not.toBe("");
      }
      expect(banner.style.backgroundImage.startsWith("linear-gradient(")).toBe(
        bannerStyle === "gradient",
      );
      expect(banner.style.backgroundColor).toBe(bannerStyle === "solid" ? "rgb(23, 107, 87)" : "");
    },
  );

  it.each([
    ["circle", "9999px"],
    ["rounded", "28px"],
    ["square", "4px"],
  ] as const)("renders a %s photo and initial", (avatarShape, borderRadius) => {
    const view = renderStyled({ avatarShape }, { imageUrl: "https://images.example/me.png" });
    expect(screen.getByRole("img", { name: `${projection!.name} profile` })).toHaveStyle({
      borderRadius,
    });
    view.unmount();
    renderStyled({ avatarShape }, { imageUrl: undefined });
    expect(screen.getByText("M")).toHaveStyle({ borderRadius });
  });

  it.each([
    ["center", ["items-center", "text-center"], "justify-center"],
    ["left", ["items-start", "text-left"], "justify-start"],
  ] as const)("aligns the header %s", (headerAlign, identityClasses, contactClass) => {
    renderStyled({ headerAlign });
    const identity = screen.getByRole("heading", { name: projection!.name }).parentElement
      ?.parentElement;
    expect(identity).toHaveClass(...identityClasses);
    expect(screen.getByRole("navigation", { name: "Contact actions" })).toHaveClass(contactClass);
  });

  it.each([
    ["a banner", undefined],
    ["a background image", { heroHeight: 320, autoplay: false, background, slideshow: [] }],
  ])("places Save contact after the links with %s", (_, media) => {
    renderStyled({}, { media });
    const saveContact = screen.getByRole("button", { name: "Save contact" });
    expect(screen.getByRole("region", { name: "Profile hero" })).not.toContainElement(saveContact);
    expect(
      screen.getByRole("list", { name: "Profile links" }).compareDocumentPosition(saveContact) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });
});
