import {
  DEFAULT_SETTINGS, getState, applyRules, rootDomain, hostFromUrl,
  siteStatus, isAllowed, getAllCookies, removeCookie, removeCookies, disallowedCookies,
} from './lib.js';
import { cookieKey } from './classify.js';

// Les règles sont réappliquées une par une pour éviter les écritures entremêlées.
let queue = Promise.resolve();
const scheduleApply = () =>
  (queue = queue.then(applyRules).catch((err) => console.error('Cookie Garde :', err)));

let stateCache = null;
const cachedState = () => (stateCache ??= getState());

chrome.runtime.onInstalled.addListener(async ({ reason }) => {
  const { settings } = await chrome.storage.local.get('settings');
  if (!settings) await chrome.storage.local.set({ settings: DEFAULT_SETTINGS });
  scheduleApply();
  seedSeen();
  if (reason === 'install') {
    chrome.tabs.create({ url: chrome.runtime.getURL('manager.html#bienvenue') });
  }
});

chrome.runtime.onStartup.addListener(() => {
  scheduleApply();
  seedSeen();
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return;
  stateCache = null;
  if (changes.settings || changes.allowed || changes.denied) {
    scheduleApply();
    refreshBadges();
  }
  const s = changes.settings;
  if (s?.newValue?.autoClean && !s?.oldValue?.autoClean) {
    disallowedCookies().then(removeCookies).catch(() => {});
  }
});

// ---------- Historique des sites bloqués visités ----------

const MAX_LOG = 300;

async function logBlockedVisit(domain) {
  const { blockedLog = {} } = await chrome.storage.local.get('blockedLog');
  const prev = blockedLog[domain] || { visits: 0 };
  blockedLog[domain] = { visits: prev.visits + 1, last: Date.now() };
  const keys = Object.keys(blockedLog);
  if (keys.length > MAX_LOG) {
    keys.sort((a, b) => blockedLog[a].last - blockedLog[b].last)
      .slice(0, keys.length - MAX_LOG)
      .forEach((k) => delete blockedLog[k]);
  }
  await chrome.storage.local.set({ blockedLog });
}

// ---------- Badge de l'icône ----------

async function updateBadge(tab) {
  if (!tab?.id) return;
  const tabId = tab.id;
  try {
    const host = hostFromUrl(tab.url || '');
    if (!host) {
      await chrome.action.setBadgeText({ tabId, text: '' });
      await chrome.action.setTitle({ tabId, title: 'Cookie Garde' });
      return;
    }
    const domain = rootDomain(host);
    const { allowed } = siteStatus(domain, await cachedState());
    if (allowed) {
      const n = (await getAllCookies({ domain })).length;
      await chrome.action.setBadgeBackgroundColor({ tabId, color: '#2e7d32' });
      await chrome.action.setBadgeText({ tabId, text: n ? (n > 99 ? '99+' : String(n)) : '' });
    } else {
      await chrome.action.setBadgeBackgroundColor({ tabId, color: '#c62828' });
      await chrome.action.setBadgeText({ tabId, text: '✕' });
    }
    await chrome.action.setTitle({
      tabId,
      title: `Cookie Garde — ${domain} : cookies ${allowed ? 'autorisés' : 'bloqués'}`,
    });
  } catch {
    // onglet fermé entre-temps
  }
}

async function refreshBadges() {
  const tabs = await chrome.tabs.query({ active: true });
  tabs.forEach(updateBadge);
}

chrome.tabs.onUpdated.addListener(async (tabId, info, tab) => {
  if (info.url) updateBadge(tab);
  if (info.status !== 'complete') return;
  updateBadge(tab);
  const host = hostFromUrl(tab.url || '');
  if (!host) return;
  const domain = rootDomain(host);
  if (!isAllowed(domain, await cachedState())) logBlockedVisit(domain);
});

chrome.tabs.onActivated.addListener(({ tabId }) => {
  chrome.tabs.get(tabId).then(updateBadge).catch(() => {});
});

// ---------- Date d'apparition des cookies ----------
// Chrome ne fournit pas la date de création d'un cookie : on note la première fois qu'on le voit.
// 0 = déjà présent avant que l'extension ne commence le suivi.

let seenCache = null;
let seenTimer;

async function loadSeen() {
  seenCache ??= (await chrome.storage.local.get('seen')).seen || {};
  return seenCache;
}

function saveSeenSoon() {
  clearTimeout(seenTimer);
  seenTimer = setTimeout(() => chrome.storage.local.set({ seen: seenCache }), 800);
}

async function trackSeen(cookie, removed, cause) {
  const seen = await loadSeen();
  const key = cookieKey(cookie);
  if (removed) {
    // « overwrite » = simple mise à jour de la valeur : le cookie reste le même.
    if (cause !== 'overwrite' && key in seen) {
      delete seen[key];
      saveSeenSoon();
    }
  } else if (!(key in seen)) {
    seen[key] = Date.now();
    saveSeenSoon();
  }
}

/** Marque les cookies déjà présents et oublie ceux qui ont disparu. */
async function seedSeen() {
  const seen = await loadSeen();
  const present = new Set();
  for (const c of await getAllCookies()) {
    const key = cookieKey(c);
    present.add(key);
    if (!(key in seen)) seen[key] = 0;
  }
  for (const key of Object.keys(seen)) if (!present.has(key)) delete seen[key];
  saveSeenSoon();
}

// ---------- Nettoyage automatique ----------

let badgeTimer;
chrome.cookies.onChanged.addListener(async ({ removed, cookie, cause }) => {
  trackSeen(cookie, removed, cause).catch(() => {});
  if (!removed) {
    const state = await cachedState();
    if (state.settings.autoClean && !isAllowed(rootDomain(cookie.domain), state)) {
      removeCookie(cookie).catch(() => {});
    }
  }
  clearTimeout(badgeTimer);
  badgeTimer = setTimeout(refreshBadges, 500);
});
