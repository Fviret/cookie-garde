// Classement des cookies : catégorie, niveau de risque, durée de vie.
// Fonctions pures, sans appel à l'API Chrome (testables avec Node).

import { rootDomain } from './lib.js';

// ---------- Catégories ----------

export const CATEGORIES = [
  { id: 'ads', label: 'Publicité / pistage', short: 'Pistage' },
  { id: 'analytics', label: 'Mesure d’audience', short: 'Audience' },
  { id: 'social', label: 'Réseaux sociaux', short: 'Social' },
  { id: 'auth', label: 'Connexion / sécurité', short: 'Connexion' },
  { id: 'prefs', label: 'Préférences / consentement', short: 'Préférences' },
  { id: 'unknown', label: 'Non identifié', short: 'Inconnu' },
];
export const CATEGORY = Object.fromEntries(CATEGORIES.map((c) => [c.id, c]));

// Noms de cookies connus (testés dans cet ordre : le premier qui correspond l'emporte).
const NAME_RULES = [
  ['ads', /^(_fbp|_fbc|_gcl_\w+|IDE|DSID|test_cookie|__gads|__gpi|__eoi|_uetsid|_uetvid|MUID|_ttp|_tt_enable_cookie|_pin_unauth|_pinterest_ct_ua|_scid|_sctr|_sc_\w+|__qca|uuid2|anj|_rdt_uuid|_rdt_cid|li_sugr|UserMatchHistory|AnalyticsSyncHistory|cto_\w+|criteo\w*|_au_\w+|tuuid|tuuid_lu|IDSYNC|KADUSERCOOKIE|_pubcid|panoramaId\w*|_lr_\w+|ar_debug|_cc_id|TDID|TDCPM|uid_dm|bkdc|bku|ses_\w*_cpm|_kuid_|everest_g_v2|mt_mop|mt_misc|tluid|ljt_reader|ss_iid|taboola_\w+|t_gid|t_pt_gid|obuid|_li_ss|_ga_ads)$/i],
  ['analytics', /^(_ga|_ga_\w+|_gid|_gat\w*|__utm[a-z]|_hj\w+|ajs_\w+|mp_\w+_mixpanel|amplitude_id\w*|AMP_\w+|_pk_\w+|_clck|_clsk|CLID|SM|MR|_ym_\w+|_dc_gtm_\w+|s_cc|s_sq|s_vi|s_fid|s_nr|s_ppv|AMCV_\w+|AMCVS_\w+|_vwo\w*|_vis_opt_\w+|optimizely\w*|_hp2_\w+|_parsely\w+|_cb|_cb_svref|_chartbeat\w*|_ce\.(s|clock)|_mkto_trk|hubspotutk|__hstc|__hssc|__hssrc|_hjid|_dd_s|__ar_v4|_sp_(id|ses)\.\w+|atuserid|atidvisitor|xtvrn|xtant\w*|_pctx|_pcid|_cs_\w+|_fs_\w+|mf_\w+|_uetmsclkid)$/i],
  ['auth', /^(__Host-|__Secure-|PHPSESSID$|JSESSIONID$|ASP\.NET_SessionId$|ASPSESSIONID\w*$|connect\.sid$|laravel_session$|_\w+_session$|session\w*$|\w*_session$|sess\w*$|sid$|ssid$|hsid$|apisid$|sapisid$|c_user$|xs$|li_at$|JSESSION\w*$|cf_clearance$|__cf_bm$|__cfruid$|_cfuvid$|AWSALB\w*$|csrf\w*$|_csrf\w*$|xsrf\w*$|XSRF-TOKEN$|\w*auth\w*$|\w*token\w*$|jwt\w*$|\w*login\w*$|remember_?\w*$|logged_?in$|wordpress_logged_in_\w+$|wordpress_sec_\w+$|wp-settings-\w+$)/i],
  ['prefs', /(^|[_.-])(lang|language|locale|lc|theme|currency|timezone|tz|dark_?mode|font_?size|region|country)$|consent|cookie_?(notice|law|accept|banner|policy|pref)|^(euconsent\w*|OptanonConsent|OptanonAlertBoxClosed|CookieConsent\w*|didomi_token|euconsent-v2|axeptio_\w+|tarteaucitron|cookielawinfo\w*|cmplz_\w+|borlabs-cookie|_iub_cs-\w+|usprivacy|gdpr\w*|PREF|wp-wpml_current_language)$/i],
];

const DOMAIN_RULES = {
  ads: [
    'doubleclick.net', 'googlesyndication.com', 'googleadservices.com', 'adnxs.com', 'criteo.com',
    'criteo.net', 'taboola.com', 'outbrain.com', 'rubiconproject.com', 'pubmatic.com', 'openx.net',
    'casalemedia.com', 'adsrvr.org', 'amazon-adsystem.com', 'quantserve.com', 'demdex.net',
    'everesttech.net', 'mathtag.com', 'bidswitch.net', 'smartadserver.com', 'teads.tv', 'yieldlab.net',
    '3lift.com', 'sharethrough.com', 'contextweb.com', 'lijit.com', 'rlcdn.com', 'agkn.com',
    'bluekai.com', 'krxd.net', 'tapad.com', 'adform.net', 'ads-twitter.com', 'adsymptotic.com',
    'serving-sys.com', 'moatads.com', 'media.net', 'advertising.com', 'zemanta.com',
    'smartclip.net', 'stickyadstv.com', 'spotxchange.com', 'id5-sync.com', 'creativecdn.com',
  ],
  analytics: [
    'google-analytics.com', 'hotjar.com', 'hotjar.io', 'mixpanel.com', 'segment.io', 'segment.com',
    'amplitude.com', 'clarity.ms', 'scorecardresearch.com', 'chartbeat.com', 'chartbeat.net',
    'newrelic.com', 'nr-data.net', 'mouseflow.com', 'fullstory.com', 'heap.io', 'heapanalytics.com',
    'matomo.cloud', 'xiti.com', 'atinternet-solutions.com', 'omtrdc.net', '2o7.net', 'crazyegg.com',
    'quantummetric.com', 'contentsquare.net', 'kameleoon.eu', 'abtasty.com',
  ],
  social: [
    'facebook.com', 'facebook.net', 'instagram.com', 'twitter.com', 'x.com', 'linkedin.com', 'tiktok.com',
    'pinterest.com', 'reddit.com', 'snapchat.com', 'tumblr.com', 'vk.com', 'threads.net',
  ],
};
const DOMAIN_INDEX = new Map(
  Object.entries(DOMAIN_RULES).flatMap(([cat, list]) => list.map((d) => [d, cat])),
);

/** Catégorie d'un cookie : d'abord par son nom, puis par le domaine qui l'a posé. */
export function categorize(c) {
  const name = c.name || '';
  // Les cookies d'identification restent « connexion » même sur un réseau social.
  for (const [cat, re] of NAME_RULES) if (re.test(name)) return cat;
  const byDomain = DOMAIN_INDEX.get(rootDomain(c.domain));
  if (byDomain) return byDomain;
  return 'unknown';
}

// ---------- Durée de vie ----------

const DAY = 86400;
export const DURATIONS = [
  { id: 'session', label: 'Session (fermeture du navigateur)' },
  { id: 'day', label: 'Moins d’un jour' },
  { id: 'month', label: 'Moins d’un mois' },
  { id: 'year', label: 'Moins d’un an' },
  { id: 'long', label: 'Plus d’un an' },
];

/** Secondes restantes avant expiration (Infinity pour un cookie de session). */
export function remainingSeconds(c, now = Date.now()) {
  if (c.session || !c.expirationDate) return Infinity;
  return c.expirationDate - now / 1000;
}

export function durationBucket(c, now = Date.now()) {
  const s = remainingSeconds(c, now);
  if (s === Infinity) return 'session';
  if (s <= DAY) return 'day';
  if (s <= 31 * DAY) return 'month';
  if (s <= 366 * DAY) return 'year';
  return 'long';
}

// ---------- Risque ----------

export const RISKS = [
  { id: 'risky', label: 'Risqué', dot: '🔴' },
  { id: 'medium', label: 'Moyen', dot: '🟠' },
  { id: 'safe', label: 'Sûr', dot: '🟢' },
];
export const RISK = Object.fromEntries(RISKS.map((r) => [r.id, r]));

/**
 * Évalue le risque d'un cookie pour la sécurité et la vie privée.
 * Renvoie { level, score, reasons[] } ; chaque raison explique un point de pénalité.
 */
export function assessRisk(c, category = categorize(c), now = Date.now()) {
  const reasons = [];
  let score = 0;
  const add = (pts, why) => { score += pts; reasons.push(why); };

  if (category === 'auth' && !c.httpOnly) {
    add(3, 'Cookie de connexion lisible par les scripts de la page : il peut être volé par une faille XSS');
  }
  if (!c.secure) {
    add(category === 'auth' ? 3 : 1, 'Pas d’attribut Secure : il peut circuler en clair sur une connexion HTTP');
  }
  if (c.sameSite === 'no_restriction') {
    add(2, 'SameSite=None : envoyé à chaque requête, depuis n’importe quel site');
  }
  if (category === 'ads') add(3, 'Sert au pistage publicitaire entre les sites');
  else if (category === 'analytics') add(1, 'Mesure votre navigation');
  else if (category === 'social') add(1, 'Posé par un réseau social, qui peut vous reconnaître sur d’autres sites');

  const days = remainingSeconds(c, now) / DAY; // Infinity = cookie de session, effacé à la fermeture
  if (days === Infinity) { /* pas de pénalité */ } else if (days > 366) add(2, `Dure encore ${Math.round(days / 365 * 10) / 10} ans`);
  else if (days > 180) add(1, `Dure encore ${Math.round(days)} jours`);

  const level = score >= 5 ? 'risky' : score >= 2 ? 'medium' : 'safe';
  if (!reasons.length) reasons.push('Aucun point faible détecté');
  return { level, score, reasons };
}

/** Taille approximative en octets (nom + valeur), comme la compte le navigateur. */
export const cookieSize = (c) => (c.name?.length || 0) + (c.value?.length || 0);

/** Identifiant stable d'un cookie (pour la sélection et la date d'apparition). */
export function cookieKey(c) {
  const partition = c.partitionKey?.topLevelSite || '';
  return [c.storeId, c.domain, c.path, c.name, partition].join('|');
}

/** Toutes les informations dérivées d'un cookie, calculées une fois. */
export function describe(c, now = Date.now()) {
  const category = categorize(c);
  return {
    key: cookieKey(c),
    category,
    risk: assessRisk(c, category, now),
    duration: durationBucket(c, now),
    remaining: remainingSeconds(c, now),
    size: cookieSize(c),
  };
}
