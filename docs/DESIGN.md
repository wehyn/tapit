# Design: Tapit

## Design goals

- Make the visitor journey immediate: tap or scan, then see a clear profile without an app or account.
- Make customer profile editing, preview, and publication predictable.
- Keep card ownership and destructive operations administrator-controlled and auditable.
- Keep the public page lightweight, mobile-first, accessible, and professional.
- Never expose unpublished or former profile content through inactive or unavailable paths.
- Use Tapit-owned UI components and restrained themes rather than a generic component-library appearance.
- Preserve every boundary in spec.md: no rich content, billing, team management, official identity verification, or native app.

## Information architecture

### Visitor-facing paths

- Current public profile URL: https://<tapit-domain>/<current-slug>
- Unique card resolver: https://<tapit-domain>/c/<card-token>
- Published profile state.
- Unavailable-profile state for unpublished or suspended profiles.
- Inactive-card state for deactivated or replaced cards.
- Friendly temporary-error state.

Visitors have no Tapit navigation. They can view published content, select enabled links, and use Save contact.

The downloaded vCard contains the published photo, selected email and phone, and all enabled links with their profile labels. It excludes the Profile identity Website field, Tapit’s public profile URL, draft content, and duplicate URL destinations.

### Customer paths

- /login: shared customer/administrator login.
- /setup/<token>: one-time setup from an administrator invitation.
- /app/profile: identity fields, public URL, draft/publish state, and preview.
- /app/customize: theme, style, layout, and media, with draft/publish state and preview.
- /app/links: link creation and ordering.
- /app/analytics: profile and link analytics.
- /app/account: password change, account email display, deletion request, and support.

Customer navigation intentionally excludes a Cards screen. Customers do not register, assign, transfer, replace, or deactivate cards.

### Administrator paths

- /admin/customers: account creation, invitation status, and customer management.
- /admin/profiles: profile search, editing, publication, suspension, and status.
- /admin/cards: URL registration, assignment, deactivation, replacement, QR preview, and downloads.
- /admin/analytics: authorized cross-customer aggregate analytics.
- /admin/audit-log: administrative history.
- /admin/settings: platform settings, including generic support/contact destination.

## Main user journeys

### Administrator provisions a customer and card

1. Administrator opens Customers and creates a customer account with an email address.
2. Administrator enters the unique URL already encoded on a physical NFC card.
3. Tapit validates the URL and rejects duplicates.
4. Administrator creates or selects a unique profile slug and assigns the card to the profile.
5. Administrator confirms the assignment and sends the one-time setup invitation.
6. The UI shows account, card, assignment, and invitation results separately so partial failures are visible.

### Customer creates and publishes a profile

1. Customer opens the setup link, sets a password, and enters the authenticated app.
2. Profile displays the required name and at-least-one-link checklist.
3. Customer adds optional image/logo, bio/role, email, phone, website, booking, social, and other links.
4. Customer selects a theme in Customize and manages labels, icons, enabled state, and link order in Links.
5. Customer saves a draft and previews phone and desktop layouts.
6. Customer explicitly publishes after validation passes.
7. Tapit exposes the published profile at the current profile URL.

### Visitor taps or scans

1. Visitor taps the NDEF URI or scans the QR code.
2. The card resolver checks card status and assigned profile state.
3. Active cards resolve to the profile’s current public URL; inactive cards show the inactive-card page.
4. A published profile loads in the visitor’s browser without login or app installation.
5. The visitor selects a link or Save contact.
6. External links open in a new tab where supported and the profile remains available in the original tab.

### Customer updates a published profile

1. Customer edits the draft in Profile, Customize, or Links.
2. The last published version remains public while changes are saved or unpublished.
3. Preview shows pending changes only.
4. Publish updates all active card paths without NFC re-encoding. Only administrators can change an existing profile slug; old direct URLs stop resolving, and active card URLs continue to resolve to the profile’s current URL.

### Administrator replaces a card

1. Administrator opens the assigned card in Cards.
2. A confirmation identifies the card and states that it will become inactive immediately.
3. After confirmation, the old card shows the inactive-card page.
4. Administrator registers and assigns a new pre-encoded card URL.
5. The audit log records deactivation, replacement, assignment, actor, timestamp, and state changes.
6. The new card resolves to the profile’s current URL.

### Customer requests deletion

1. Customer submits and confirms a deletion request in Account.
2. Administrator reviews and executes or approves the request.
3. Tapit immediately unpublishes the profile and deactivates assigned cards.
4. Minimal administrative audit history remains.
5. Personal and profile data are permanently deleted after the retention period, which is TBD.

## Screens and pages

### Public profile page

Purpose: present the published identity and useful destinations.

Content:

- Profile photo or business logo when provided.
- Name.
- Short bio or role when provided.
- Ordered enabled links with custom labels and optional preset icons.
- Save contact when a name and published contact content are available; include the phone number and profile photo when provided, and preserve labels on enabled links.
- Tapit branding appropriate to the selected theme.

Actions:

- Select an enabled link.
- Select Save contact.
- Use normal browser navigation.

Navigation: no in-page navigation is required. External links open in a new tab where supported.

Rules: render only published public fields. Never show drafts, disabled links, analytics, card identifiers, or administrator controls. Generate title, description, image, and URL metadata while applying noindex by default.

### Card resolver and inactive-card page

Purpose: resolve the unique card URL while enforcing card state.

Active state: resolve to the assigned profile’s current URL and display the published profile.

Inactive/replaced state: show fixed accessible Tapit branding, the message “This card is inactive,” and the configured support/contact destination when available. Do not query or display the former profile.

Visitor action: optional support/contact action only. No reactivation or reassignment control is exposed.

### Unavailable-profile page

Purpose: explain that the assigned profile is not currently public.

Content: fixed accessible Tapit branding, the message “This profile is currently unavailable,” and the configured support/contact destination when available.

Actions: optional support/contact action. Do not display unpublished identity, links, images, analytics, or former content.

### Login page

Purpose: authenticate existing customers and administrators, or let a new customer create a profile.

Content: a sign-in mode with email and password, plus a customer-only signup mode with display name, initial profile slug, email, password, password confirmation, current URL preview, validation messages, and support route.

States: initial, submitting, invalid credentials, invalid/reserved/duplicate slug, rate limited, unavailable auth service, provisioning error, and authenticated redirect.

Constraint: public signup is customer-only; no administrator role selector or administrator signup path is exposed. Email verification and password reset remain deferred by specification and must be treated as pre-production security gates.

### Customer setup page

Purpose: consume a one-time invitation and establish the customer password.

Content: account email context, password, password confirmation, password guidance, and setup confirmation.

Actions: set password and continue to Profile.

States: valid token, expired/invalid/used token, mismatched passwords, password shorter than 8 characters, submitting, success, and service error. Expiry/resend/invalidation policy is TBD.

### Customer Profile page

Purpose: manage identity fields, current URL, draft state, and publication.

Content:

- Required name.
- Optional profile image/logo upload, crop, and preview.
- Optional short bio or role.
- Optional email, phone, and website.
- Read-only assigned slug after profile creation; administrators change it from Profiles.
- Copyable current public URL.
- Draft, published, or unpublished status.
- Save draft, Preview, and Publish actions.
- Validation checklist for name and at least one valid link.

Actions: save draft, preview phone/desktop layouts, publish, unpublish, upload/crop image, copy URL, and request deletion through Account.

### Customer Customize page

Purpose: change how the profile looks, with a live preview beside the controls.

Content: three tabs. A tab with an error shows **Needs attention**.

- **Theme:** theme choices, the Custom palette when selected, and accent, name, and bio colors.
- **Style:** fonts, links, corners, photo shape, name size, Save contact button, and contact info.
- **Layout:** photo and name alignment, banner, background image and slideshow, and content order.

Actions: choose options, upload media, switch the preview between Phone and Desktop, save draft, and publish.

Rules: choosing a theme resets the accent, name, and bio colors and keeps the style, layout, media, and Custom palette. `?section=` opens a tab, or focuses `media` or `slideshow` inside Layout; the older `overview` and `identity` values open Theme.

Without a claimed card or an owner-access override, customers see only the Theme and Layout tabs. Theme offers the eight ready-made themes, and Layout offers media only. Adding slideshow images still requires card-owner access.

### Customer Links page

Purpose: manage the ordered destination list.

Content: link rows showing custom label, optional preset icon, destination type, enabled/disabled state, and order.

Actions: add, edit, label, select icon, enable/disable, delete, reorder, save draft, preview, and publish.

Validation: accept valid HTTPS, mailto:, and tel: actions; reject javascript:, data:, malformed, or empty destinations. Maximum link count is TBD.

### Customer Analytics page

Purpose: show aggregate reach and engagement.

Content: lifetime, 7-day, 30-day, and 90-day profile views, unique views, and link clicks; link-level aggregate results where data exists; privacy explanation.

Actions: select time range and inspect link-level results.

Empty state: explain that metrics appear after visitors view the profile or select a link. Do not imply visitor identities are available.

### Customer Account page

Purpose: provide account controls and deletion/support entry points.

Content: account email, published-profile unpublish control, password-change form, support destination, deletion explanation, and confirmation action.

Actions: unpublish the published profile, change password, request and confirm deletion, and open support.

Constraint: no card assignment or status controls. Self-service account email changes are TBD.

### Administrator Customers page

Purpose: create and manage customer accounts.

Content: customer list, email, profile/status summary, setup status, and creation form.

Actions: create account, send or resend setup invitation when supported, open profile, open cards, and initiate deletion handling.

Rules: each customer is one compact row with a single keyboard-focusable button as its trigger, stretched over the whole row. Selecting the row opens a details drawer that holds the account details and every action, so the row carries no separate actions menu. The drawer is a modal dialog named for the customer. It traps focus, dismisses with Close, Escape, or the backdrop, and returns focus to the row. The row collapses to identity and status on phones.

### Administrator Profiles page

Purpose: support and govern customer profiles.

Content: searchable profile registry showing customer, current slug, publication state, last update, and suspension/unavailability state. Selecting a row opens a spacious popup with accessible **Edit profile** and **Details & slug** tabs. The details tab shows the profile overview, lifecycle timestamps, and the complete draft and published values for profile fields, image, contacts, theme, redirect, links, and enabled state.

Actions: inspect all profile details and change the slug in **Details & slug**; edit and publish profile content, unpublish, suspend, and restore where allowed in **Edit profile**; and view audit history.

Rules: open the popup on **Edit profile**. Keep each tab keyboard-operable and usable on narrow screens. Only administrators can change an existing slug. A slug change is applied immediately to the current public URL; the old direct URL stops resolving without a redirect and becomes available for reuse. If reused later, it resolves to the newly assigned profile. Active card URLs continue resolving to the original profile. Administrative edits are auditable and never expose unpublished content publicly.

### Administrator Cards page

Purpose: manage the physical-card registry and URL assignments.

Content: manual URL registration, duplicate validation, card status, assigned customer/profile, assignment date, replacement relationship, QR preview, QR downloads, and audit link.

Actions: register URL, assign profile, deactivate, replace with a new card, preview QR, download PNG/SVG, and inspect history.

Confirmation: deactivation and replacement identify the exact card and profile and state that the old card becomes inactive immediately.

### Administrator Analytics page

Purpose: provide authorized cross-customer operational visibility.

Content: aggregate profile views, unique views, link clicks, time ranges, and operational card/profile status.

Rule: no raw visitor-level history.

### Administrator Audit log page

Purpose: make account, profile, card, moderation, and deletion changes traceable.

Content: actor, action, target account/profile/card, timestamp, and relevant before/after state.

Actions: inspect and apply proportional filters. This is not an advanced reporting surface.

### Administrator Settings page

Purpose: configure the generic support/contact destination and limited platform settings.

Content: current support/contact destination and setting status.

Actions: edit and save the support/contact destination.

## Wireframes

### Public profile, phone-first

    ┌──────────────────────────────┐
    │          [logo/photo]        │
    │          Person Name          │
    │          Role / short bio     │
    │                              │
    │  [ LinkedIn              ↗ ] │
    │  [ WhatsApp              ↗ ] │
    │  [ Website               ↗ ] │
    │  [ Email                 ↗ ] │
    │  [ Booking               ↗ ] │
    │                              │
    │       [ Save contact ]       │
    │                              │
    │           Tapit              │
    └──────────────────────────────┘

Identity precedes links. Save contact is prominent but is not styled as an external destination.

### Customer Profile page

    ┌────────────────────────────────────────────┐
    │ Tapit                         [Account]     │
    ├────────────────────────────────────────────┤
    │ Profile   Links   Analytics                 │
    ├──────────────────────┬─────────────────────┤
    │ Edit profile          │ [Phone] [Desktop]   │
    │ Name *                │   [photo/logo]     │
    │ [__________________]  │   Person Name      │
    │ [Upload image]        │   Role / bio       │
    │ Bio / role            │   [link button]    │
    │ [__________________]  │   [Save contact]   │
    │ Public URL [copy]     │                     │
    │ [Save draft] [Publish]│                     │
    └──────────────────────┴─────────────────────┘

Below 1280px, an Edit/Preview switch shows one at a time. Customize also keeps a short phone preview above the controls while editing.

### Administrator Cards page

    ┌────────────────────────────────────────────────────┐
    │ Customers  Profiles  Cards  Analytics  Audit Settings│
    ├────────────────────────────────────────────────────┤
    │ Register pre-encoded card URL                       │
    │ [https://________________________] [Register]       │
    │                                                    │
    │ Card URL       Customer/Profile       Status        │
    │ /c/abc...      Person Name            Active        │
    │                                  [QR] [Replace]     │
    │ /c/xyz...      Person Name            Inactive      │
    │                                  [History]         │
    └────────────────────────────────────────────────────┘

### State page

    ┌──────────────────────────────┐
    │            [Tapit]            │
    │                              │
    │   This card is inactive      │
    │   This profile is currently  │
    │   unavailable                │
    │                              │
    │      [Contact support]       │
    └──────────────────────────────┘

Inactive-card and unavailable-profile are separate states. A card can be inactive while its former profile remains valid elsewhere.

## UI states

### Global state rules

- Every mutation has idle, submitting, success, validation failure, authorization failure, and service failure behavior.
- Success feedback stays near the affected object and is announced to assistive technology.
- Destructive actions require confirmation and explain their immediate public effect.
- The last known valid published state remains public when draft save or publication fails.
- Loading states prevent duplicate submissions without making controls disappear unexpectedly.

### State matrix

| Area | Loading | Empty | Error/validation | Success | Disabled/permission |
|---|---|---|---|---|---|
| Public profile | Lightweight profile loading | Unavailable page for hidden profile | Friendly service or missing-profile state | Profile rendered and view recorded without blocking | Inactive-card page |
| Profile editor | Skeleton/field progress | Explain name + one link | Required-field, URL, image, or save errors | Draft saved or published | Publish disabled until valid |
| Links | Row/form progress | Add-link guidance | Unsafe scheme, malformed URL, missing label | Saved/reordered/enabled/deleted | Actions disabled while saving |
| Image upload | Upload/crop progress | Upload prompt | Type, size, crop, or storage failure | Optimized preview shown | Existing image preserved on failure |
| Customer analytics | Metric skeleton | Explain how metrics appear | Friendly analytics error | Time-range metrics shown | Own profile only |
| Customer account | Form progress | No special empty state | Password/action error | Password/deletion confirmation | No card controls |
| Admin customers | Table/form progress | Prompt to create customer | Invalid/duplicate email | Account/setup status shown | Administrator only |
| Admin cards | Registration/assignment progress | Prompt to register URL | Duplicate/invalid URL | Assignment/deactivation/replacement/QR confirmation | Customers cannot access |
| Admin analytics | Metric skeleton | No data explanation | Friendly query error | Authorized aggregate metrics | Unauthenticated users blocked |
| Audit log | Table progress | No-actions explanation | Query error | New entries visible | Customers blocked |
| Setup | Token/password progress | Not applicable | Invalid/used/expired token or mismatch | Password set and redirect | Token cannot be reused |

### Permission states

- Unauthenticated visitor: published public content only.
- Unauthenticated dashboard visitor: redirect to Login.
- Customer: own Profile, Links, Analytics, and Account only.
- Customer: no Cards screen, card registration, transfer, reassignment, or deactivation.
- Administrator: all authorized customer/profile/card/analytics/audit/settings operations.
- Cross-customer customer request: generic permission error without confirming another record exists.
- Unpublished/suspended profile: unavailable page, never partial content.
- Inactive/replaced card: inactive-card page, never former content.

## Responsive behavior

- Public profile is designed for phone portrait first because NFC/QR use occurs in person.
- Public layout is a single column, with comfortable tap targets and no required horizontal scrolling.
- Identity-to-links hierarchy remains stable across phone, tablet, and desktop.
- Customer editor and preview sit side by side from 1280px and use an Edit/Preview switch below that.
- Administrator tables collapse into stacked labeled records on mobile.
- QR preview and download controls remain usable at narrow widths.
- Buttons and links do not depend on hover.
- Use native document scrolling; no feature depends on precise dragging, hover, or horizontal scrolling.
- Profile images use responsive optimized sizes.
- Keyboard and screen-reader order remain logical when layouts change.

## Accessibility requirements

- Target the WCAG 2.2 AA basics agreed in spec.md.
- Use semantic landmarks, headings, lists, tables, buttons, links, and form controls.
- Give every field a visible or programmatically associated label.
- Provide meaningful alternative text for profile images/logos or an explicit decorative choice.
- Preserve readable contrast for all theme variants, statuses, errors, disabled states, and focus indicators.
- Provide visible keyboard focus and logical tab order.
- Make every action available without drag, hover, color recognition, or pointer precision.
- Provide Move up/Move down alternatives for link ordering.
- Announce validation, save, publish, deactivation, replacement, and deletion results.
- Keep focus inside confirmation dialogs and restore it to the trigger on close.
- Never use color alone for active, inactive, unpublished, suspended, or error status.
- Respect reduced-motion preferences.
- Give external-link and Save contact actions clear accessible names.
- Test public, customer, and administrator journeys with keyboard navigation and automated checks followed by manual review.

## Visual direction

### Overall character

Tapit uses the **Soft Precision** direction: a cool canvas, white surfaces, deep ink text, a blue accent, rounded controls, and generous spacing. The public site, authentication, customer workspace, and admin tools share the same visual foundations while keeping role-specific hierarchy.

The existing `/app` redirect and navigation destinations remain authoritative. No external fonts, animation packages, or new visual dependencies were added.

The shared brand mark is a lowercase `tapit` wordmark with a fingerprint symbol. Body copy, controls, and display headings use the platform system sans-serif stack. The default Paper profile theme uses Soft Precision. Every other profile theme has its own palette, which applies only inside the profile.

### Core palette

| Token | Value | Use |
| --- | --- | --- |
| `--tapit-ink` | `#1b2433` | Primary text |
| `--tapit-muted` | `#626f82` | Secondary text |
| `--tapit-surface` | `#ffffff` | Cards and raised surfaces |
| `--tapit-paper` | `#f4f6fa` | Application canvas |
| `--tapit-soft-surface` | `#f0f3f9` | Inputs and tonal tiles |
| `--tapit-accent` | `#3f6de8` | Primary actions and emphasis |
| `--tapit-accent-strong` | `#315fe4` | Accent hover and text links |
| `--tapit-accent-soft` | `#e8edf9` | Selected and active surfaces |
| `--tapit-warm` | `#c9a875` | Warm highlights |
| `--tapit-success-soft` / `--tapit-success-ink` | `#e1f2e9` / `#10543f` | Success fill and text |
| `--tapit-warning-soft` / `--tapit-warning-ink` | `#fff4df` / `#784b13` | Warning fill and text |
| `--tapit-danger-soft` / `--tapit-danger` | `#fff1f0` / `#a33c38` | Danger fill and text |

### Profile themes

Theme palettes live in `PROFILE_THEMES` in `src/lib/profile-appearance.ts`, not in `globals.css`. Each theme defines the same roles:

| Theme | Page | Surface | Soft surface | Accent soft | Ink | Muted | Accent | Accent text |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Paper | `#f4f6fa` | `#ffffff` | `#f0f3f9` | `#e8edf9` | `#1b2433` | `#626f82` | `#3f6de8` | `#315fe4` |
| Moss | `#e8f1eb` | `#f7fbf8` | `#dcece2` | `#dcece2` | `#17352b` | `#4f6d5c` | `#176b57` | `#105543` |
| Lagoon | `#e3f1f4` | `#f7fcfd` | `#d5e9ee` | `#d5e9ee` | `#10333d` | `#456570` | `#0f6f86` | `#0b5a6d` |
| Sandstone | `#f1e7d8` | `#fbf6ee` | `#ebdfcc` | `#f0e2cd` | `#33261a` | `#6b5844` | `#8a5424` | `#74451b` |
| Blush | `#fbeaec` | `#fffafa` | `#f6dde1` | `#f9e1e5` | `#3b1c26` | `#7a525d` | `#a83a5c` | `#922f4e` |
| Night | `#17211f` | `#22302b` | `#2d4239` | `#2d4239` | `#f2f6f1` | `#b7c9c0` | `#7bc2a9` | `#a0dbc5` |
| Midnight | `#0b1730` | `#14233f` | `#1d3054` | `#1d3054` | `#eef4ff` | `#a8b8d6` | `#5aa9ff` | `#8cc4ff` |
| Obsidian | `#0f1014` | `#1a1c23` | `#252833` | `#2a2740` | `#f4f4f7` | `#a9adba` | `#8f7bff` | `#b3a6ff` |

These eight are the ready-made themes. Two more are for card owners:

- **Warm Studio** has a fixed palette in the same list. It is stored on top of Paper.
- **Custom** builds its palette from four customer colors: page, surface, text, and accent.

Both use Plain links until the customer picks a link style; the ready-made themes use Cards.

`resolveProfileAppearance` turns the theme and the customer's choices into final colors. `PublicProfile` sets them as inline `--tapit-*` variables, so shared utilities such as `bg-tapit-surface` work inside a profile without changing the app around it. Do not add theme-specific color classes or tokens. The one profile color left in `globals.css` is `--tapit-warm-studio-identity`, the dark label behind white names and bios.

### Profile color contrast

- Accent text, names, and bios reach at least 4.5:1 on every surface they use. A color that falls short moves toward black or white only as far as needed, and the editor says when the change is noticeable.
- An accent fill reaches at least 2:1 against the page. Its label is white or near-black, whichever reaches 4.5:1, and hover moves the fill away from the label color.
- A pure white name or bio on a light theme stays white and gets the dark label.
- Any valid six-digit hex color is accepted for the accent, name, and bio. Invalid hex values are rejected.
- The Custom palette is stricter: publishing is blocked until its text and accent are readable. **Make colors readable** fixes the palette.
- New themes must pass `tests/unit/profile-appearance.test.ts`.

### Shape, spacing, and elevation

- Use a `12px` radius for controls and tiles, a `20px` radius for cards and sheets, and a full pill radius for pills and avatars.
- Profiles are the one exception, because card owners choose the shape. Corners can be Sharp (`4px` controls, `6px` cards), Soft (the default `12px` and `20px`), or Round (pill controls, `28px` cards). Photos can be a circle, rounded (`28px`), or square (`4px`). The corner style overrides `--tapit-radius-control` and `--tapit-radius-card` inside the profile, so keep using `rounded-control` and `rounded-card`.
- Use the spacing scale `4, 8, 12, 16, 24, 32, 48, 64px`.
- Give cards `24px` of padding, use `16px` between cards, and use `32px` between sections.
- Use one shadow token, `--tapit-shadow: 0 1px 2px rgb(27 36 51 / .04), 0 8px 24px rgb(27 36 51 / .05)`.
- Separate content with tone and spacing. Do not add divider borders or `1px` outlines to cards, inputs, or navigation items. The customer-chosen Outline link style is the one exception; it uses `.tapit-profile-outline`, an inset shadow that keeps every link style the same size.
- Keep a visible focus indicator for keyboard users. Focus indicators are not decorative component outlines.

### Layout and spacing

- Use a centered, single-column public profile with a 448px maximum width and generous breathing room. This is the default at every screen size.
- Keep the links on one profile visually consistent and easy to scan. Identity appears before links. Save contact follows the links.
- Use the documented spacing scale across form groups, rows, cards, and sections.
- Use rounded panels and tonal surfaces. Reserve larger gaps for section changes and page edges.
- Keep one clear primary action per context: Publish, Add link, Register/Assign, or Save contact.
- Use the shared workspace shell for customer and administrator pages. Show a labelled 248px sidebar on desktop, and use mobile bottom tabs with a More sheet on phones.
- Keep save status visible in the shared workspace shell. Use `DraftSaveContext` to save registered dirty drafts before navigation.
- Keep page headers, forms, previews, tables, and dialogs usable from 320 CSS pixels upward. Collapse administrative records into readable cards where needed; avoid page-level horizontal scrolling.

### Color

- Use the cool neutral application base and blue accent tokens above for shared controls and navigation.
- Use Soft Precision tokens for shared app screens. Apply profile theme palettes only inside a profile.
- Pair status colors with visible labels and, where useful, icons. Never communicate state by color alone.
- Preserve the focus ring, readable contrast, and reduced-motion behavior across themes and responsive layouts.
- The slideshow reduced-motion notice uses the profile's muted color.

### Typography

- Use the system stack `ui-sans-serif`, `-apple-system`, `BlinkMacSystemFont`, `"Segoe UI"`, and `sans-serif` for body text, fields, navigation, statuses, and buttons.
- Use the same system sans-serif stack for `.tapit-display`, application page headings, and marketing display text.
- Profiles offer four font pairings: Clean (the system sans-serif), Serif name, Full serif, and Mono name. They use system stacks only, so a profile never waits for a font to download. The stacks live in `PROFILE_FONT_FAMILIES`.
- Profile names are `20px` (Compact), `28px` (Comfortable, the default), or `40px` (Editorial).
- Use only `12px`, `14px`, `16px`, `20px`, `28px`, `40px`, and `56px` text sizes. Reserve `56px` for the landing page hero.
- Use compact uppercase tracking for small section labels, clear heading levels for page context, and comfortable line height for body copy and legal content.
- Keep public identity and link labels readable; use small metadata only for secondary status and timestamps.

### Marketing landing page

The home page order is sticky public navigation, hero, features, card/profile showcase, benefits, three-step explanation, FAQ, closing CTA, and footer. The hero message is “Share with a tap.” The page does not invent customer counts, endorsements, or logos. Pricing and testimonial sections are intentionally omitted.

The primary “Go to your profile” actions open `/app/profile`. Signed-in customers land in the profile editor; signed-out visitors follow the existing login guard and retain `/app/profile` as their return destination. The footer’s “Design a card” link remains a secondary path to `/build-card`, which provides Canva and upload options and says custom card ordering is coming soon. The home page and FAQ preserve this limit and do not imply that physical-card checkout is available.

Reduced-transparency mode replaces translucent surfaces with solid ones. Blur stays limited to the public navigation and decorative overlays.

### Components and interaction

- Build Tapit-owned components with Tailwind CSS.
- Use the existing `Icon` component for interface icons.
- Images use `--tapit-shadow` via `.tapit-image-outline`, or `shadow-image` on the public profile avatar. On dark profile surfaces (Night, Midnight, Obsidian, and custom colours whose surface is dark) the profile sets `--tapit-image-shadow` to a 10% white hairline plus the standard shadow, because the shadow alone disappears. Full-bleed images inside a clipped frame rely on the frame for their edge.
- Use accessible behavior for dialogs, menus, tabs, toggles, and reordering without adopting an opinionated visual library.
- Use `44px`-tall buttons. Hover states change color only; they do not lift or scale.
- Prefer direct manipulation with explicit save/publish semantics.
- Keep draft and published states visible in editing contexts.
- Confirm deactivation, replacement, deletion, and suspension.
- Provide immediate, specific feedback for validation and server outcomes.
- Avoid automatic publication, hidden destructive behavior, and hover-only interactions.

The profile preview renders the same `PublicProfile` layout as the live page at a fixed size, 360×780 for Phone or 1120×780 for Desktop, and scales it evenly to fit. Do not add preview-only profile layouts.

The customer workspace shell subscribes to `api.profiles.mine` in read-only mode, and only for customers who own a profile. It uses the result to show the Live or Draft status chip and the `/slug` link. This shares the subscription already open on customer profile pages.

### Applied screen families

- **Public:** use the Soft Precision system for the homepage, legal pages, and unavailable, inactive, loading, and error states. Published profiles and card-resolver destinations remain phone-first and use Paper/Soft Precision by default, with selected profile themes overriding it.
- **Authentication:** use the same type, surfaces, fields, focus ring, and action hierarchy for sign-in, customer signup, invitation setup, and onboarding, including validation and recovery feedback.
- **Customer workspace:** group profile identity, customization, media and crop, links, draft and publication controls, analytics, account settings, and QR/card-building tools into the shared workspace system. Keep both the embedded and standalone card builders within the existing navigation model.
- **Administrator workspace:** apply the shared shell and controls to customer records and invitations, profile registry and details, card operations, aggregate analytics, audit history, and settings. Preserve the distinct operations and governance navigation groups.

These are visual treatments of existing paths and states. They do not add destinations or alter authorization, draft/publication behavior, analytics scope, card handling, or public data projections.

### Local visual evidence

Responsive browser screenshots cover the homepage, public profile, card-design page, sign-in, customer Profile, and administrator Profiles at the viewport sizes recorded by `e2e/ui-redesign-artifacts.spec.ts`. The landing capture waits for the profile specimen to finish loading. PNGs and the Playwright JSON report are generated under the ignored `test-results/soft-precision-site/` directory.

The route-family and accessibility checks run against the local demo. No Preview, Production, or physical-device validation is represented by these captures.

## Component inventory

### Foundations

- App shell and responsive navigation.
- Page container and section layout.
- Typography hierarchy.
- Theme tokens and contrast-safe status tokens.
- Focus ring and reduced-motion utilities.

### Public profile

- Profile identity header.
- Profile image/logo frame.
- Ordered public link list.
- Public link button with optional preset icon.
- Save contact button.
- Metadata configuration.
- Inactive-card page.
- Unavailable-profile page.
- Friendly service-error page.

### Forms and feedback

- Labeled text input and textarea.
- Password input and confirmation field.
- URL/action input with scheme validation.
- Image upload, crop, and preview.
- Theme selector, color picker, and style and layout controls.
- Draft/publish action bar.
- Inline validation message.
- Live-region success message.
- Service/permission alert.
- Destructive-action confirmation dialog.
- Loading skeleton and progress indicator.

### Link management

- Link row.
- Preset-icon selector.
- Enable/disable control.
- Reorder controls with keyboard alternative.
- Add/edit link form.
- Empty link state.

### Customer dashboard

- Customer navigation shell.
- Profile editor.
- Responsive profile preview.
- Stable public URL copy control.
- Publication status indicator.
- Analytics metric card.
- Analytics time-range selector.
- Account/deletion-request panel.

### Administrator dashboard

- Administrator navigation shell.
- Customer list and creation form.
- Profile status table/detail view.
- Card URL registration form.
- Card assignment control.
- Card status row.
- Replacement/deactivation dialog.
- QR preview.
- QR PNG/SVG download controls.
- Aggregate analytics cards/table.
- Audit-log row/detail view.
- Support/contact destination setting.

## Design decisions and tradeoffs

- Public profile first, card mechanics hidden: visitors need speed; card ownership is administrative. Supports FR-023, FR-033, and FR-048.
- Explicit publish instead of automatic public saves: protects the last published version and supports FR-018–FR-020.
- Current profile URL plus unique card URL: administrator slug changes update the direct profile address while card-specific URLs keep working and can be replaced independently. Supports FR-021–FR-023.
- Fixed inactive/unavailable pages: reduces leakage and design drift, at the cost of less personalization.
- No customer Cards screen: respects administrator ownership of physical inventory and prevents accidental reassignment.
- Ready-made themes plus card-owner options: gives profiles their own character. Automatic contrast adjustment keeps free color choice readable, at the cost of sometimes shifting a chosen color.
- Aggregate analytics only: preserves privacy, but limits diagnostic detail and unique-view accuracy.
- Save contact as one focused public action: supports the business-card outcome without introducing CRM features.
- External links open separately where supported: preserves the Tapit profile, while browser behavior cannot be fully controlled.
- Mobile-first public page and responsive dashboards: follows the highest-frequency visitor path while serving operational users.

## Open questions

- Do not introduce a downloaded font or expand the profile theme catalog further without a separate design decision.
- Production domain and final public URL branding are TBD.
- Maximum links per profile is TBD.
- Setup-link expiry, resend, and invalidation behavior are TBD.
- Email verification and password reset remain deferred; final pre-production treatment is TBD.
- Transactional email provider is TBD; invitation UI must remain provider-agnostic.
- Customer account email-change behavior is TBD.
- Generic support/contact destination is TBD.
- Unique-view calculation and privacy-preserving retention window are TBD.
- Launch jurisdiction, privacy notice, analytics disclosure/consent, and deleted-data retention period are TBD.
- Vercel/Convex production plan, monitoring, backups, recovery, and incident-response design are TBD.
- Exact QR-generation library and output limits are TBD.
- Exact measurement method for “usable within 2 seconds on normal 4G” is TBD.
- Pilot size and adoption threshold are TBD.

No design decision here changes spec.md. Requests for rich content, custom domains, team profiles, payments, official identity verification, customer card claiming, or native apps require a specification change rather than an implicit design addition.
