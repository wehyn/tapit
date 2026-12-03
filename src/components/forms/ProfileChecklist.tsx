import Link from "next/link";

import type { ProfileContent } from "@/lib/domain";
import { profileChecklistSteps } from "@/lib/profile-checklist";
import { Icon, type IconName } from "@/components/ui/Icon";
import { tileClass } from "@/components/ui/Tile";

const stepIcons: Record<string, IconName> = {
  photo: "upload",
  name: "user",
  links: "link",
  look: "sliders",
  publish: "eye",
};

export function ProfileChecklist({
  draft,
  published,
}: {
  draft: ProfileContent;
  published: boolean;
}) {
  const step = profileChecklistSteps(draft, published).find((item) => !item.done);
  if (!step) return null;

  const content = (
    <>
      <span className="grid size-10 shrink-0 place-items-center rounded-control bg-tapit-soft-surface text-tapit-ink">
        <Icon className="size-5" name={stepIcons[step.id] ?? "plus"} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-xs font-semibold text-tapit-muted">Next</span>
        <span className="text-sm font-semibold">{step.label}</span>
      </span>
    </>
  );

  if (step.href) {
    return (
      <Link
        className={`${tileClass("white")} text-tapit-ink hover:text-tapit-accent-strong`}
        href={step.href}
      >
        {content}
        <Icon className="size-4" name="caretRight" />
      </Link>
    );
  }

  return <div className={tileClass("white")}>{content}</div>;
}
