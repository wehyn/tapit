import { expect, test } from "@playwright/test";

import { resetDemoHarness } from "./support/demo-harness";

async function addGuidedSignupLink(
  page: import("@playwright/test").Page,
  label: string,
  destination: string,
) {
  await page.getByRole("button", { name: "Add link", exact: true }).first().click();
  await page.getByRole("button", { name: "Website or link" }).click();
  await page.getByLabel("Label", { exact: true }).fill(label);
  await page.getByLabel("Web address").fill(destination);
  await page.getByRole("dialog").getByRole("button", { name: "Add link" }).click();
}

test("authentication and setup screens fit narrow mobile and desktop widths", async ({ page }) => {
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 900 });

    await page.goto("/login");
    await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Privacy", exact: true })).toHaveAttribute(
      "href",
      "/privacy",
    );
    await expect(page.getByRole("link", { name: "Terms", exact: true })).toHaveAttribute(
      "href",
      "/terms",
    );
    await expect(page.getByRole("navigation", { name: "Customer navigation" })).toHaveCount(0);
    await expect(page.getByRole("navigation", { name: "Administrator navigation" })).toHaveCount(0);
    await expect(page.getByLabel("Email")).toBeVisible();
    const signInButton = page.getByRole("button", { name: "Sign in", exact: true });
    await expect(signInButton).toBeVisible();
    expect((await signInButton.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
    if (width === 320) {
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      await expect(
        page.getByRole("alert").filter({ hasText: "Enter a valid email address." }),
      ).toBeVisible();
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );

    await page.goto("/login?mode=signup");
    await expect(page.getByRole("heading", { name: "Create your Tapit profile" })).toBeVisible();
    await expect(page.getByLabel("Display name")).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Create your profile", exact: true }),
    ).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );

    await page.goto("/setup/demo-setup-token");
    await expect(page.getByRole("heading", { name: "Choose a password" })).toBeVisible();
    await expect(page.getByLabel("Password", { exact: true })).toBeVisible();
    await expect(page.getByLabel("Confirm password", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Set password", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Set password", exact: true }).click();
    await expect(
      page.getByRole("alert").filter({ hasText: "Password must be at least 8 characters." }),
    ).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
  }
});

test("customer signup starts from the public login page", async ({ page }) => {
  test.setTimeout(90_000);
  await resetDemoHarness(page);
  await page.goto("/login?mode=signup");

  await expect(page.getByRole("heading", { name: /create your tapit profile/i })).toBeVisible();
  await expect(
    page.getByRole("button", { name: "New to Tapit? Create your profile" }),
  ).toBeVisible();
  await expect(page.getByLabel("Display name")).toHaveAttribute("id", "signup-name");
  await expect(page.getByLabel("Website", { exact: true })).toBeVisible();
  await expect(page.getByLabel("Bio (optional)")).toBeVisible();
  const signupFieldOrder = await page.evaluate(() => {
    const displayName = document.querySelector("#signup-name");
    const website = document.querySelector("#signup-website");
    const bio = document.querySelector("#signup-bio");
    if (!displayName || !website || !bio) {
      throw new Error("Expected Display name, Website, and Bio onboarding inputs.");
    }
    return displayName.compareDocumentPosition(website) & Node.DOCUMENT_POSITION_FOLLOWING
      ? website.compareDocumentPosition(bio) & Node.DOCUMENT_POSITION_FOLLOWING
      : false;
  });
  expect(signupFieldOrder).toBeTruthy();
  await expect(page.getByLabel("Profile link")).toHaveAttribute("id", "signup-slug");
  await expect(page.getByLabel("Email")).toHaveAttribute("id", "signup-email");
  await expect(page.getByLabel("Password", { exact: true })).toHaveAttribute(
    "id",
    "signup-password",
  );
  await expect(page.getByLabel("Confirm password", { exact: true })).toHaveAttribute(
    "id",
    "signup-confirmation",
  );

  await page.getByLabel("Display name").fill("New Tapit Customer");
  await page.getByLabel("Website", { exact: true }).fill("https://new-tapit.example.test");
  await page.getByLabel("Bio (optional)").fill("A new customer bio");
  await page.getByLabel("Profile link").fill("login");
  await page.getByLabel("Email").fill("new-tapit-customer@example.test");
  await page.getByLabel("Password", { exact: true }).fill("tapit-signup");
  await page.getByLabel("Confirm password", { exact: true }).fill("tapit-signup");
  await page.getByRole("button", { name: "Create your profile", exact: true }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "That profile slug is reserved." }),
  ).toBeVisible();

  await page.getByLabel("Profile link").fill("new-tapit-customer");
  await page.getByRole("button", { name: "Create your profile", exact: true }).click();
  await expect(page).toHaveURL(/\/app\/profile$/);
  const requirementsDialog = page.getByRole("dialog", { name: "Before you publish" });
  const navigationTour = page.getByTestId("navigation-tour-coach-mark");
  await expect(requirementsDialog).toHaveCount(0);
  await expect(page.getByRole("dialog", { name: /profile created/i })).toHaveCount(0);
  await expect(navigationTour).toBeVisible();
  await expect(navigationTour).toContainText("Step 1 of 5");
  await navigationTour.getByRole("button", { name: "Skip tour", exact: true }).click();
  await expect(navigationTour).toHaveCount(0);
  const customerNavigation = page.getByRole("navigation", { name: "Customer navigation" });
  await expect(customerNavigation.getByRole("heading", { name: "Share & grow" })).toBeVisible();
  await expect(customerNavigation.getByRole("heading", { name: "Account & help" })).toBeVisible();
  await expect(customerNavigation.getByRole("link", { name: "Cards", exact: true })).toBeVisible();
  await expect(
    customerNavigation.getByRole("link", { name: "Analytics", exact: true }),
  ).toHaveCount(0);
  await expect(
    customerNavigation.getByRole("link", { name: "Account", exact: true }),
  ).toBeVisible();
  await expect(customerNavigation.getByRole("link", { name: "Help", exact: true })).toBeVisible();

  await page.getByRole("button", { name: /^Publish(?: changes)?$/ }).click();
  await expect(
    page.getByText("Profile published. Your active card paths now show this version."),
  ).toBeVisible();
  await page.goto("/new-tapit-customer");
  await expect(
    page.getByRole("list", { name: "Profile links" }).getByRole("link", {
      name: "Website",
      exact: true,
    }),
  ).toHaveAttribute("href", "https://new-tapit.example.test");
  await page.goto("/app/profile");

  await customerNavigation.getByRole("link", { name: "Cards", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Cards", exact: true })).toBeVisible();
  await expect(page.getByText("You don't have any cards yet.", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Order more cards", exact: true })).toHaveAttribute(
    "href",
    "/app/card/order",
  );
  await customerNavigation.getByRole("link", { name: "Profile", exact: true }).click();
  await expect(page).toHaveURL(/\/app\/profile$/);

  await page.reload();
  await expect(page).toHaveURL(/\/app\/profile$/);
  await expect(page.locator('[data-navigation-tour-ready="true"]')).toBeAttached();
  await expect(navigationTour).toHaveCount(0);
  await expect(
    page.getByRole("main").getByRole("heading", { name: "Your profile", exact: true }),
  ).toBeVisible();
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
  await expect(requirementsDialog).toHaveCount(0);
  await expect(page.getByLabel("Stable profile slug")).toHaveValue("new-tapit-customer");
  await expect(page.getByLabel("Email", { exact: true })).toHaveValue(
    "new-tapit-customer@example.test",
  );

  await expect(page.getByLabel("Bio or role")).toHaveValue("A new customer bio");
  await page.getByRole("link", { name: "Links", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Profile links" })).toBeVisible();
  const generatedLinks = page.locator('[aria-label="Editable profile links"]');
  await expect(generatedLinks.locator('input[id$="-label"]')).toHaveCount(1);
  await expect(generatedLinks.locator('input[id$="-label"]').first()).toHaveValue("Website");
  await expect(generatedLinks.locator('input[id$="-destination"]').first()).toHaveValue(
    "new-tapit.example.test",
  );
  await page.getByRole("link", { name: "Profile", exact: true }).click();
  await expect(page.getByLabel("Bio or role")).toHaveValue("A new customer bio");
  await page.getByLabel("Bio or role").fill("A new customer bio with an explicit save");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(
    page.getByText("Draft saved. Visitors still see the last published version."),
  ).toBeVisible();
  await page.goto("/new-tapit-customer");
  await expect(page.getByRole("heading", { name: "New Tapit Customer" })).toBeVisible();
  await expect(page.getByText("A new customer bio", { exact: true })).toBeVisible();
  await expect(
    page.getByText("A new customer bio with an explicit save", { exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("list", { name: "Profile links" }).getByRole("link", {
      name: "Website",
      exact: true,
    }),
  ).toHaveAttribute("href", "https://new-tapit.example.test");
  await expect(page.getByRole("link", { name: "Portfolio" })).toHaveCount(0);

  await page.goto("/app/links");
  await addGuidedSignupLink(page, "Portfolio", "https://portfolio.example.test");
  await addGuidedSignupLink(page, "TikTok", "https://www.tiktok.com/@new-customer");
  const editableLinks = page.locator('[aria-label="Editable profile links"]');
  const labels = editableLinks.locator('input[id$="-label"]');
  const destinations = editableLinks.locator('input[id$="-destination"]');
  await expect(labels).toHaveCount(3);
  await expect(labels.nth(0)).toHaveValue("Website");
  await expect(labels.nth(1)).toHaveValue("Portfolio");
  await expect(labels.nth(2)).toHaveValue("TikTok");
  await expect(destinations.nth(0)).toHaveValue("new-tapit.example.test");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByText("Links saved to draft.", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Analytics", exact: true })).toHaveCount(0);
  await page.goto("/app/analytics");
  await expect(
    page.getByRole("heading", { name: "Claim a card to unlock analytics" }),
  ).toBeVisible();
  await page.goto("/app/links");
  await expect(labels.nth(0)).toHaveValue("Website");
  await expect(destinations.nth(0)).toHaveValue("new-tapit.example.test");
  await expect(labels.nth(1)).toHaveValue("Portfolio");
  await expect(labels.nth(2)).toHaveValue("TikTok");
  const lastLabel = labels.nth(2);
  const lastDestination = destinations.last();
  await lastLabel.fill("Unsafe");
  await lastDestination.fill("javascript:alert(1)");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(
    page.getByText("Link destination must be a valid HTTPS, mailto, or tel address."),
  ).toBeVisible();
  await page.locator("details").last().locator("summary").click();
  await page.getByRole("button", { name: "Delete" }).last().click();
  await addGuidedSignupLink(page, "Newsletter", "https://newsletter.example.test");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByText("Links saved to draft.", { exact: true })).toBeVisible();
  await expect(labels).toHaveCount(3);
  await expect(labels.nth(0)).toHaveValue("Website");
  await expect(labels.nth(1)).toHaveValue("Portfolio");
  await expect(labels.nth(2)).toHaveValue("Newsletter");
  await expect(page.getByRole("button", { name: "Add link", exact: true }).first()).toBeDisabled();
  await page.getByRole("button", { name: "Publish" }).click();
  await expect(
    page.getByText("Links published. The public profile now uses this order and enabled state."),
  ).toBeVisible();

  await page
    .getByRole("button", { name: "Account menu for new-tapit-customer@example.test" })
    .click();
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(page).toHaveURL(/\/login/);
  await page.goto("/new-tapit-customer");
  await expect(page.getByRole("heading", { name: "New Tapit Customer" })).toBeVisible();
  await expect(
    page.getByRole("list", { name: "Profile links" }).getByRole("link", {
      name: "Website",
      exact: true,
    }),
  ).toHaveAttribute("href", "https://new-tapit.example.test");
  await expect(
    page.getByText("A new customer bio with an explicit save", { exact: true }),
  ).toBeVisible();
  await expect(page.getByText("A new customer bio", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Portfolio" })).toHaveAttribute(
    "href",
    "https://portfolio.example.test",
  );
  await expect(page.getByRole("link", { name: "Newsletter" })).toHaveAttribute(
    "href",
    "https://newsletter.example.test",
  );
  await expect(page.getByText("Unsafe")).toHaveCount(0);
});

test("customer sign-in returns to its requested workspace route", async ({ page }) => {
  await page.goto("/login?next=%2Fapp%2Flinks");
  await page.getByLabel("Email").fill("mara@example.test");
  await page.getByLabel("Password", { exact: true }).fill("tapit-demo");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/app\/links$/);
  await expect(page.getByRole("heading", { name: "Profile links" })).toBeVisible();
});
