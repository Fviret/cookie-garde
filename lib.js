// Logique partagée entre le service worker, la popup et la page de gestion.

export const DEFAULT_SETTINGS = {
  blockByDefault: true, // bloque les cookies de tout site non autorisé
  autoClean: false,     // supprime aussitôt les cookies posés par un site non autorisé
};

// Suffixes publics à deux niveaux les plus courants (heuristique légère, sans liste PSL complète).
const MULTI_PART_TLDS = new Set([
  'co.uk', 'org.uk', 'ac.uk', 'gov.uk', 'me.uk', 'ltd.uk', 'plc.uk',
  'com.au', 'net.au', 'org.au', 'edu.au', 'gov.au',
  'co.nz', 'org.nz', 'co.jp', 'ne.jp', 'or.jp', 'co.kr', 'or.kr',
  'com.br', 'com.mx', 'com.ar', 'com.tr', 'com.cn', 'com.hk', 'com.sg', 'com.tw',
  'co.in', 'co.za', 'co.il', 'qc.ca',
  'gouv.fr', 'asso.fr', 'nom.fr', 'com.fr',
]);

const isBareHost = (host) => /^[\d.]+$/.test(host) || host.includes(':') || !host.includes('.');

/** Ramène un hôte (ou un domaine de cookie « .exemple.fr ») à son domaine racine. */
export function rootDomain(host) {
  if (!host) return '';
  host = String(host).replace(/^\./, '').replace(/\.$/, '').toLowerCase();
  if (isBareHost(host)) return host;
  const parts = host.split('.');
  const lastTwo = parts.slice(-2).join('.');
  if (parts.length >= 3 && MULTI_PART_TLDS.has(lastTwo)) return parts.slice(-3).join('.');
  return lastTwo;
}

/** Hôte d'une URL http(s), ou null pour les pages internes (chrome://, fichiers…). */
export function hostFromUrl(url) {
  try {
    const u = new URL(url);
    return /^https?:$/.test(u.protocol) ? u.hostname : null;
  } catch {
    return null;
  }
}

/** Transforme une saisie libre (« https://www.site.fr/page ») en domaine racine. */
export function normalizeDomainInput(text) {
  const raw = String(text || '').trim();
  if (!raw) return null;
  const host = hostFromUrl(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
  return host ? rootDomain(host) : null;
}

// ---------- État persistant ----------

export async function getState() {
  const s = await chrome.storage.local.get(['settings', 'allowed', 'denied', 'blockedLog']);
  return {
    settings: { ...DEFAULT_SETTINGS, ...(s.settings || {}) },
    allowed: s.allowed || {},       // { domaine: { addedAt } } — cookies acceptés
    denied: s.denied || {},         // { domaine: { addedAt } } — bloqués explicitement
    blockedLog: s.blockedLog || {}, // { domaine: { visits, last } } — sites visités bloqués
  };
}

/** Statut effectif d'un site : autorisé ou non, et s'il s'agit d'une règle explicite. */
export function siteStatus(domain, state) {
  if (state.allowed[domain]) return { allowed: true, explicit: true };
  if (state.denied[domain]) return { allowed: false, explicit: true };
  return { allowed: !state.settings.blockByDefault, explicit: false };
}

export const isAllowed = (domain, state) => siteStatus(domain, state).allowed;

/** rule : 'allow' | 'block' | null (retour à la règle par défaut). */
export async function setSiteRule(domain, rule) {
  const { allowed, denied } = await getState();
  delete allowed[domain];
  delete denied[domain];
  if (rule === 'allow') allowed[domain] = { addedAt: Date.now() };
  if (rule === 'block') denied[domain] = { addedAt: Date.now() };
  await chrome.storage.local.set({ allowed, denied });
}

export async function allowMany(domains) {
  const { allowed, denied } = await getState();
  const now = Date.now();
  for (const d of domains) {
    delete denied[d];
    allowed[d] ??= { addedAt: now };
  }
  await chrome.storage.local.set({ allowed, denied });
}

export async function updateSettings(patch) {
  const { settings } = await getState();
  await chrome.storage.local.set({ settings: { ...settings, ...patch } });
}

export async function forgetBlocked(domain) {
  const { denied, blockedLog } = await getState();
  delete denied[domain];
  delete blockedLog[domain];
  await chrome.storage.local.set({ denied, blockedLog });
}

// ---------- Règles Chrome (contentSettings) ----------

function patternFor(domain) {
  return isBareHost(domain) ? `*://${domain}/*` : `*://[*.]${domain}/*`;
}

/** Réécrit toutes les règles de cookies de Chrome à partir de l'état enregistré. */
export async function applyRules() {
  const { settings, allowed, denied } = await getState();
  const cs = chrome.contentSettings.cookies;
  await cs.clear({ scope: 'regular' });
  if (settings.blockByDefault) {
    await cs.set({ primaryPattern: '<all_urls>', setting: 'block', scope: 'regular' });
  }
  const rules = [
    ...Object.keys(denied).map((d) => [d, 'block']),
    ...Object.keys(allowed).map((d) => [d, 'allow']),
  ];
  for (const [domain, setting] of rules) {
    try {
      await cs.set({ primaryPattern: patternFor(domain), setting, scope: 'regular' });
    } catch (err) {
      console.warn('Cookie Garde : règle ignorée pour', domain, err);
    }
  }
}

// ---------- Cookies ----------

/** Tous les cookies (y compris partitionnés quand Chrome le permet). */
export async function getAllCookies(details = {}) {
  try {
    return await chrome.cookies.getAll({ ...details, partitionKey: {} });
  } catch {
    return chrome.cookies.getAll(details);
  }
}

export function removeCookie(c) {
  const host = c.domain.replace(/^\./, '');
  const details = {
    url: `http${c.secure ? 's' : ''}://${host}${c.path || '/'}`,
    name: c.name,
    storeId: c.storeId,
  };
  if (c.partitionKey) details.partitionKey = c.partitionKey;
  return chrome.cookies.remove(details);
}

/** Supprime une liste de cookies, renvoie le nombre réellement supprimé. */
export async function removeCookies(list) {
  const results = await Promise.allSettled(list.map(removeCookie));
  return results.filter((r) => r.status === 'fulfilled' && r.value).length;
}

/** Cookies stockés appartenant à des sites non autorisés. */
export async function disallowedCookies(state) {
  const s = state || (await getState());
  return (await getAllCookies()).filter((c) => !isAllowed(rootDomain(c.domain), s));
}
