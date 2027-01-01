import { describe, expect, it } from "vitest";

import { validateDraftSafety } from "../../convex/validators";
import { DEFAULT_WARM_STUDIO_CUSTOMIZATION } from "../../src/lib/profile-customization";

describe("server draft safety", () => {
  const draft = {
    name: "Night profile",
    slug: "night-profile",
    links: [{ id: "site", label: "Site", destination: "https://example.com", enabled: true }],
  };

  it.each(["night", "paper"] as const)(
    "accepts any valid identity color on %s and still rejects an invalid one",
    (theme) => {
      const withNameColor = (hex: string) => ({
        ...draft,
        theme,
        customization: {
          ...DEFAULT_WARM_STUDIO_CUSTOMIZATION,
          identityColors: { name: { kind: "custom" as const, hex } },
        },
      });
      // Low contrast is corrected when the profile renders, so it no longer blocks a save.
      expect(validateDraftSafety(withNameColor("#ffffff"))).toEqual([]);
      expect(validateDraftSafety(withNameColor("#fff"))).toContain(
        "The profile name color is invalid.",
      );
    },
  );
});
