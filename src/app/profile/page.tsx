import type { Metadata } from "next";
import { ProfileForm } from "@/components/profile-form";
import type { Allergen, Diet } from "@/core/domain/types";
import { getProfile } from "@/core/repositories/users";
import { getDb } from "@/db/client";
import { requirePageUser } from "@/lib/current-user";

export const metadata: Metadata = { title: "Food profile" };

export default async function ProfilePage() {
  const user = await requirePageUser();
  const profile = await getProfile(getDb(), user.id);
  if (!profile) return null;

  return (
    <>
      <h1 className="text-3xl font-bold tracking-tight">Food profile</h1>
      <p className="mt-1 mb-8 text-muted">Genie uses this for every search and order.</p>
      <ProfileForm
        initial={{
          diet: profile.diet as Diet,
          allergens: profile.allergens as Allergen[],
          city: profile.city,
          addressLine: profile.addressLine,
          budget: profile.defaultBudget?.toString() ?? "",
        }}
      />
    </>
  );
}
