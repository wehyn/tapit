# Required onboarding website and immediate editor guide

Issue: https://github.com/wehyn/tapit/issues/227
Status: Approved by the user in conversation after confirming direct profile customization and removal of the confirmation popup.
Branch: `t3/onboarding-website-required`

## Experience

On `/onboarding`, display the profile fields in this order: Display name (required), Website (required), Bio or role (optional). Keep existing display-name and bio limits. Require a valid HTTPS website without embedded credentials, using the existing website validation rules and clear error feedback. Update explanatory copy and the onboarding preview to reflect the website link.

Apply the same required website and optional bio during deterministic local-demo signup and Demo reset re-onboarding. In local demo signup and reset forms, retain their existing profile-address/slug field after the Display name, Website, and Bio fields.

Successful onboarding saves the website in the profile website field and creates one enabled link labeled “Website” at the start of the profile's links. The link uses the validated website destination and the existing website icon convention. Create the profile and link together; retries or repeated submissions must not duplicate the link or reset subsequent edits. The profile remains a private draft, ready for the owner to publish explicitly without adding another link.

Remove the existing “Profile created” confirmation popup and redirect directly to profile customization after successful onboarding. When the editor opens, start the existing customer navigation guide as soon as its targets are ready. Remove automatic opening of the publication requirements popup on first editor visit. If a customer later clicks Publish with unmet requirements, retain the existing validation and requirements feedback. Keep the guide's existing advance, skip, completion persistence, keyboard, desktop, and mobile behavior.

Preserve card setup return paths and attach/skip behavior. For a card-return journey, show the guide when the customer reaches the workspace; do not interrupt the card attachment screen with workspace guidance.

## Data and mode coverage

Enforce the required website on the server as well as in the form. Apply equivalent website/link creation in Convex onboarding, deterministic local-demo signup, and Demo account onboarding after reset. Preserve existing demo authentication and slug behavior. Existing profiles and their links are not migrated or reordered. Editing the website field after onboarding does not introduce a new ongoing synchronization contract with the generated link; it remains an ordinary editable link.

## Acceptance and verification

- Empty, malformed, non-HTTPS, and credential-bearing websites cannot complete onboarding.
- The form order is Display name, Website, Bio; bio remains optional.
- Deterministic local-demo signup and Demo reset onboarding also require Website and accept an optional Bio while retaining their existing profile-address field.
- Successful onboarding saves the profile website and exactly one enabled first link with the same destination.
- The profile can be published immediately and the website link appears in its public links after publication.
- Successful onboarding redirects directly to profile customization without a “Profile created” popup; the publication requirements popup does not open automatically on editor entry.
- The existing guide starts when the editor is ready and retains its completion and skip behavior on desktop and mobile.
- Explicit Publish still explains unmet requirements for incomplete profiles.
- Repeated submissions do not create duplicate profiles or links.
- Card setup return paths and Demo reset onboarding remain functional.

Implementation verification will use focused E2E journeys in local demo, appropriate Convex coverage for required website and atomic/idempotent link creation, `npm run test:e2e:demo`, and `npm run verify`. Preview/live evidence remains separate and must follow the documented non-production environment gates. Update product requirements and the changelog with the implementation.
