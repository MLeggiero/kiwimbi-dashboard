import type { Config } from './config';

/**
 * manager: the dashboard and all its data, Data health and reporter names included. Everyone
 *   in MANAGER_EMAILS, and everyone else allowed to sign in when DASHBOARD_ACCESS is domain.
 *   (Maintenance checks the MANAGER_EMAILS list itself, not this role.)
 * viewer: anyone else allowed to sign in. The story.
 * public: anyone at all, while PUBLIC_STORY is yes. The story, anonymously.
 */
export type Role = 'manager' | 'viewer' | 'public';
export type DenyReason = 'no_identity' | 'wrong_domain' | 'not_on_list' | 'not_configured';

export interface AuthResult {
  ok: boolean;
  email: string;
  role?: Role;
  reason?: DenyReason;
}

/**
 * A link that opens Google's sign-in / account chooser and then returns to the web app.
 * Signed out, or signed in only with a personal account, a domain-only web app link shows
 * Google's "file does not exist" page with no way to sign in; this link asks for an account
 * first. The `/a/macros/<domain>/` form makes Google use that domain's account when the
 * browser holds several.
 */
export function signInUrl(appUrl: string, domain: string): string {
  let url = appUrl.split(/[?#]/)[0];
  if (domain) url = url.replace(/\/(?:a\/macros\/[^/]+|macros)\/(?:u\/\d+\/)?s\//, `/a/macros/${domain}/s/`);
  return `https://accounts.google.com/AccountChooser?continue=${encodeURIComponent(url)}`;
}

/**
 * Who may read the story (the page and its numbers, never names or report counts): anyone
 * authorize() lets in, with their role; and, while PUBLIC_STORY is on, everyone else as an
 * anonymous reader, whatever account they use, if any. Their email is never passed on.
 */
export function storyAccess(auth: AuthResult, cfg: Pick<Config, 'publicStory'>): AuthResult {
  if (auth.ok) return auth;
  return cfg.publicStory ? { ok: true, email: '', role: 'public' } : auth;
}

/**
 * Decides whether a signed-in Google account may see the dashboard. Fails closed:
 * - no visible identity (e.g. a deployment opened to outside accounts) is always denied;
 * - with neither ALLOWED_DOMAIN nor ALLOWED_EMAILS set, only managers get in.
 */
export function authorize(rawEmail: string, cfg: Pick<Config, 'allowedDomain' | 'allowedEmails' | 'managerEmails' | 'dashboardAccess'>): AuthResult {
  const email = (rawEmail || '').trim().toLowerCase();
  if (!email) return { ok: false, email, reason: 'no_identity' };
  if (cfg.allowedDomain && !email.endsWith('@' + cfg.allowedDomain)) return { ok: false, email, reason: 'wrong_domain' };
  if (cfg.managerEmails.includes(email)) return { ok: true, email, role: 'manager' };
  const role: Role = cfg.dashboardAccess === 'domain' ? 'manager' : 'viewer';
  if (cfg.allowedEmails.length) {
    return cfg.allowedEmails.includes(email) ? { ok: true, email, role } : { ok: false, email, reason: 'not_on_list' };
  }
  if (!cfg.allowedDomain) return { ok: false, email, reason: 'not_configured' };
  return { ok: true, email, role };
}
