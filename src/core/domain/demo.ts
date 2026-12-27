/** Shared logins, published in the README for anyone trying the app. Nobody may delete them. */
export const DEMO_EMAILS = {
  asha: "asha@demo.twiggy.app",
  kabir: "kabir@demo.twiggy.app",
} as const;

export const isDemoEmail = (email: string) =>
  (Object.values(DEMO_EMAILS) as string[]).includes(email.toLowerCase());
