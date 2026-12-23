/**
 * Creates the demo logins listed in the README. Safe to run again: existing accounts
 * are left alone.
 *
 *   npm run demo-users -- https://your-app.vercel.app
 */
const base = (process.argv[2] ?? "http://localhost:3000").replace(/\/$/, "");
const password = "twiggy-demo-2026";

const DEMO_USERS = [
  {
    name: "Asha",
    email: "asha@demo.twiggy.app",
    profile: { diet: "veg", allergens: ["peanut"], city: "Bengaluru", defaultBudget: 500 },
  },
  {
    name: "Kabir",
    email: "kabir@demo.twiggy.app",
    profile: { diet: "nonveg", allergens: ["shellfish"], city: "Mumbai", defaultBudget: 800 },
  },
];

async function main() {
  for (const user of DEMO_USERS) {
    const res = await fetch(`${base}/api/auth/signup`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...user, password }),
    });
    if (res.status === 201) console.log(`created ${user.email}`);
    else if (res.status === 409) console.log(`exists  ${user.email}`);
    else throw new Error(`${user.email}: HTTP ${res.status} ${await res.text()}`);
  }
}

void main();
