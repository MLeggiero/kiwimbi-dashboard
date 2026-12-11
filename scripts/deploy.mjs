// One-step update of the live web app: checks and builds the code, uploads it, saves it as a
// new version, and points the existing deployment at that version, so the link people already
// use serves the update. (Uploading alone only changes the editor copy; every deployment stays
// on the version it was deployed with.)
//
// Once the story is public there are two deployments of the same code:
// - the main one, the link data.kiwimbi.org points to: open to anyone, no sign-in ("Who has
//   access: Anyone"). The server shows the story there to people who aren't signed in only
//   while the PUBLIC_STORY Script Property is "yes"; otherwise they get a sign-in page.
// - the staff one: Kiwimbi accounts only, as before. "Staff sign in" leads there, and managers
//   get the dashboard.
// Who may open a deployment is saved with each version (appsscript.json), so every update
// saves one version for each. The staff one is saved last, so the editor copy keeps the
// Kiwimbi-only setting. Make the switch once with:  npm run deploy -- --public
//
// The deployment IDs stay out of the repository. The first time, pass the main one on the
// command line (npm run deploy -- <deploymentId>); it is saved in .clasp-deployment (git-ignored)
// for next time. --public creates the staff deployment and saves its ID in
// .clasp-staff-deployment (git-ignored). The KIWIMBI_DEPLOYMENT_ID and
// KIWIMBI_STAFF_DEPLOYMENT_ID environment variables also work. Find IDs with:
// npx clasp list-deployments

import { execSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { publicLink, signInLink } from './signin-link.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const idFile = resolve(root, '.clasp-deployment');
const staffFile = resolve(root, '.clasp-staff-deployment');
// Tolerate files saved by any editor or shell (byte-order marks, UTF-16, stray spaces).
const clean = (s) => String(s ?? '').replace(/[^A-Za-z0-9_-]/g, '');
const valid = (s) => /^[A-Za-z0-9_-]{20,}$/.test(s);
const readId = (file) => (existsSync(file) ? clean(readFileSync(file, 'latin1')) : '');

const args = process.argv.slice(2);
const goPublic = args.includes('--public');
const unknown = args.filter((a) => a.startsWith('-') && a !== '--public');
if (unknown.length) {
  console.error(`Unknown option ${unknown.join(' ')}. Use: npm run deploy [-- <deploymentId>] [-- --public]`);
  process.exit(1);
}
const arg = clean(args.find((a) => !a.startsWith('-')));
const id = arg || clean(process.env.KIWIMBI_DEPLOYMENT_ID) || readId(idFile);
let staffId = clean(process.env.KIWIMBI_STAFF_DEPLOYMENT_ID) || readId(staffFile);

if (!valid(id)) {
  console.error(`No deployment ID yet. Run "npx clasp list-deployments", copy the ID of the web-app deployment
people use (it starts with AKfycb: the part of the link between /s/ and /exec), then run:
  npm run deploy -- <that ID>
It is saved in .clasp-deployment (git-ignored), so next time "npm run deploy" is enough.`);
  process.exit(1);
}
if (arg) writeFileSync(idFile, `${arg}\n`);
if (staffId && !valid(staffId)) {
  console.error('The staff deployment ID in .clasp-staff-deployment (or KIWIMBI_STAFF_DEPLOYMENT_ID) is not valid. Fix or delete it, then try again.');
  process.exit(1);
}
if (staffId === id) {
  console.error('The staff deployment must be a different deployment from the main one. Fix .clasp-staff-deployment, then try again.');
  process.exit(1);
}

const run = (cmd, env = {}) => execSync(cmd, { cwd: root, stdio: 'inherit', env: { ...process.env, ...env } });
const capture = (cmd) => execSync(cmd, { cwd: root, encoding: 'utf8', stdio: ['inherit', 'pipe', 'inherit'] });
const stamp = new Date().toISOString().slice(0, 16).replace('T', ' ');

class Stop extends Error {}

/** Saves the uploaded code as a new version and returns its number. */
function saveVersion(label) {
  const out = capture(`npx clasp create-version "${label}"`);
  const version = /version\s+(\d+)/i.exec(out)?.[1];
  if (!version) throw new Stop(`Couldn't read the new version number from clasp:\n${out}`);
  return version;
}

// "Who has access" for each deployment, written into the uploaded copy of appsscript.json.
const manifestFile = resolve(root, 'dist-gas', 'appsscript.json');
const manifest = JSON.parse(readFileSync(resolve(root, 'server', 'appsscript.json'), 'utf8'));
let uploadedAccess = '';
function upload(access) {
  writeFileSync(manifestFile, `${JSON.stringify({ ...manifest, webapp: { ...manifest.webapp, access } }, null, 2)}\n`);
  run('npx clasp push --force');
  // Only once Google has it: a refused upload (an expired sign-in, say) leaves the editor copy as it was.
  uploadedAccess = access;
}

try {
  if (!staffId && !goPublic) {
    // One deployment, Kiwimbi accounts only.
    run('npm run push');
    const label = `Dashboard update ${stamp}`;
    const version = saveVersion(label);
    run(`npx clasp update-deployment ${id} --versionNumber ${version} --description "${label}"`);
    console.log(`\nDone: the web app now serves version ${version}. Reload any open tabs.`);
    console.log(`Link to share (asks for a Kiwimbi sign-in first):\n  ${signInLink(id)}`);
  } else {
    run('npm run guard');
    if (!staffId) {
      // First time: a new deployment for staff (Kiwimbi accounts only), from this code.
      run('npm run build');
      upload('DOMAIN');
      const version = saveVersion(`Staff sign-in ${stamp}`);
      const out = capture(`npx clasp create-deployment --versionNumber ${version} --description "Kiwimbi staff sign-in (dashboard)"`);
      staffId = /Deployed\s+([A-Za-z0-9_-]{20,})/.exec(out)?.[1] ?? '';
      if (!valid(staffId)) throw new Stop(`Couldn't read the new staff deployment's ID from clasp:\n${out}\nFind it with "npx clasp list-deployments" and save it in .clasp-staff-deployment.`);
      writeFileSync(staffFile, `${staffId}\n`);
      console.log(`\nCreated the staff deployment (saved in .clasp-staff-deployment).`);
      // Build the server code again, now that it can know the staff link.
      run('npm run build:server', { KIWIMBI_STAFF_DEPLOYMENT_ID: staffId });
      run('node scripts/verify-build.mjs');
    } else {
      // The code knows the staff link, so the public story's "Staff sign in" leads there.
      run('npm run build', { KIWIMBI_STAFF_DEPLOYMENT_ID: staffId });
    }

    upload('ANYONE_ANONYMOUS');
    const publicLabel = `Public story ${stamp}`;
    const publicVersion = saveVersion(publicLabel);
    run(`npx clasp update-deployment ${id} --versionNumber ${publicVersion} --description "${publicLabel}"`);
    console.log(`Updated: the public link now serves version ${publicVersion}.`);

    upload('DOMAIN');
    const staffLabel = `Staff dashboard ${stamp}`;
    const staffVersion = saveVersion(staffLabel);
    run(`npx clasp update-deployment ${staffId} --versionNumber ${staffVersion} --description "${staffLabel}"`);
    console.log(`Updated: the staff link now serves version ${staffVersion}.`);

    console.log(`\nDone. Reload any open tabs.`);
    console.log(`Public link (point data.kiwimbi.org here; no sign-in):\n  ${publicLink(id)}`);
    console.log(`Staff sign-in (Kiwimbi accounts; managers get the dashboard):\n  ${signInLink(staffId)}`);
    console.log('People who aren\'t signed in see the story only while the PUBLIC_STORY Script Property is "yes".');
  }
} catch (err) {
  if (err instanceof Stop) console.error(err.message);
  // A failed step can leave the editor copy open to anyone: set it back to Kiwimbi only.
  if (uploadedAccess && uploadedAccess !== 'DOMAIN') {
    try {
      upload('DOMAIN');
    } catch {
      console.error('Also couldn\'t set the editor copy back to Kiwimbi accounts only; run "npm run push" once this is fixed.');
    }
  }
  // The command's own error is already printed above; skip Node's stack trace.
  console.error(`
Deploy stopped (see the error above). A link not reported as "Updated" above is unchanged.
If it mentions invalid_grant or invalid_rapt, clasp's Google sign-in has expired:
  npx clasp login
then run "${goPublic && !readId(staffFile) ? 'npm run deploy -- --public' : 'npm run deploy'}" again.`);
  process.exit(1);
}
