/**
 * Prints a link that signs the first admin in without Google. Works for 10 minutes.
 * For the very first sign-in, or when Google login is broken.
 *   npm run admin:login                              -> http://localhost:3000
 *   npm run admin:login -- https://your-app.vercel.app   (AUTH_SECRET here must match the live site's)
 */
import { config } from "dotenv";
config({ path: ".env.local", quiet: true });
config({ quiet: true });

async function main() {
  const { ADMIN_LINK_MINUTES, createAdminLink } = await import("../src/lib/auth");
  const site = (process.argv[2] ?? "http://localhost:3000").replace(/\/+$/, "");
  console.log(`\nOpen this within ${ADMIN_LINK_MINUTES} minutes. Don't share it: it signs in as the admin.\n\n${site}${await createAdminLink()}\n`);
}

main();
