// Prints the links to share.
//
// While only Kiwimbi accounts can open the site (one deployment): the sign-in link, Google's
// account chooser, which then opens the web app as the viewer's Kiwimbi account. The bare /exec
// link fails for anyone not already signed in to Kiwimbi in that browser: Google shows "the file
// you have requested does not exist" and offers no sign-in. This link asks them to pick or sign
// in to an account first, so it also works from a personal Chrome profile (they add their Kiwimbi
// account once; their personal one stays). Same logic as signInUrl() in server/access.ts.
//
// Once the story is public (npm run deploy -- --public): the public link (no sign-in; point
// data.kiwimbi.org here) and the staff sign-in link (the second deployment, Kiwimbi accounts
// only), which the story's "Staff sign in" button also uses.
//
//   npm run link                 (uses the IDs saved in .clasp-deployment and .clasp-staff-deployment)
//   npm run link -- <deploymentId>
// KIWIMBI_DOMAIN overrides the Workspace domain (default kiwimbi.org).

import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const DEFAULT_DOMAIN = 'kiwimbi.org';

export function signInLink(deploymentId, domain = process.env.KIWIMBI_DOMAIN || DEFAULT_DOMAIN) {
  const app = `https://script.google.com/a/macros/${domain}/s/${deploymentId}/exec`;
  return `https://accounts.google.com/AccountChooser?continue=${encodeURIComponent(app)}`;
}

/** The plain link: opens without a sign-in when the deployment is open to anyone. */
export function publicLink(deploymentId) {
  return `https://script.google.com/macros/s/${deploymentId}/exec`;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const clean = (s) => String(s ?? '').replace(/[^A-Za-z0-9_-]/g, '');
  const readId = (file) => (existsSync(resolve(root, file)) ? clean(readFileSync(resolve(root, file), 'latin1')) : '');
  const valid = (s) => /^[A-Za-z0-9_-]{20,}$/.test(s);
  const id = clean(process.argv[2]) || clean(process.env.KIWIMBI_DEPLOYMENT_ID) || readId('.clasp-deployment');
  const staffId = clean(process.env.KIWIMBI_STAFF_DEPLOYMENT_ID) || readId('.clasp-staff-deployment');
  if (!valid(id)) {
    console.error('No deployment ID yet. Run "npm run deploy -- <deploymentId>" once, or "npm run link -- <deploymentId>".');
    process.exit(1);
  }
  if (valid(staffId)) {
    console.log(`Public link (no sign-in; point data.kiwimbi.org here):\n  ${publicLink(id)}`);
    console.log(`Staff sign-in (Kiwimbi accounts; managers get the dashboard):\n  ${signInLink(staffId)}`);
  } else {
    console.log(signInLink(id));
  }
}
