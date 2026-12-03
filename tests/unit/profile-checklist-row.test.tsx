import { render, screen } from "@testing-library/react";
import type { AnchorHTMLAttributes } from "react";
import { describe, expect, it, vi } from "vitest";

import { ProfileChecklist } from "@/components/forms/ProfileChecklist";
import type { ProfileContent } from "@/lib/domain";

vi.mock("next/link", () => ({
  default: ({ children, href, ...props }: AnchorHTMLAttributes<HTMLAnchorElement>) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

const namedProfile: ProfileContent = {
  name: "Mara",
  slug: "mara",
  bio: "Designer",
  links: [],
};

const threeLinks = [
  { id: "a", label: "A", destination: "https://a.example", enabled: true },
  { id: "b", label: "B", destination: "https://b.example", enabled: true },
  { id: "c", label: "C", destination: "https://c.example", enabled: true },
] satisfies ProfileContent["links"];

describe("ProfileChecklist", () => {
  it("shows only the first unfinished step", () => {
    render(<ProfileChecklist draft={{ ...namedProfile, imageUrl: "/a.png" }} published />);

    expect(screen.getByText("Next")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Add three links/ })).toHaveAttribute(
      "href",
      "/app/links",
    );
    expect(screen.queryByText("Choose a look")).not.toBeInTheDocument();
    expect(screen.queryByText("Finish your profile")).not.toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  });

  it("moves on to the look step once three links are enabled", () => {
    render(
      <ProfileChecklist
        draft={{ ...namedProfile, imageUrl: "/a.png", links: threeLinks }}
        published
      />,
    );

    expect(screen.getByRole("link", { name: /Choose a look/ })).toHaveAttribute(
      "href",
      "/app/customize",
    );
    expect(screen.queryByRole("link", { name: /Add three links/ })).not.toBeInTheDocument();
  });

  it("keeps an on-page step as text", () => {
    render(<ProfileChecklist draft={namedProfile} published={false} />);

    expect(screen.getByText("Add a photo")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Add a photo/ })).not.toBeInTheDocument();
  });

  it("hides the row when every step is done", () => {
    render(
      <ProfileChecklist
        draft={{
          ...namedProfile,
          imageUrl: "/a.png",
          customization: { preset: "paper" } as ProfileContent["customization"],
          links: threeLinks,
        }}
        published
      />,
    );

    expect(screen.queryByText("Next")).not.toBeInTheDocument();
  });
});
