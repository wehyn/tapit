# Required onboarding website and immediate editor guide Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use the workflow's subagent-only implementation process. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Require a valid website during new-customer onboarding, make it the first profile link, and send new customers directly into profile customization with the navigation guide ready.

**Architecture:** Keep the Convex onboarding mutation as the authority for live profile creation and create the profile website link in the same transaction. Mirror the required website, optional bio, and first-link behavior across local demo signup and Demo reset onboarding. Route ordinary onboarding directly into the profile editor, let the navigation guide start as soon as its targets are ready, and open publication requirements only after an explicit Publish attempt.

**Tech Stack:** Next.js 16 App Router, React 19, Convex 1.45, browser-local demo storage, Vitest/convex-test, Playwright.

---

## Approved scope

- Specification: `docs/superpowers/specs/2026-12-03-onboarding-website-and-guide-design.md`.
- Issue: https://github.com/wehyn/tapit/issues/227.
- Branch: `t3/onboarding-website-required`.
- The user approved the updated flow in conversation: remove the Profile created popup and go straight to profile customization. Preserve the existing card-return attachment flow.
- Before frontend code changes, install the repository dependencies if needed and read the applicable Next.js 16 guide from `node_modules/next/dist/docs/`. Before Convex code changes, read `convex/_generated/ai/guidelines.md`.

## File map

- `convex/customers.ts`: authenticated self-service profile creation.
- `convex/integration/auth-ownership.test.ts`, `convex/integration/auth-production.test.ts`, `convex/integration/prepared-setup.test.ts`, `convex/integration/demo-account-reset.test.ts`: mutation validation, success, retries, and reset paths.
- `src/lib/auth/signup.ts`, `src/components/auth/LoginForm.tsx`, `src/lib/demo/store.ts`, `src/components/auth/DemoOnboardingForm.tsx`: deterministic local-demo signup and Demo reset onboarding.
- `src/components/auth/OnboardingForm.tsx`: live onboarding field order, website validation, profile preview, and post-submit route.
- `src/components/forms/ProfileWorkspaceFrame.tsx`, `src/components/forms/ProfileEditor.tsx`: remove automatic first-visit publication guidance while preserving feedback after Publish.
- `tests/unit/signup.test.ts`, `tests/unit/demo-signup.test.ts`, `tests/unit/demo-account-reset.test.ts`, `tests/unit/auth-flow.test.tsx`, `tests/unit/profile-workspace-frame.test.tsx`: focused browser-local and component behavior.
- `e2e/signup.spec.ts`, `e2e/customer.spec.ts`, `e2e/live.spec.ts`: visible onboarding, publication, guide, and card-return journeys.
- `docs/spec.md`, `docs/CHANGELOG.md`: update product requirements and user-visible change history.

## Task 1: Require and persist the website in Convex onboarding

**Owner:** Implementer, GPT-6 Luna, Medium reasoning.

**Files:** `convex/customers.ts`; Convex integration tests listed above. No other worker edits these files.

- [ ] Update `completeSelfServiceOnboarding` so `website` is required in its argument validator and handler, and reject blank, malformed, non-HTTPS, or credential-bearing destinations on the server.
- [ ] Create the draft with the trimmed website field and one enabled `Website` link first in the existing links array, using the existing `globe` icon convention. Insert the profile and activate the customer within the existing mutation transaction.
- [ ] Preserve authenticated identity, verified-email, customer-state, scope, slug, audit, rate-limit, and retry behavior. Retrying an already completed onboarding must return the existing profile without adding another link or audit.
- [ ] Update successful mutation call sites in Convex integration tests to supply websites. Add integration assertions for required website validation, stored website/link parity, first-link order, and retry idempotence.
- [ ] Run `npm run test -- convex/integration/auth-ownership.test.ts convex/integration/auth-production.test.ts convex/integration/prepared-setup.test.ts convex/integration/demo-account-reset.test.ts`.

## Task 2: Match local demo signup and Demo reset onboarding

**Owner:** Implementer, GPT-6 Luna, Medium reasoning.

**Files:** `src/lib/auth/signup.ts`, `src/components/auth/LoginForm.tsx`, `src/lib/demo/store.ts`, `src/components/auth/DemoOnboardingForm.tsx`, `tests/unit/signup.test.ts`, `tests/unit/demo-signup.test.ts`, `tests/unit/demo-account-reset.test.ts`, `e2e/signup.spec.ts`, `e2e/customer.spec.ts`. No other worker edits these files.

- [ ] Add required HTTPS Website and optional Bio fields after Display name in local demo signup; retain the existing profile slug, email, password, and confirmation fields and validation.
- [ ] Extend demo account creation to store the profile website and bio and initialize one enabled `Website` link first, with the existing `globe` icon convention. Reject invalid websites before writing local state.
- [ ] Add Website and optional Bio to Demo reset onboarding before the existing Profile address field. Persist the same first-link behavior and keep slug validation and account-reset state handling intact.
- [ ] Update local unit flows to assert required website validation, stored website and first link, existing slug behavior, and Demo reset persistence.
- [ ] Run `npm run test -- tests/unit/signup.test.ts tests/unit/demo-signup.test.ts tests/unit/demo-account-reset.test.ts`.

## Task 3: Update live onboarding and editor entry behavior

**Owner:** Implementer, GPT-6 Luna, Medium reasoning.

**Files:** `src/components/auth/OnboardingForm.tsx`, `src/components/forms/ProfileWorkspaceFrame.tsx`, `src/components/forms/ProfileEditor.tsx`, `tests/unit/auth-flow.test.tsx`, `tests/unit/profile-workspace-frame.test.tsx`, `e2e/live.spec.ts`. No other worker edits these files.

- [ ] Display name, required Website, and optional Bio in that order. Validate a nonblank HTTPS URL without credentials, keep server validation authoritative, update helper copy, and show the submitted Website in the onboarding preview.
- [ ] After successful ordinary onboarding, replace the route with `/app/profile` immediately. Do not show the Profile created dialog or require another confirmation. Preserve the current sanitized card-return flow and its attach/skip choice.
- [ ] Add a component test with unmet requirements proving the dialog stays closed on first render and opens after the user clicks Publish. Remove the first-visit publication requirements auto-open state and persistence from the profile workspace frame and its callers. Keep the dialog available when Publish is clicked while requirements remain unmet.
- [ ] Ensure the existing customer navigation guide starts when profile customization is ready, including immediately after ordinary onboarding redirects. Keep existing guide steps, skip/advance controls, persistence, keyboard, and responsive behavior.
- [ ] Update unit expectations for required website, immediate redirect, retained explicit Publish feedback, and card return. Update the opt-in live E2E onboarding inputs for the now-required website.
- [ ] Run `npm run test -- tests/unit/auth-flow.test.tsx tests/unit/profile-workspace-frame.test.tsx`.

## Task 4: Prove the complete local-demo onboarding journeys

**Owner:** Implementer, GPT-6 Luna, Medium reasoning.

**Files:** `e2e/signup.spec.ts`, `e2e/customer.spec.ts`. No other worker edits these files.

- [ ] Update signup and Demo reset E2E forms to provide Website and Bio.
- [ ] Assert the resulting profile contains the first enabled Website link and that ordinary signup reaches `/app/profile` without a Profile created dialog or automatic publication requirements dialog.
- [ ] Assert the navigation guide is visible as soon as the profile editor is ready, then skip it and explicitly publish successfully using the website link.
- [ ] Preserve and assert Demo reset cleanup and card attachment return behavior. Keep tests that open publication requirements after an explicit Publish attempt.
- [ ] Run the focused E2E journeys with `npm run test:e2e:demo -- --grep "customer signup starts from the public login page"` and `npm run test:e2e:demo -- --grep "Demo customer resets linked data and onboards again with the same identity"`.

## Task 5: Align product requirements and release notes

**Owner:** Implementer, GPT-6 Luna, Medium reasoning.

**Files:** `docs/spec.md`, `docs/CHANGELOG.md`. No other worker edits these files.

- [ ] Update the customer onboarding workflow, FR-052/FR-055, AC-003/AC-035, and relevant card-return acceptance criteria to describe required Website, first enabled link, private draft, immediate profile customization, and guide timing.
- [ ] Add a dated changelog entry covering the required website link, direct post-onboarding route, automatic guide, and removal of the first-visit publication popup.
- [ ] Check the edits against the approved feature specification and run `npx prettier --check docs/spec.md docs/CHANGELOG.md`.

## Integration and required checks

- [ ] Integrate the five reviewed task outputs on `t3/onboarding-website-required`, resolving shared-contract mismatches without changing the approved scope.
- [ ] Run `npm run test:e2e:demo` and `npm run verify` from the integrated worktree. The required project checks are defined in `CODING_STANDARDS.md` and `.github/workflows/ci.yml`.
- [ ] Review the complete diff against the approved specification, confirm no secrets or unrelated changes, and record check results before opening a pull request.

## Dependencies and concurrency

Tasks 1–3 and 5 have disjoint file ownership and can run concurrently after dispatch. Task 4 depends on Tasks 1–3 so its end-to-end journeys cover the integrated behavior. Repository-wide checks run only after all five tasks and their reviews complete. Each implementation task receives a spec-compliance review first and a code-quality review after it passes. The final integrated result receives a separate full review before the required checks.
