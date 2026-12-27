"use client";

import { Plug, UserRound, Utensils } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

const SECTIONS = [
  { href: "/profile", label: "Food profile", Icon: Utensils },
  { href: "/profile/assistants", label: "Assistants", Icon: Plug },
  { href: "/profile/account", label: "Account", Icon: UserRound },
];

/** A sidebar on wide screens, a row of tabs on phones. */
export function ProfileNav() {
  const path = usePathname();
  return (
    <nav aria-label="Profile sections">
      <ul className="grid grid-cols-3 gap-1 border-b border-line pb-3 md:sticky md:top-6 md:grid-cols-1 md:border-0 md:pb-0">
        {SECTIONS.map(({ href, label, Icon }) => (
          <li key={href}>
            <Link
              href={href}
              aria-current={path === href ? "page" : undefined}
              className="flex min-h-11 items-center justify-center gap-3 rounded-lg px-2 font-medium text-muted transition-colors duration-150 hover:bg-sunken hover:text-ink aria-[current=page]:bg-sunken aria-[current=page]:text-leaf md:justify-start md:px-3"
            >
              <Icon aria-hidden className="hidden size-5 shrink-0 md:block" />
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
