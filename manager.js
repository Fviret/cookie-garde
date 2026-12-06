import {
  getState, rootDomain, siteStatus, isAllowed, setSiteRule, allowMany, updateSettings,
  forgetBlocked, normalizeDomainInput, getAllCookies, removeCookie, removeCookies,
} from './lib.js';
import { h, cookieRow, plural, byName, formatDate } from './ui.js';

const $ = (sel) => document.querySelector(sel);
const ui = { tab: 'cookies', q: '', filter: 'all', open: new Set() };
let state = null;
let cookies = [];

// ---------- Données ----------

async function loadState() { state = await getState(); }
async function loadCookies() { cookies = await getAllCookies(); }

function groupCookies() {
  const map = new Map();
  for (const c of cookies) {
    const d = rootDomain(c.domain);
    if (!map.has(d)) map.set(d, []);
    map.get(d).push(c);
  }
  return map;
}

function blockedDomains() {
  const set = new Set([...Object.keys(state.denied), ...Object.keys(state.blockedLog)]);
  return [...set].filter((d) => !isAllowed(d, state));
}

// ---------- Actions ----------

async function deleteOne(c) {
  await removeCookie(c);
  cookies = cookies.filter((x) => x !== c);
  render();
}

async function deleteList(list, label) {
  if (!list.length) return;
  if (!confirm(`Supprimer ${plural(list.length, 'cookie')} de ${label} ?`)) return;
  await removeCookies(list);
  await loadCookies();
  render();
}

async function importExisting() {
  const domains = [...groupCookies().keys()].filter((d) => !state.allowed[d] && !state.denied[d]);
  if (!domains.length) { alert('Tous les sites ayant des cookies ont déjà une règle.'); return; }
  if (!confirm(`Accepter les cookies de ${plural(domains.length, 'site')} ?\n\n${domains.slice(0, 15).join(', ')}${domains.length > 15 ? '…' : ''}`)) return;
  await allowMany(domains);
  closeWelcome();
}

async function cleanBlocked() {
  const list = cookies.filter((c) => !isAllowed(rootDomain(c.domain), state));
  if (!list.length) { alert('Aucun cookie de site bloqué n’est stocké.'); return; }
  const sites = new Set(list.map((c) => rootDomain(c.domain))).size;
  await deleteList(list, plural(sites, 'site bloqué', 'sites bloqués'));
}

function closeWelcome() {
  $('#welcome').hidden = true;
  if (location.hash) history.replaceState(null, '', location.pathname);
}

function showCookiesOf(domain) {
  ui.tab = 'cookies';
  ui.q = domain;
  ui.filter = 'all';
  ui.open.add(domain);
  $('#search').value = domain;
  $('#filter').value = 'all';
  render();
}

// ---------- Rendu ----------

const pill = (allowed) => h('span', { class: `pill ${allowed ? 'ok' : 'ko'}` }, allowed ? 'accepté' : 'bloqué');
const ruleButton = (d, allowed) => allowed
  ? h('button', { class: 'btn small', onclick: () => setSiteRule(d, 'block') }, 'Bloquer')
  : h('button', { class: 'btn small primary', onclick: () => setSiteRule(d, 'allow') }, 'Accepter');
const empty = (text) => h('p', { class: 'empty' }, text);

function render() {
  if (!state) return;
  const groups = groupCookies();
  const allowedCount = Object.keys(state.allowed).length;
  const blocked = blockedDomains();

  $('#stats').textContent = `${plural(cookies.length, 'cookie')} stocké${cookies.length > 1 ? 's' : ''} · ${plural(groups.size, 'domaine')} · ${plural(allowedCount, 'site accepté', 'sites acceptés')}`;
  $('#blockByDefault').checked = state.settings.blockByDefault;
  $('#autoClean').checked = state.settings.autoClean;
  $('#modeHint').textContent = state.settings.blockByDefault
    ? 'Seuls les sites de la liste « Sites acceptés » peuvent utiliser des cookies.'
    : 'Désactivé : tous les sites peuvent utiliser des cookies, sauf ceux bloqués manuellement.';

  $('#count-cookies').textContent = groups.size;
  $('#count-allowed').textContent = allowedCount;
  $('#count-blocked').textContent = blocked.length;
  for (const btn of document.querySelectorAll('[data-tab]')) {
    btn.setAttribute('aria-selected', String(btn.dataset.tab === ui.tab));
  }
  for (const name of ['cookies', 'allowed', 'blocked']) $(`#panel-${name}`).hidden = name !== ui.tab;

  if (ui.tab === 'cookies') renderCookies(groups);
  else if (ui.tab === 'allowed') renderAllowed(groups);
  else renderBlocked(groups, blocked);
}

function renderCookies(groups) {
  const q = ui.q.trim().toLowerCase();
  let list = [...groups].map(([d, cs]) => ({ d, cs, allowed: isAllowed(d, state), byName: false }));
  if (ui.filter === 'allowed') list = list.filter((g) => g.allowed);
  if (ui.filter === 'blocked') list = list.filter((g) => !g.allowed);
  if (q) {
    list = list
      .map((g) => (g.d.includes(q) ? g : {
        ...g, byName: true,
        cs: g.cs.filter((c) => c.name.toLowerCase().includes(q) || c.domain.toLowerCase().includes(q)),
      }))
      .filter((g) => g.cs.length);
  }
  list.sort((a, b) => b.cs.length - a.cs.length || a.d.localeCompare(b.d));

  $('#cookieGroups').replaceChildren(...(list.length
    ? list.map(groupEl)
    : [empty(q || ui.filter !== 'all' ? 'Aucun cookie ne correspond.' : 'Aucun cookie stocké.')]));
}

function groupEl({ d, cs, allowed, byName: matchedByName }) {
  const open = matchedByName || ui.open.has(d);
  const toggle = () => { ui.open.has(d) ? ui.open.delete(d) : ui.open.add(d); render(); };
  const st = siteStatus(d, state);

  return h('div', { class: `group${open ? ' open' : ''}${allowed ? '' : ' is-blocked'}` },
    h('div', {
      class: 'group-head', role: 'button', tabindex: '0', 'aria-expanded': String(open),
      onclick: (e) => { if (!e.target.closest('button')) toggle(); },
      onkeydown: (e) => {
        if ((e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget) { e.preventDefault(); toggle(); }
      },
    },
    h('span', { class: 'chev', 'aria-hidden': 'true' }, '›'),
    h('span', { class: 'dom' }, d),
    pill(allowed),
    !st.explicit && h('span', { class: 'muted small' }, 'par défaut'),
    h('span', { class: 'count' }, plural(cs.length, 'cookie')),
    h('span', { class: 'actions' },
      ruleButton(d, allowed),
      h('button', { class: 'btn small danger', onclick: () => deleteList(cs, d) }, 'Supprimer'))),
    open && h('div', { class: 'group-body' }, [...cs].sort(byName).map((c) => cookieRow(c, deleteOne))),
  );
}

function renderAllowed(groups) {
  $('#allowedHint').textContent = state.settings.blockByDefault
    ? 'Ces sites peuvent déposer et lire des cookies (sous-domaines compris). Tous les autres sont bloqués.'
    : 'Le blocage par défaut est désactivé : tous les sites non bloqués acceptent déjà les cookies.';
  const entries = Object.entries(state.allowed).sort(([a], [b]) => a.localeCompare(b));
  $('#allowedList').replaceChildren(...(entries.length
    ? entries.map(([d, info]) => {
      const n = groups.get(d)?.length || 0;
      return h('div', { class: 'site-row' },
        h('div', { class: 'site-info' },
          h('div', { class: 'dom' }, d),
          h('div', { class: 'muted small' }, `Accepté le ${formatDate(info.addedAt)} · ${plural(n, 'cookie')}`)),
        h('div', { class: 'actions' },
          n > 0 && h('button', { class: 'btn small ghost', onclick: () => showCookiesOf(d) }, 'Voir les cookies'),
          n > 0 && h('button', { class: 'btn small danger', onclick: () => deleteList(groups.get(d), d) }, 'Supprimer les cookies'),
          h('button', { class: 'btn small', onclick: () => setSiteRule(d, 'block') }, 'Bloquer')));
    })
    : [empty('Aucun site accepté pour l’instant. Ouvrez la popup sur un site pour l’accepter.')]));
}

function renderBlocked(groups, blocked) {
  const rows = blocked
    .map((d) => ({ d, log: state.blockedLog[d], manual: !!state.denied[d], n: groups.get(d)?.length || 0 }))
    .sort((a, b) => (b.log?.last || b.manual * 1) - (a.log?.last || a.manual * 1) || a.d.localeCompare(b.d));

  $('#blockedList').replaceChildren(...(rows.length
    ? rows.map(({ d, log, manual, n }) => {
      const info = [
        manual ? 'bloqué manuellement' : null,
        log ? `${plural(log.visits, 'visite')}, dernière le ${formatDate(log.last)}` : null,
        n ? `${plural(n, 'ancien cookie', 'anciens cookies')} stocké${n > 1 ? 's' : ''}` : null,
      ].filter(Boolean).join(' · ');
      return h('div', { class: 'site-row' },
        h('div', { class: 'site-info' }, h('div', { class: 'dom' }, d), h('div', { class: 'muted small' }, info)),
        h('div', { class: 'actions' },
          h('button', { class: 'btn small primary', onclick: () => setSiteRule(d, 'allow') }, 'Accepter'),
          n > 0 && h('button', { class: 'btn small danger', onclick: () => deleteList(groups.get(d), d) }, 'Supprimer les cookies'),
          h('button', { class: 'btn small ghost', title: 'Retirer de cette liste', onclick: () => forgetBlocked(d) }, 'Oublier')));
    })
    : [empty('Aucun site bloqué visité pour l’instant.')]));
}

// ---------- Évènements ----------

document.querySelectorAll('[data-tab]').forEach((btn) =>
  btn.addEventListener('click', () => { ui.tab = btn.dataset.tab; render(); }));

document.addEventListener('click', (e) => {
  const action = e.target.closest('[data-action]')?.dataset.action;
  if (action === 'import') importExisting();
  if (action === 'clean') cleanBlocked();
  if (action === 'close-welcome') closeWelcome();
  if (action === 'clear-log' && confirm('Vider l’historique des sites bloqués visités ?')) {
    chrome.storage.local.set({ blockedLog: {} });
  }
});

$('#blockByDefault').addEventListener('change', (e) => updateSettings({ blockByDefault: e.target.checked }));
$('#autoClean').addEventListener('change', (e) => {
  if (e.target.checked && !confirm('Activer le nettoyage automatique ? Les cookies de tous les sites non acceptés seront effacés immédiatement.')) {
    e.target.checked = false;
    return;
  }
  updateSettings({ autoClean: e.target.checked });
});
$('#search').addEventListener('input', (e) => { ui.q = e.target.value; render(); });
$('#filter').addEventListener('change', (e) => { ui.filter = e.target.value; render(); });
$('#addForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const input = $('#addDomain');
  const d = normalizeDomainInput(input.value);
  if (!d) { input.setCustomValidity('Adresse de site invalide'); input.reportValidity(); return; }
  input.setCustomValidity('');
  input.value = '';
  await setSiteRule(d, 'allow');
});
$('#addDomain').addEventListener('input', (e) => e.target.setCustomValidity(''));

chrome.storage.onChanged.addListener((_changes, area) => {
  if (area === 'local') loadState().then(render);
});

let cookieTimer;
chrome.cookies.onChanged.addListener(() => {
  clearTimeout(cookieTimer);
  cookieTimer = setTimeout(() => loadCookies().then(render), 400);
});

if (location.hash === '#bienvenue') $('#welcome').hidden = false;
await Promise.all([loadState(), loadCookies()]);
render();
