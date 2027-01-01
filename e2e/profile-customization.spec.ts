import { expect, test, type Locator, type Page } from "@playwright/test";

import { resetDemoHarness, signInAsCustomer } from "./support/demo-harness";

const PUBLIC_PATH = "/mara-velasquez";
const PUBLISHED = "Profile published. Your active card paths now show this version.";

const customizeTab = (page: Page, name: string) => page.getByRole("tab", { name, exact: true });
const option = (page: Page, group: string, name: string) =>
  page.getByRole("group", { name: group, exact: true }).getByRole("radio", { name, exact: true });
const previewProfile = (page: Page) =>
  page.getByTestId("profile-preview-device").locator(".tapit-profile-entry");
const publicProfile = (page: Page) => page.locator("main.tapit-profile-entry");

async function openCustomize(page: Page) {
  await page.goto("/app/customize");
  await expect(customizeTab(page, "Theme")).toBeVisible();
  // The development badge is not part of the product and sits over the bottom corner.
  await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
}

async function openCustomizeAsMara(page: Page) {
  await resetDemoHarness(page);
  await signInAsCustomer(page);
  await openCustomize(page);
}

async function publish(page: Page) {
  await page.getByRole("button", { name: "Publish changes" }).click();
  await expect(page.getByText(PUBLISHED)).toBeVisible();
}

/** Everything the customer can restyle, read from computed styles so preview scaling is ignored. */
async function readLook(profile: Locator) {
  return profile.evaluate((root) => {
    const pick = (element: Element | null | undefined, ...properties: string[]) => {
      if (!element) throw new Error("Expected the profile element to exist.");
      const style = getComputedStyle(element);
      return Object.fromEntries(
        properties.map((property) => [property, style.getPropertyValue(property)]),
      );
    };
    const heading = root.querySelector("h1, h2");
    const saveContact = Array.from(root.querySelectorAll("button")).find(
      (button) => button.textContent?.trim() === "Save contact" && button.checkVisibility(),
    );
    const banner = root.querySelector('[aria-label="Profile hero"] > [aria-hidden="true"]');
    return {
      page: pick(root, "background-color", "color", "font-family"),
      name: pick(heading, "color", "font-family", "font-size", "text-align"),
      bio: pick(heading?.parentElement?.querySelector("p > span"), "color", "font-family"),
      photo: pick(root.querySelector("img"), "border-radius", "width", "height"),
      banner: {
        ...pick(banner, "height", "background-color", "background-image"),
        tiles: Array.from(banner?.children ?? []).map((tile) => pick(tile, "background-color")),
      },
      link: pick(
        root.querySelector('ul[aria-label="Profile links"] a'),
        "background-color",
        "color",
        "border-radius",
        "box-shadow",
      ),
      saveContact: pick(saveContact, "background-color", "color", "border-radius"),
      contacts: Array.from(root.querySelectorAll('nav[aria-label="Contact actions"] a')).map(
        (link) => link.textContent?.trim(),
      ),
    };
  });
}

/** Column geometry in layout pixels, which a scaled preview does not change. */
async function readColumns(profile: Locator) {
  return profile.evaluate((root) => {
    const [header, content] = Array.from(root.querySelector("section")!.children) as HTMLElement[];
    const origin = root.querySelector("section")!.getBoundingClientRect();
    const scale = origin.width / root.querySelector("section")!.offsetWidth;
    const box = (element: HTMLElement) => {
      const rect = element.getBoundingClientRect();
      return {
        left: Math.round((rect.left - origin.left) / scale),
        top: Math.round((rect.top - origin.top) / scale),
        width: element.offsetWidth,
        height: element.offsetHeight,
      };
    };
    return { header: box(header!), content: box(content!) };
  });
}

async function expectNoHorizontalScroll(page: Page, width: number, where: string) {
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth), {
      message: `${where} at ${width}px`,
    })
    .toBeLessThanOrEqual(width);
}

test("every new style choice shows in the preview and on the published profile", async ({
  page,
}) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openCustomizeAsMara(page);
  const profile = previewProfile(page);
  const heading = profile.getByRole("heading", { name: "Mara Velasquez" });
  const link = profile.getByRole("link", { name: "LinkedIn" });
  const banner = profile.getByRole("region", { name: "Profile hero" }).locator("> div").first();

  await option(page, "Theme", "Lagoon").check();
  await expect(profile).toHaveCSS("background-color", "rgb(227, 241, 244)");
  await expect(heading).toHaveCSS("color", "rgb(16, 51, 61)");

  const violet = page.getByRole("button", { name: "Violet accent color" });
  await violet.click();
  await expect(violet).toHaveAttribute("aria-pressed", "true");
  await expect(profile.getByRole("button", { name: "Save contact" })).toHaveCSS(
    "background-color",
    "rgb(109, 79, 216)",
  );

  await customizeTab(page, "Style").click();
  await option(page, "Fonts", "Serif name").check();
  await expect(heading).toHaveCSS("font-family", /ui-serif/);
  await expect(profile).not.toHaveCSS("font-family", /ui-serif/);
  await option(page, "Links", "Solid").check();
  await expect(link).toHaveCSS("background-color", "rgb(109, 79, 216)");
  await option(page, "Corners", "Sharp").check();
  await expect(link).toHaveCSS("border-radius", "4px");
  await option(page, "Photo shape", "Rounded").check();
  await expect(profile.getByRole("img", { name: "Mara Velasquez profile" })).toHaveCSS(
    "border-radius",
    "28px",
  );

  await customizeTab(page, "Layout").click();
  await option(page, "Banner", "Gradient").check();
  await expect(banner).toHaveCSS(
    "background-image",
    /linear-gradient\(135deg, rgb\(109, 79, 216\)/,
  );
  await option(page, "Photo and name", "Left").check();
  await expect(heading).toHaveCSS("text-align", "left");

  const chosen = await readLook(profile);
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByText("Visitors still see the last published version.")).toBeVisible();

  await page.goto(PUBLIC_PATH);
  await expect(publicProfile(page)).toHaveCSS("background-color", "rgb(244, 246, 250)");

  await openCustomize(page);
  await expect(option(page, "Theme", "Lagoon")).toBeChecked();
  expect(await readLook(previewProfile(page))).toEqual(chosen);
  await publish(page);

  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(PUBLIC_PATH);
    await expect(page.getByRole("heading", { name: "Mara Velasquez" })).toBeVisible();
    expect(await readLook(publicProfile(page))).toEqual(chosen);
  }
});

test("the desktop preview matches the one-column public page", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openCustomizeAsMara(page);
  await customizeTab(page, "Layout").click();
  await option(page, "Photo and name", "Left").check();

  const previewSize = page.getByRole("group", { name: "Preview size" });
  await expect(previewSize.getByRole("button", { name: "Phone" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  const phonePreview = await readColumns(previewProfile(page));
  expect(phonePreview.content.top).toBeGreaterThanOrEqual(phonePreview.header.height);

  await previewSize.getByRole("button", { name: "Desktop" }).click();
  await expect(page.getByRole("group", { name: "Desktop web profile preview" })).toBeVisible();
  const desktopPreview = await readColumns(previewProfile(page));
  const desktopLook = await readLook(previewProfile(page));
  await publish(page);

  await page.goto(PUBLIC_PATH);
  await expect(page.getByRole("heading", { name: "Mara Velasquez" })).toBeVisible();
  const desktop = await readColumns(publicProfile(page));
  expect(desktop.content.left).toBe(desktop.header.left);
  expect(desktop.content.top).toBeGreaterThanOrEqual(desktop.header.height);
  expect(desktop.header.width).toBe(448);
  expect(desktop).toEqual(desktopPreview);
  expect(await readLook(publicProfile(page))).toEqual(desktopLook);

  await page.setViewportSize({ width: 390, height: 844 });
  const phone = await readColumns(publicProfile(page));
  expect(phone.content.left).toBe(phone.header.left);
  expect(phone.content.top).toBeGreaterThanOrEqual(phone.header.height);
  expect(phone.header.width).toBe(390);
});

test("profiles published before the new options keep their look", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await resetDemoHarness(page);
  await signInAsCustomer(page);
  // The demo only writes its state to storage after a first save.
  await page.getByLabel("Bio or role").fill("Saved before the new options.");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByText("Visitors still see the last published version.")).toBeVisible();

  // Expected values come from the renderer that shipped before the new options.
  const saved = [
    {
      theme: "moss",
      customization: {
        preset: "moss",
        accent: "coral",
        typeScale: "editorial",
        linkTreatment: "outlined",
        contentOrder: "links-first",
      },
      look: {
        page: { "background-color": "rgb(232, 241, 235)", color: "rgb(23, 53, 43)" },
        name: { color: "rgb(23, 53, 43)", "font-size": "40px" },
        bio: { color: "rgb(79, 109, 92)" },
        link: { "background-color": "rgb(247, 251, 248)", color: "rgb(23, 53, 43)" },
        saveContact: { "background-color": "rgba(0, 0, 0, 0)", color: "rgb(168, 68, 49)" },
      },
    },
    {
      theme: "paper",
      customization: {
        preset: "warm-studio",
        accent: "jade",
        typeScale: "comfortable",
        linkTreatment: "filled",
        contentOrder: "links-first",
      },
      look: {
        page: { "background-color": "rgb(251, 246, 239)", color: "rgb(44, 36, 32)" },
        name: { color: "rgb(44, 36, 32)", "font-size": "28px" },
        bio: { color: "rgb(116, 102, 93)" },
        link: { "background-color": "rgba(0, 0, 0, 0)", color: "rgb(46, 105, 88)" },
        saveContact: { "background-color": "rgb(62, 128, 109)", color: "rgb(255, 255, 255)" },
      },
    },
  ];

  for (const { theme, customization, look } of saved) {
    await page.evaluate(
      (old) => {
        const key = "tapit:demo-state:v1";
        const state = JSON.parse(window.localStorage.getItem(key) ?? "null");
        if (!state) throw new Error("Expected the demo state to be persisted.");
        const restyle = (profile: { id: string; draft: object; published: object }) =>
          profile.id === "profile-mara"
            ? {
                ...profile,
                theme: old.theme,
                draft: { ...profile.draft, ...old },
                published: { ...profile.published, ...old },
              }
            : profile;
        state.profiles = state.profiles.map(restyle);
        state.profile = restyle(state.profile);
        state.theme = old.theme;
        state.themes["profile-mara"] = old.theme;
        window.localStorage.setItem(key, JSON.stringify(state));
      },
      { theme, customization },
    );
    await page.goto(PUBLIC_PATH);
    await expect(page.getByRole("heading", { name: "Mara Velasquez" })).toBeVisible();
    const current = await readLook(publicProfile(page));
    expect(current).toMatchObject({
      ...look,
      name: {
        ...look.name,
        "text-align": "center",
        "font-family": expect.stringMatching(/ui-sans-serif/),
      },
      photo: { width: "104px", height: "104px" },
      banner: { height: "180px" },
      contacts: ["Email", "Phone", "Website"],
    });
    expect(current.banner.tiles).toHaveLength(3);
    expect(Number.parseFloat(current.photo["border-radius"]!)).toBeGreaterThanOrEqual(52);
    expect(current.link["border-radius"]).toBe("12px");

    await openCustomize(page);
    expect(await readLook(previewProfile(page))).toEqual(current);
  }
});

test("a customer without a card gets ready-made themes and media only", async ({ page }) => {
  await resetDemoHarness(page);
  await page.getByLabel("Email").fill("buyer@example.test");
  await page.getByLabel("Password", { exact: true }).fill("tapit-demo");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/app\/profile$/);
  await page
    .getByTestId("navigation-tour-coach-mark")
    .getByRole("button", { name: "Skip tour" })
    .click();
  await openCustomize(page);

  await expect(page.getByRole("tab")).toHaveText(["Theme", "Layout"]);
  const themes = page.getByRole("tabpanel", { name: "Theme" }).getByRole("radio");
  expect(
    await themes.evaluateAll((radios) => radios.map((radio) => radio.getAttribute("value"))),
  ).toEqual(["paper", "moss", "lagoon", "sandstone", "blush", "night", "midnight", "obsidian"]);
  await expect(page.getByRole("button", { name: /accent color|name color|bio/i })).toHaveCount(0);

  await option(page, "Theme", "Midnight").check();
  await expect(previewProfile(page)).toHaveCSS("background-color", "rgb(11, 23, 48)");

  await customizeTab(page, "Layout").click();
  const layout = page.getByRole("tabpanel", { name: "Layout" });
  await expect(layout.getByRole("radio")).toHaveCount(0);
  await expect(layout.getByText("Content order")).toHaveCount(0);
  await expect(layout.getByLabel("Upload background image")).toBeEnabled();
  await expect(layout.getByLabel("Upload slideshow images")).toBeDisabled();

  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByText("Draft saved")).toBeVisible();
  await openCustomize(page);
  await expect(option(page, "Theme", "Midnight")).toBeChecked();
  await page.goto("/app/customize?section=style");
  await expect(customizeTab(page, "Theme")).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("tab", { name: "Style" })).toHaveCount(0);
});

test("the phone preview stays on screen and never traps a control", async ({ page }) => {
  // Reduced motion turns off smooth scrolling, so positions are final as soon as they are read.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 390, height: 844 });
  await openCustomizeAsMara(page);
  await customizeTab(page, "Style").click();
  await option(page, "Links", "Solid").check();
  const frame = page.getByTestId("profile-preview-frame");
  const actions = page.getByRole("region", { name: "Draft actions" });
  await expect(actions).toBeVisible();

  const maxScroll = await page.evaluate(
    () => document.documentElement.scrollHeight - window.innerHeight,
  );
  expect(maxScroll).toBeGreaterThan(300);
  for (const fraction of [0.25, 0.5, 0.75, 1]) {
    await page.evaluate((top) => window.scrollTo(0, top), maxScroll * fraction);
    await expect(frame).toBeInViewport({ ratio: 1 });
  }

  for (const tab of ["Theme", "Style", "Layout"]) {
    await customizeTab(page, tab).click();
    const covered = await page.getByRole("tabpanel", { name: tab }).evaluate((panel) => {
      const preview = document.querySelector("#workspace-preview")!;
      const bar = document.querySelector('[aria-label="Draft actions"]')!;
      const isShown = (element: Element) => element.getClientRects().length > 0;
      return Array.from(panel.querySelectorAll<HTMLElement>("button, input, select, a[href]"))
        .filter((control) => isShown(control) && !control.matches(".sr-only, :disabled"))
        .filter((control) => {
          // Scroll the control to the middle of the gap a person can see and tap.
          const gapTop = preview.getBoundingClientRect().bottom;
          const middle = (gapTop + bar.getBoundingClientRect().top) / 2;
          const box = control.getBoundingClientRect();
          window.scrollBy(0, box.top + box.height / 2 - middle);
          const now = control.getBoundingClientRect();
          const hit = document.elementFromPoint(now.left + now.width / 2, now.top + now.height / 2);
          return hit === null || !(control.contains(hit) || hit.contains(control));
        })
        .map((control) => control.getAttribute("aria-label") ?? control.outerHTML.slice(0, 120));
    });
    expect(covered, `${tab} controls that cannot be reached`).toEqual([]);
  }
});

test("keyboard focus stays visible between the phone preview and the draft actions", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 390, height: 844 });
  await openCustomizeAsMara(page);
  await customizeTab(page, "Style").click();
  await option(page, "Links", "Solid").check();
  await expect(page.getByRole("region", { name: "Draft actions" })).toBeVisible();

  const hidden: string[] = [];
  await customizeTab(page, "Style").focus();
  for (const key of ["Tab", "Shift+Tab"]) {
    // Seven choice groups, so seven stops down and the same seven back up.
    for (let stop = 0; stop < 7; stop += 1) {
      await page.keyboard.press(key);
      const covered = await page.evaluate(() => {
        const focused = document.activeElement as HTMLInputElement;
        const box = (focused.closest("label") ?? focused).getBoundingClientRect();
        const preview = document.querySelector("#workspace-preview")!.getBoundingClientRect();
        const bar = document.querySelector('[aria-label="Draft actions"]')!.getBoundingClientRect();
        return box.bottom <= preview.bottom || box.top >= bar.top ? focused.value : null;
      });
      if (covered !== null) hidden.push(`${key}: ${covered}`);
    }
    if (key === "Tab") await page.keyboard.press("Tab");
  }
  expect(hidden, "Focused controls fully hidden behind the preview or draft actions").toEqual([]);
});

test("customize and public profiles never scroll sideways", async ({ page }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openCustomizeAsMara(page);
  const widths = [320, 390, 768, 1280, 1440];

  for (const width of widths) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto(PUBLIC_PATH);
    await expect(page.getByRole("heading", { name: "Mara Velasquez" })).toBeVisible();
    await expectNoHorizontalScroll(page, width, "Public profile");
  }

  await openCustomize(page);
  for (const width of widths) {
    await page.setViewportSize({ width, height: 844 });
    for (const tab of ["Theme", "Style", "Layout"]) {
      await customizeTab(page, tab).click();
      await expectNoHorizontalScroll(page, width, `${tab} tab`);
    }
    if (width < 1280) {
      const view = page.getByRole("group", { name: "Customize your profile view" });
      await view.getByRole("button", { name: "Preview" }).click();
      await page.getByRole("button", { name: "Desktop", exact: true }).click();
      await expectNoHorizontalScroll(page, width, "Desktop preview");
      await page.getByRole("button", { name: "Phone", exact: true }).click();
      await view.getByRole("button", { name: "Edit" }).click();
    } else {
      await page.getByRole("button", { name: "Desktop", exact: true }).click();
      await expectNoHorizontalScroll(page, width, "Desktop preview");
      await page.getByRole("button", { name: "Phone", exact: true }).click();
    }
  }
});

test("tabs, choices, and the color picker work with the keyboard alone", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openCustomizeAsMara(page);
  const profile = previewProfile(page);

  await customizeTab(page, "Theme").focus();
  await page.keyboard.press("ArrowRight");
  await expect(customizeTab(page, "Style")).toBeFocused();
  await expect(page.getByRole("tabpanel", { name: "Style" })).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(option(page, "Fonts", "Clean")).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(option(page, "Fonts", "Serif name")).toBeFocused();
  await expect(option(page, "Fonts", "Serif name")).toBeChecked();
  await expect(profile.getByRole("heading", { name: "Mara Velasquez" })).toHaveCSS(
    "font-family",
    /ui-serif/,
  );
  await page.keyboard.press("Shift+Tab");
  await expect(customizeTab(page, "Style")).toBeFocused();
  await page.keyboard.press("End");
  await expect(customizeTab(page, "Layout")).toBeFocused();
  await page.keyboard.press("Home");
  await expect(customizeTab(page, "Theme")).toBeFocused();

  await page.keyboard.press("Tab");
  await expect(option(page, "Theme", "Soft Precision (Paper)")).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(option(page, "Theme", "Moss")).toBeFocused();
  await expect(option(page, "Theme", "Moss")).toBeChecked();
  await expect(profile).toHaveCSS("background-color", "rgb(232, 241, 235)");

  const trigger = page.getByRole("button", { name: "Choose custom accent color" });
  for (let presses = 0; presses < 10; presses += 1) {
    await page.keyboard.press("Tab");
    if (await trigger.evaluate((button) => button === document.activeElement)) break;
  }
  await expect(trigger).toBeFocused();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Accent custom color picker" });
  const hex = dialog.getByLabel("Accent custom hex color");
  await expect(hex).toBeFocused();
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.type("#1d4ed8");
  await expect(profile.getByRole("button", { name: "Save contact" })).toHaveCSS(
    "background-color",
    "rgb(29, 78, 216)",
  );
  await page.keyboard.press("Shift+Tab");
  await expect(dialog.getByRole("slider", { name: "Accent value" })).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await expect(hex).not.toHaveValue("#1d4ed8");
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
});

test("long link labels, the color picker, and the Links preview fit narrow phones", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await signInAsCustomer(page);
  const expectNoSidewaysScroll = async () =>
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      320,
    );

  await page.goto("/app/customize");
  await page.getByRole("button", { name: "Choose custom accent color" }).click();
  await expect(page.getByRole("dialog", { name: "Accent custom color picker" })).toBeVisible();
  await expectNoSidewaysScroll();
  await page.keyboard.press("Escape");
  // The demo store is only written to local storage after a save.
  await page.getByRole("button", { name: "Coral accent color" }).click();
  await page.getByRole("button", { name: "Save draft", exact: true }).click();
  await expect(page.getByText(/Draft saved\./)).toBeVisible();

  await page.goto("/app/links");
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  await expect(page.getByTestId("profile-preview-device")).toBeVisible();
  await expectNoSidewaysScroll();

  await page.evaluate(() => {
    const key = "tapit:demo-state:v1";
    const state = JSON.parse(window.localStorage.getItem(key)!);
    const relabel = (profile: { id: string; published?: { links: { label: string }[] } }) => {
      if (profile.id === "profile-mara" && profile.published)
        profile.published.links[0]!.label = "Pneumonoultramicroscopicsilicovolcanoconiosis";
      return profile;
    };
    state.profile = relabel(state.profile);
    state.profiles = state.profiles.map(relabel);
    window.localStorage.setItem(key, JSON.stringify(state));
  });
  await page.goto("/mara-velasquez");
  await expect(page.getByText(/^Pneumono/)).toBeVisible();
  await expectNoSidewaysScroll();
});
