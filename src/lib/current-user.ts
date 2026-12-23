import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { findUserById } from "@/core/repositories/users";
import { getDb } from "@/db/client";
import { env } from "./env";
import { SESSION_COOKIE, verifySession } from "./session";

/** For pages. A valid cookie for a deleted account also goes to log in. */
export async function requirePageUser() {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const userId = token ? await verifySession(token, env().SESSION_SECRET) : null;
  const user = userId ? await findUserById(getDb(), userId) : undefined;
  if (!user) redirect("/login");
  return user;
}
