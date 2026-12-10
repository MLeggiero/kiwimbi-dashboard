import { describe, expect, it } from 'vitest';
import { authorize, signInUrl, storyAccess } from '../server/access';
import { publicLink, signInLink } from '../scripts/signin-link.mjs';
import { staffAppUrl } from '../scripts/build-server.mjs';
import { readConfig } from '../server/config';

const cfg = readConfig({ ALLOWED_DOMAIN: '@Kiwimbi.org', MANAGER_EMAILS: 'Boss@kiwimbi.org, ops@kiwimbi.org' });

describe('readConfig', () => {
  it('normalizes settings and applies defaults', () => {
    expect(cfg.allowedDomain).toBe('kiwimbi.org');
    expect(cfg.managerEmails).toEqual(['boss@kiwimbi.org', 'ops@kiwimbi.org']);
    expect(cfg.responsesTab).toBe('Form Responses');
    expect(cfg.cacheSeconds).toBe(600);
    expect(cfg.timezone).toBe('Africa/Nairobi');
    expect(readConfig({ CACHE_SECONDS: '5' }).cacheSeconds).toBe(60);
    expect(readConfig({ CACHE_SECONDS: '999999' }).cacheSeconds).toBe(21600);
  });

  it('keeps the dashboard to managers unless DASHBOARD_ACCESS says domain', () => {
    expect(cfg.dashboardAccess).toBe('managers');
    for (const v of ['domain', ' Domain ', 'DOMAIN']) expect(readConfig({ DASHBOARD_ACCESS: v }).dashboardAccess, v).toBe('domain');
    for (const v of ['', 'managers', 'all', 'everyone', 'kiwimbi.org', 'domains']) expect(readConfig({ DASHBOARD_ACCESS: v }).dashboardAccess, v).toBe('managers');
  });

  it('keeps the story private unless PUBLIC_STORY says yes', () => {
    expect(cfg.publicStory).toBe(false);
    for (const v of ['yes', 'Yes ', 'TRUE', 'on', '1']) expect(readConfig({ PUBLIC_STORY: v }).publicStory, v).toBe(true);
    for (const v of ['', 'no', 'false', 'off', '0', 'yes please']) expect(readConfig({ PUBLIC_STORY: v }).publicStory, v).toBe(false);
  });
});

describe('authorize', () => {
  it('always denies when no identity is visible', () => {
    expect(authorize('', cfg)).toMatchObject({ ok: false, reason: 'no_identity' });
  });

  it('enforces the domain, even for listed managers', () => {
    expect(authorize('someone@gmail.com', cfg)).toMatchObject({ ok: false, reason: 'wrong_domain' });
    expect(authorize('boss@kiwimbi.org.evil.com', cfg)).toMatchObject({ ok: false, reason: 'wrong_domain' });
    expect(authorize('boss@kiwimbi.org', readConfig({ ALLOWED_DOMAIN: 'other.org', MANAGER_EMAILS: 'boss@kiwimbi.org' }))).toMatchObject({ ok: false });
  });

  it('assigns roles', () => {
    expect(authorize('Boss@Kiwimbi.org', cfg)).toMatchObject({ ok: true, role: 'manager', email: 'boss@kiwimbi.org' });
    expect(authorize('staff@kiwimbi.org', cfg)).toMatchObject({ ok: true, role: 'viewer' });
  });

  it('gives everyone allowed to sign in the whole dashboard when DASHBOARD_ACCESS is domain', () => {
    const domain = readConfig({ ALLOWED_DOMAIN: 'kiwimbi.org', MANAGER_EMAILS: 'boss@kiwimbi.org', DASHBOARD_ACCESS: 'domain' });
    expect(authorize('staff@kiwimbi.org', domain)).toMatchObject({ ok: true, role: 'manager' });
    expect(authorize('boss@kiwimbi.org', domain)).toMatchObject({ ok: true, role: 'manager' });
    expect(authorize('someone@gmail.com', domain)).toMatchObject({ ok: false, reason: 'wrong_domain' });
    expect(authorize('', domain)).toMatchObject({ ok: false, reason: 'no_identity' });
    const listed = readConfig({ ALLOWED_DOMAIN: 'kiwimbi.org', ALLOWED_EMAILS: 'a@kiwimbi.org', DASHBOARD_ACCESS: 'domain' });
    expect(authorize('a@kiwimbi.org', listed)).toMatchObject({ ok: true, role: 'manager' });
    expect(authorize('b@kiwimbi.org', listed)).toMatchObject({ ok: false, reason: 'not_on_list' });
  });

  it('honors an explicit allow list', () => {
    const listed = readConfig({ ALLOWED_DOMAIN: 'kiwimbi.org', ALLOWED_EMAILS: 'a@kiwimbi.org', MANAGER_EMAILS: 'm@kiwimbi.org' });
    expect(authorize('a@kiwimbi.org', listed)).toMatchObject({ ok: true, role: 'viewer' });
    expect(authorize('b@kiwimbi.org', listed)).toMatchObject({ ok: false, reason: 'not_on_list' });
    expect(authorize('m@kiwimbi.org', listed)).toMatchObject({ ok: true, role: 'manager' });
  });

  it('fails closed when access has not been configured', () => {
    expect(authorize('anyone@kiwimbi.org', readConfig({}))).toMatchObject({ ok: false, reason: 'not_configured' });
    expect(authorize('m@kiwimbi.org', readConfig({ MANAGER_EMAILS: 'm@kiwimbi.org' }))).toMatchObject({ ok: true, role: 'manager' });
  });
});

describe('storyAccess', () => {
  const open = readConfig({ ALLOWED_DOMAIN: 'kiwimbi.org', MANAGER_EMAILS: 'boss@kiwimbi.org', PUBLIC_STORY: 'yes' });

  it('lets everyone read the story while it is public, as an anonymous reader', () => {
    for (const email of ['', 'someone@gmail.com']) {
      expect(storyAccess(authorize(email, open), open)).toEqual({ ok: true, email: '', role: 'public' });
    }
  });

  it('keeps signed-in roles', () => {
    expect(storyAccess(authorize('boss@kiwimbi.org', open), open)).toMatchObject({ ok: true, role: 'manager' });
    expect(storyAccess(authorize('staff@kiwimbi.org', open), open)).toMatchObject({ ok: true, role: 'viewer' });
  });

  it('changes nothing while the story is private', () => {
    expect(storyAccess(authorize('', cfg), cfg)).toMatchObject({ ok: false, reason: 'no_identity' });
    expect(storyAccess(authorize('someone@gmail.com', cfg), cfg)).toMatchObject({ ok: false, reason: 'wrong_domain' });
  });
});

describe('signInUrl', () => {
  const chooser = 'https://accounts.google.com/AccountChooser?continue=';
  const domainApp = 'https://script.google.com/a/macros/kiwimbi.org/s/AKfycbTEST/exec';

  it('sends viewers through the account chooser to the domain form of the link', () => {
    for (const app of [
      'https://script.google.com/macros/s/AKfycbTEST/exec',
      'https://script.google.com/macros/u/1/s/AKfycbTEST/exec?x=1',
      'https://script.google.com/a/macros/other.org/s/AKfycbTEST/exec#top',
      domainApp,
    ]) {
      expect(signInUrl(app, 'kiwimbi.org')).toBe(chooser + encodeURIComponent(domainApp));
    }
  });

  it('keeps the link as is when no domain is configured', () => {
    expect(signInUrl('https://script.google.com/macros/s/AKfycbTEST/exec', '')).toBe(chooser + encodeURIComponent('https://script.google.com/macros/s/AKfycbTEST/exec'));
  });

  it('matches the link printed by npm run link', () => {
    expect(signInLink('AKfycbTEST', 'kiwimbi.org')).toBe(chooser + encodeURIComponent(domainApp));
  });

  it('builds the staff link into the code only from a real deployment ID', () => {
    const id = 'AKfycbSTAFF0123456789';
    expect(staffAppUrl(id)).toBe(publicLink(id));
    expect(signInUrl(staffAppUrl(id), 'kiwimbi.org')).toBe(signInLink(id, 'kiwimbi.org'));
    for (const bad of ['', 'short', 'AKfycb/../evil01234567890', 'AKfycb"01234567890123']) expect(staffAppUrl(bad), bad).toBe('');
  });
});
