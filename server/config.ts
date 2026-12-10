// All deployment-specific settings live in Script Properties
// (Apps Script editor > Project Settings > Script Properties), never in code.

export interface Config {
  sheetId: string;
  responsesTab: string;
  nameMapTab: string;
  termsTab: string;
  targetsTab: string;
  /** Optional 'YYYY-MM-DD': the dashboard leaves out everything before it (the current round of reporting). */
  dataStart: string | null;
  /** e.g. 'kiwimbi.org': viewers must sign in with an address in this domain. */
  allowedDomain: string | null;
  /** Optional: when set, only these addresses (plus managers) may view. */
  allowedEmails: string[];
  /** May see the dashboard, reporter names and the Data health page. */
  managerEmails: string[];
  /**
   * Who gets the dashboard and all its data (Data health and reporter names included).
   * 'managers' (the default): MANAGER_EMAILS only. 'domain' (set DASHBOARD_ACCESS = domain):
   * everyone allowed to sign in (everyone at ALLOWED_DOMAIN, or on ALLOWED_EMAILS when that is
   * set). Maintenance (checkSetup, installTriggers) stays with MANAGER_EMAILS either way.
   */
  dashboardAccess: 'managers' | 'domain';
  /**
   * PUBLIC_STORY = yes: the story is open to everyone, signed in or not. The dashboard, names
   * and report counts still need a manager's sign-in. Off unless set, so nothing is public by
   * accident, and turning it off again takes effect at once, without a deploy.
   */
  publicStory: boolean;
  cacheSeconds: number;
  timezone: string;
}

const list = (v: string | undefined) =>
  (v ?? '')
    .split(/[\s,;]+/)
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

export function readConfig(props: Record<string, string | undefined>): Config {
  const seconds = Number(props.CACHE_SECONDS);
  return {
    sheetId: (props.SHEET_ID ?? '').trim(),
    responsesTab: props.RESPONSES_TAB?.trim() || 'Form Responses',
    nameMapTab: props.NAME_MAP_TAB?.trim() || 'Name Mappings',
    termsTab: props.TERMS_TAB?.trim() || 'Dashboard Terms',
    targetsTab: props.TARGETS_TAB?.trim() || 'Dashboard Targets',
    dataStart: /^\d{4}-\d{2}-\d{2}$/.test(props.DATA_START?.trim() ?? '') ? props.DATA_START!.trim() : null,
    allowedDomain: (props.ALLOWED_DOMAIN ?? '').trim().replace(/^@/, '').toLowerCase() || null,
    allowedEmails: list(props.ALLOWED_EMAILS),
    managerEmails: list(props.MANAGER_EMAILS),
    publicStory: /^(yes|true|on|1)$/i.test(props.PUBLIC_STORY?.trim() ?? ''),
    dashboardAccess: /^domain$/i.test(props.DASHBOARD_ACCESS?.trim() ?? '') ? 'domain' : 'managers',
    cacheSeconds: Number.isFinite(seconds) && seconds > 0 ? Math.min(21600, Math.max(60, Math.round(seconds))) : 600,
    timezone: props.TIMEZONE?.trim() || 'Africa/Nairobi',
  };
}
