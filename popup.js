import {
  getState, rootDomain, hostFromUrl, siteStatus, setSiteRule,
  getAllCookies, removeCookie, removeCookies,
} from './lib.js';
import { describe } from './classify.js';
import { h, cookieRow, plural, byName } from './ui.js';

const app = document.getElementById('app');
let tab = null;
let domain = null;
let ruleChanged = false;

async function change(rule) {
  await setSiteRule(domain, rule);
  ruleChanged = true;
  render();
}

async function deleteAll(cookies) {
  if (!confirm(`Supprimer les ${plural(cookies.length, 'cookie')} de ${domain} ?`)) return;
  await removeCookies(cookies);
  render();
}

async function render() {
  const nodes = [];

  if (!domain) {
    nodes.push(h('section', { class: 'card' },
      h('p', { class: 'muted' }, 'Cet onglet n’affiche pas de site web : aucun cookie à gérer ici.')));
  } else {
    const state = await getState();
    const st = siteStatus(domain, state);
    const now = Date.now();
    const infos = new Map((await getAllCookies({ domain })).map((c) => [c, describe(c, now)]));
    // Les plus risqués d'abord.
    const cookies = [...infos.keys()].sort((a, b) => infos.get(b).risk.score - infos.get(a).risk.score || byName(a, b));
    const tracking = cookies.filter((c) => ['ads', 'analytics'].includes(infos.get(c).category));
    const risky = cookies.filter((c) => infos.get(c).risk.level === 'risky').length;

    nodes.push(h('section', { class: 'card site' },
      h('div', { class: 'site-head' },
        h('div', {},
          h('div', { class: 'site-domain' }, domain),
          h('div', { class: 'muted small' }, st.explicit ? 'Règle personnalisée' : 'Règle par défaut')),
        h('span', { class: `pill ${st.allowed ? 'ok' : 'ko'}` }, st.allowed ? 'Cookies acceptés' : 'Cookies bloqués')),
      h('div', { class: 'row' },
        st.allowed
          ? h('button', { class: 'btn danger', onclick: () => change('block') }, 'Bloquer ce site')
          : h('button', { class: 'btn primary', onclick: () => change('allow') }, 'Accepter les cookies de ce site'),
        st.explicit && h('button', { class: 'btn ghost', onclick: () => change(null) }, 'Règle par défaut')),
      ruleChanged && h('div', { class: 'notice' },
        h('span', {}, 'Rechargez la page pour appliquer le changement.'),
        h('button', { class: 'btn small', onclick: () => { chrome.tabs.reload(tab.id); window.close(); } }, 'Recharger')),
    ));

    nodes.push(h('section', { class: 'card' },
      h('div', { class: 'section-head' },
        h('h2', {}, cookies.length ? `${plural(cookies.length, 'cookie')} stocké${cookies.length > 1 ? 's' : ''}` : 'Cookies'),
        cookies.length > 0 && h('button', { class: 'btn small danger', onclick: () => deleteAll(cookies) }, 'Tout supprimer')),
      !st.allowed && cookies.length > 0 &&
        h('p', { class: 'muted small' }, 'Ces cookies datent d’avant le blocage : le site ne peut plus les lire, mais vous pouvez les effacer.'),
      (risky > 0 || tracking.length > 0) && h('div', { class: 'summary' },
        h('span', {}, [
          risky ? `🔴 ${plural(risky, 'risqué', 'risqués')}` : null,
          tracking.length ? `${tracking.length} de pistage ou d’audience` : null,
        ].filter(Boolean).join(' · ')),
        tracking.length > 0 && h('button', {
          class: 'btn small danger',
          onclick: async () => { await removeCookies(tracking); render(); },
        }, 'Supprimer le pistage')),
      cookies.length
        ? h('div', { class: 'cookie-list' }, cookies.map((c) =>
          cookieRow(c, async (ck) => { await removeCookie(ck); render(); }, { info: infos.get(c) })))
        : h('p', { class: 'muted' }, 'Aucun cookie stocké pour ce site.'),
    ));
  }

  nodes.push(h('footer', {},
    h('button', { class: 'btn ghost wide', onclick: () => chrome.runtime.openOptionsPage() }, 'Gérer tous les cookies →')));
  app.replaceChildren(...nodes);
}

(async () => {
  [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const host = tab && hostFromUrl(tab.url || '');
  domain = host ? rootDomain(host) : null;
  render();
})();
