import { ProfileEditor } from "@/components/forms/ProfileEditor";
import { parseProfileCustomizationCategory } from "@/lib/profile-workspace";

export default async function CustomerCustomizePage({
  searchParams,
}: {
  searchParams: Promise<{ section?: string | string[] }>;
}) {
  const { section } = await searchParams;
  return (
    <ProfileEditor
      initialCustomizationCategory={parseProfileCustomizationCategory(section)}
      view="customize"
    />
  );
}
