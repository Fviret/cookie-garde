import {
  getState, rootDomain, siteStatus, isAllowed, setSiteRule, allowMany, updateSettings,
  forgetBlocked, normalizeDomainInput, getAllCookies, removeCookie, removeCookies,
} from './lib.js';
import { describe, CATEGORIES, DURATIONS } from './classify.js';
import { h, cookieRow, plural, byName, formatDate } from './ui.js';

const $ = (sel) => document.querySelector(sel);

const DEFAULT_FILTERS = { q: '', filter: 'all', cats: new Set(), risk: 'all', duration: 'all', seen: 'all', sort: 'count' };
const ui = { tab: 'cookies', ...structuredClone(DEFAULT_FILTERS), open: new Set(), selected: new Set() };
const SEEN_WINDOWS = { '1h': 3600e3, '24h': 86400e3, '7d': 7 * 86400e3 };

let state = null;
let cookies = [];
let infos = new Map(); // cookie -> describe(cookie)
let seen = {};         // clé du cookie -> date de première apparition (0 = avant le suivi)

// ---------- Données ----------

async function loadState() { state = await getState(); }

async function loadCookies() {
  cookies = await getAllCookies();
  const now = Date.now();
  infos = new Map(cookies.map((c) => [c, describe(c, now)]));
  const present = new Set([...infos.values()].map((i) => i.key));
  for (const k of ui.selected) if (!present.has(k)) ui.selected.delete(k);
}

async function loadSeen() { seen = (await chrome.storage.local.get('seen')).seen || {}; }

function groupBy(list) {
  const map = new Map();
  for (const c of list) {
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

// ---------- Filtres ----------

const detailFiltersActive = () =>
  ui.cats.size > 0 || ui.risk !== 'all' || ui.duration !== 'all' || ui.seen !== 'all';
const anyFilterActive = () => detailFiltersActive() || ui.q.trim() !== '' || ui.filter !== 'all';

/** Cookies qui passent les filtres. ignoreCategory sert à compter les cookies par catégorie. */
function filteredCookies({ ignoreCategory = false } = {}) {
  const q = ui.q.trim().toLowerCase();
  const seenLimit = SEEN_WINDOWS[ui.seen];
  const since = Date.now() - (seenLimit || 0);
  return cookies.filter((c) => {
    const i = infos.get(c);
    const d = rootDomain(c.domain);
    if (ui.filter !== 'all' && (ui.filter === 'allowed') !== isAllowed(d, state)) return false;
    if (q && !d.includes(q) && !c.domain.toLowerCase().includes(q) && !c.name.toLowerCase().includes(q)) return false;
    if (!ignoreCategory && ui.cats.size && !ui.cats.has(i.category)) return false;
    if (ui.risk === 'notsafe' ? i.risk.level === 'safe' : ui.risk !== 'all' && i.risk.level !== ui.risk) return false;
    if (ui.duration !== 'all' && i.duration !== ui.duration) return false;
    if (seenLimit && !((seen[i.key] || 0) > since)) return false;
    return true;
  });
}

// Tri : une mesure par cookie, agrégée par site (max ou somme), ordre décroissant sauf pour le nom.
const info = (c) => infos.get(c);
const SORTS = {
  count: { cookie: () => 0, group: (cs) => cs.length },
  risk: { cookie: (c) => info(c).risk.score, group: (cs) => Math.max(...cs.map((c) => info(c).risk.score)) },
  expiry: {
    cookie: (c) => (info(c).remaining === Infinity ? -1 : info(c).remaining),
    group: (cs) => Math.max(...cs.map((c) => (info(c).remaining === Infinity ? -1 : info(c).remaining))),
  },
  size: { cookie: (c) => info(c).size, group: (cs) => cs.reduce((s, c) => s + info(c).size, 0) },
  recent: { cookie: (c) => seen[info(c).key] || 0, group: (cs) => Math.max(...cs.map((c) => seen[info(c).key] || 0)) },
  name: { cookie: () => 0, group: () => 0 },
};
const sortCookies = (cs) => {
  const m = SORTS[ui.sort].cookie;
  return [...cs].sort((a, b) => m(b) - m(a) || byName(a, b));
};

// ---------- Actions ----------

async function deleteList(list, message) {
  if (!list.length) return;
  if (!confirm(message || `Supprimer ${plural(list.length, 'cookie')} ?`)) return;
  await removeCookies(list);
  for (const c of list) ui.selected.delete(info(c)?.key);
  await loadCookies();
  render();
}

async function deleteOne(c) {
  await removeCookie(c);
  ui.selected.delete(info(c)?.key);
  cookies = cookies.filter((x) => x !== c);
  infos.delete(c);
  render();
}

function setSelected(list, on) {
  for (const c of list) {
    const k = info(c).key;
    if (on) ui.selected.add(k); else ui.selected.delete(k);
  }
  render();
}

async function importExisting() {
  const domains = [...groupBy(cookies).keys()].filter((d) => !state.allowed[d] && !state.denied[d]);
  if (!domains.length) { alert('Tous les sites ayant des cookies ont déjà une règle.'); return; }
  if (!confirm(`Accepter les cookies de ${plural(domains.length, 'site')} ?\n\n${domains.slice(0, 15).join(', ')}${domains.length > 15 ? '…' : ''}`)) return;
  await allowMany(domains);
  closeWelcome();
}

async function cleanBlocked() {
  const list = cookies.filter((c) => !isAllowed(rootDomain(c.domain), state));
  if (!list.length) { alert('Aucun cookie de site bloqué n’est stocké.'); return; }
  const sites = new Set(list.map((c) => rootDomain(c.domain))).size;
  await deleteList(list, `Supprimer ${plural(list.length, 'cookie')} de ${plural(sites, 'site bloqué', 'sites bloqués')} ?`);
}

function closeWelcome() {
  $('#welcome').hidden = true;
  if (location.hash) history.replaceState(null, '', location.pathname);
}

function resetFilters() {
  Object.assign(ui, structuredClone(DEFAULT_FILTERS), { sort: ui.sort });
  syncFilterControls();
  render();
}

function showCookiesOf(domain) {
  resetFilters();
  ui.tab = 'cookies';
  ui.q = domain;
  ui.open.add(domain);
  syncFilterControls();
  render();
}

function syncFilterControls() {
  $('#search').value = ui.q;
  $('#filter').value = ui.filter;
  $('#fRisk').value = ui.risk;
  $('#fDuration').value = ui.duration;
  $('#fSeen').value = ui.seen;
  $('#fSort').value = ui.sort;
}

// ---------- Rendu ----------

const pill = (allowed) => h('span', { class: `pill ${allowed ? 'ok' : 'ko'}` }, allowed ? 'accepté' : 'bloqué');
const ruleButton = (d, allowed) => allowed
  ? h('button', { class: 'btn small', onclick: () => setSiteRule(d, 'block') }, 'Bloquer')
  : h('button', { class: 'btn small primary', onclick: () => setSiteRule(d, 'allow') }, 'Accepter');
const empty = (text) => h('p', { class: 'empty' }, text);

function checkbox(list, label) {
  const n = list.filter((c) => ui.selected.has(info(c).key)).length;
  const box = h('input', {
    type: 'checkbox', class: 'pick', 'aria-label': label,
    checked: n > 0 && n === list.length,
    onchange: (e) => setSelected(list, e.target.checked),
  });
  box.indeterminate = n > 0 && n < list.length;
  return box;
}

function render() {
  if (!state) return;
  const groups = groupBy(cookies);
  const allowedCount = Object.keys(state.allowed).length;
  const blocked = blockedDomains();
  const risky = [...infos.values()].filter((i) => i.risk.level === 'risky').length;

  $('#stats').textContent = [
    `${plural(cookies.length, 'cookie')} stocké${cookies.length > 1 ? 's' : ''}`,
    plural(groups.size, 'domaine'),
    plural(allowedCount, 'site accepté', 'sites acceptés'),
    risky ? `🔴 ${plural(risky, 'risqué', 'risqués')}` : null,
  ].filter(Boolean).join(' · ');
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
  $('#selbar').hidden = ui.tab !== 'cookies';

  if (ui.tab === 'cookies') renderCookies(groups);
  else if (ui.tab === 'allowed') renderAllowed(groups);
  else renderBlocked(groups, blocked);
}

function renderCategoryChips() {
  const counts = {};
  for (const c of filteredCookies({ ignoreCategory: true })) {
    const cat = info(c).category;
    counts[cat] = (counts[cat] || 0) + 1;
  }
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const chip = (id, label, n) => h('button', {
    type: 'button',
    class: `chip${id ? ` cat-${id}` : ''}`,
    'aria-pressed': String(id ? ui.cats.has(id) : ui.cats.size === 0),
    onclick: () => {
      if (!id) ui.cats.clear();
      else if (ui.cats.has(id)) ui.cats.delete(id);
      else ui.cats.add(id);
      render();
    },
  }, label, h('span', { class: 'chip-count' }, n));
  $('#catChips').replaceChildren(
    chip(null, 'Toutes', total),
    ...CATEGORIES.map((c) => chip(c.id, c.short, counts[c.id] || 0)),
  );
}

function renderCookies() {
  renderCategoryChips();
  $('#resetFilters').hidden = !anyFilterActive();

  const visible = filteredCookies();
  const q = ui.q.trim().toLowerCase();
  const sort = SORTS[ui.sort];
  const list = [...groupBy(visible)].map(([d, cs]) => ({
    d, cs: sortCookies(cs), allowed: isAllowed(d, state), metric: sort.group(cs),
  }));
  list.sort((a, b) => (ui.sort === 'name' ? 0 : b.metric - a.metric) || a.d.localeCompare(b.d));

  // Ouverture automatique quand on filtre finement ou qu'on cherche un nom de cookie ;
  // un clic inverse l'état par défaut (ui.open contient les exceptions).
  const autoOpenAll = detailFiltersActive() && list.length <= 6;
  const total = groupBy(cookies);

  $('#cookieGroups').replaceChildren(...(list.length
    ? list.map((g) => groupEl(g, total.get(g.d).length, autoOpenAll || (q !== '' && !g.d.includes(q))))
    : [empty(anyFilterActive() ? 'Aucun cookie ne correspond aux filtres.' : 'Aucun cookie stocké.')]));

  renderSelectionBar(visible);
}

function groupEl({ d, cs, allowed }, totalInGroup, autoOpen) {
  const open = ui.open.has(d) !== autoOpen;
  const toggle = () => { ui.open.has(d) ? ui.open.delete(d) : ui.open.add(d); render(); };
  const st = siteStatus(d, state);
  const riskyN = cs.filter((c) => info(c).risk.level === 'risky').length;
  const filtered = cs.length !== totalInGroup;

  return h('div', { class: `group${open ? ' open' : ''}` },
    h('div', {
      class: 'group-head', role: 'button', tabindex: '0', 'aria-expanded': String(open),
      onclick: (e) => { if (!e.target.closest('button, input')) toggle(); },
      onkeydown: (e) => {
        if ((e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget) { e.preventDefault(); toggle(); }
      },
    },
    checkbox(cs, `Sélectionner les cookies de ${d}`),
    h('span', { class: 'chev', 'aria-hidden': 'true' }, '›'),
    h('span', { class: 'dom' }, d),
    pill(allowed),
    !st.explicit && h('span', { class: 'muted small' }, 'par défaut'),
    h('span', { class: 'count' }, filtered ? `${cs.length} / ${plural(totalInGroup, 'cookie')}` : plural(cs.length, 'cookie')),
    riskyN > 0 && h('span', { class: 'risk risk-risky', title: 'Cookies risqués dans ce site' }, `🔴 ${riskyN}`),
    h('span', { class: 'actions' },
      ruleButton(d, allowed),
      h('button', {
        class: 'btn small danger',
        onclick: () => deleteList(cs, `Supprimer ${plural(cs.length, 'cookie')}${filtered ? ' affiché' + (cs.length > 1 ? 's' : '') : ''} de ${d} ?`),
      }, 'Supprimer'))),
    open && h('div', { class: 'group-body' }, cs.map((c) => {
      const i = info(c);
      return cookieRow(c, deleteOne, {
        info: i,
        seenAt: seen[i.key] || null,
        selected: ui.selected.has(i.key),
        onSelect: (on) => setSelected([c], on),
      });
    })),
  );
}

function renderSelectionBar(visible) {
  const selected = cookies.filter((c) => ui.selected.has(info(c).key));
  const filtering = anyFilterActive();
  const bar = $('#selbar');
  if (!selected.length && !filtering) { bar.replaceChildren(); bar.classList.remove('show'); return; }
  bar.classList.add('show');
  bar.replaceChildren(
    h('span', { class: 'sel-count' },
      selected.length ? `${plural(selected.length, 'cookie sélectionné', 'cookies sélectionnés')}` : `${plural(visible.length, 'cookie affiché', 'cookies affichés')}`),
    h('span', { class: 'actions' },
      visible.length > 0 && h('button', { class: 'btn small ghost', onclick: () => setSelected(visible, true) },
        `Tout sélectionner (${visible.length})`),
      selected.length > 0 && h('button', { class: 'btn small ghost', onclick: () => { ui.selected.clear(); render(); } }, 'Désélectionner'),
      selected.length > 0 && h('button', {
        class: 'btn small danger',
        onclick: () => deleteList(selected, `Supprimer les ${plural(selected.length, 'cookie sélectionné', 'cookies sélectionnés')} ?`),
      }, `Supprimer la sélection (${selected.length})`),
      !selected.length && filtering && visible.length > 0 && h('button', {
        class: 'btn small danger',
        onclick: () => deleteList(visible, `Supprimer les ${plural(visible.length, 'cookie affiché', 'cookies affichés')} par les filtres ?`),
      }, `Supprimer les ${visible.length} affichés`),
    ),
  );
}

function renderAllowed(groups) {
  $('#allowedHint').textContent = state.settings.blockByDefault
    ? 'Ces sites peuvent déposer et lire des cookies (sous-domaines compris). Tous les autres sont bloqués.'
    : 'Le blocage par défaut est désactivé : tous les sites non bloqués acceptent déjà les cookies.';
  const entries = Object.entries(state.allowed).sort(([a], [b]) => a.localeCompare(b));
  $('#allowedList').replaceChildren(...(entries.length
    ? entries.map(([d, entry]) => {
      const n = groups.get(d)?.length || 0;
      return h('div', { class: 'site-row' },
        h('div', { class: 'site-info' },
          h('div', { class: 'dom' }, d),
          h('div', { class: 'muted small' }, `Accepté le ${formatDate(entry.addedAt)} · ${plural(n, 'cookie')}`)),
        h('div', { class: 'actions' },
          n > 0 && h('button', { class: 'btn small ghost', onclick: () => showCookiesOf(d) }, 'Voir les cookies'),
          n > 0 && h('button', { class: 'btn small danger', onclick: () => deleteList(groups.get(d), `Supprimer ${plural(n, 'cookie')} de ${d} ?`) }, 'Supprimer les cookies'),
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
      const text = [
        manual ? 'bloqué manuellement' : null,
        log ? `${plural(log.visits, 'visite')}, dernière le ${formatDate(log.last)}` : null,
        n ? `${plural(n, 'ancien cookie', 'anciens cookies')} stocké${n > 1 ? 's' : ''}` : null,
      ].filter(Boolean).join(' · ');
      return h('div', { class: 'site-row' },
        h('div', { class: 'site-info' }, h('div', { class: 'dom' }, d), h('div', { class: 'muted small' }, text)),
        h('div', { class: 'actions' },
          h('button', { class: 'btn small primary', onclick: () => setSiteRule(d, 'allow') }, 'Accepter'),
          n > 0 && h('button', { class: 'btn small danger', onclick: () => deleteList(groups.get(d), `Supprimer ${plural(n, 'cookie')} de ${d} ?`) }, 'Supprimer les cookies'),
          h('button', { class: 'btn small ghost', title: 'Retirer de cette liste', onclick: () => forgetBlocked(d) }, 'Oublier')));
    })
    : [empty('Aucun site bloqué visité pour l’instant.')]));
}

// ---------- Évènements ----------

$('#fDuration').replaceChildren(
  h('option', { value: 'all' }, 'Toutes'),
  ...DURATIONS.map((d) => h('option', { value: d.id }, d.label)),
);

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

const bindFilter = (sel, key, evt = 'change') =>
  $(sel).addEventListener(evt, (e) => { ui[key] = e.target.value; render(); });
bindFilter('#search', 'q', 'input');
bindFilter('#filter', 'filter');
bindFilter('#fRisk', 'risk');
bindFilter('#fDuration', 'duration');
bindFilter('#fSeen', 'seen');
bindFilter('#fSort', 'sort');
$('#resetFilters').addEventListener('click', resetFilters);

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

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return;
  if (changes.seen) {
    seen = changes.seen.newValue || {};
    // Ne redessine que si l'affichage dépend des dates d'apparition.
    if (ui.tab === 'cookies' && (ui.seen !== 'all' || ui.sort === 'recent')) render();
  }
  if (changes.settings || changes.allowed || changes.denied || changes.blockedLog) loadState().then(render);
});

let cookieTimer;
chrome.cookies.onChanged.addListener(() => {
  clearTimeout(cookieTimer);
  cookieTimer = setTimeout(() => loadCookies().then(render), 400);
});

if (location.hash === '#bienvenue') $('#welcome').hidden = false;
await Promise.all([loadState(), loadCookies(), loadSeen()]);
syncFilterControls();
render();
