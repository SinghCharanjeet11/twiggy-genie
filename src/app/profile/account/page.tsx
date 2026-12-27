import type { Metadata } from "next";
import { DeleteAccount, LogOutButton } from "@/components/account-actions";
import { isDemoEmail } from "@/core/domain/demo";
import { requirePageUser } from "@/lib/current-user";

export const metadata: Metadata = { title: "Account" };

export default async function AccountPage() {
  const user = await requirePageUser();

  return (
    <>
      <h1 className="text-3xl font-bold tracking-tight">Account</h1>
      <dl className="mt-6 mb-6 grid gap-4">
        <div>
          <dt className="text-muted">Name</dt>
          <dd className="font-medium break-words">{user.name}</dd>
        </div>
        <div>
          <dt className="text-muted">Email</dt>
          <dd className="font-medium break-words">{user.email}</dd>
        </div>
      </dl>
      <LogOutButton />
      <section className="mt-12 border-t border-line pt-8">
        <h2 className="text-2xl font-bold tracking-tight">Delete account</h2>
        {isDemoEmail(user.email) ? (
          <p className="mt-1 max-w-[60ch] text-muted">
            This is a shared demo account, so it can&rsquo;t be deleted. Accounts you create
            yourself can be.
          </p>
        ) : (
          <>
            <p className="mt-1 mb-5 max-w-[60ch] text-muted">
              This removes your profile, chats, cart, order history and assistant tokens. It
              can&rsquo;t be undone.
            </p>
            <DeleteAccount />
          </>
        )}
      </section>
    </>
  );
}
