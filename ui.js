// Petits utilitaires d'interface (popup + page de gestion). Tout passe par textContent : aucun HTML injecté.

import { describe, CATEGORY, RISK } from './classify.js';

export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : String(c));
  }
  return el;
}

export const plural = (n, one, many = `${one}s`) => `${n} ${n > 1 ? many : one}`;

const dateFmt = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short', timeStyle: 'short' });
export const formatDate = (ms) => dateFmt.format(new Date(ms));

export function formatExpiry(c) {
  if (c.session || !c.expirationDate) return 'session';
  return `expire le ${formatDate(c.expirationDate * 1000)}`;
}

export const byName = (a, b) => a.name.localeCompare(b.name) || a.domain.localeCompare(b.domain);

/** Pastille de risque, avec les raisons au survol. */
export function riskBadge(risk) {
  const r = RISK[risk.level];
  return h('span', {
    class: `risk risk-${risk.level}`,
    title: `Risque ${r.label.toLowerCase()} :\n• ${risk.reasons.join('\n• ')}`,
  }, r.dot, ' ', r.label);
}

export const categoryTag = (cat) => h('span', { class: `cat cat-${cat}` }, CATEGORY[cat].short);

/**
 * Ligne d'un cookie avec son bouton de suppression.
 * opts.info : résultat de describe() ; opts.selected / opts.onSelect : case à cocher (page de gestion).
 */
export function cookieRow(c, onDelete, opts = {}) {
  const info = opts.info || describe(c);
  const value = c.value.length > 80 ? `${c.value.slice(0, 80)}…` : c.value;
  const flags = [];
  if (c.secure) flags.push('Secure');
  if (c.httpOnly) flags.push('HttpOnly');
  if (c.sameSite && c.sameSite !== 'unspecified') flags.push(`SameSite=${c.sameSite}`);
  if (c.partitionKey) flags.push('Partitionné');
  const meta = [`${c.domain}${c.path}`, formatExpiry(c), `${info.size} o`];
  if (opts.seenAt) meta.push(`apparu le ${formatDate(opts.seenAt)}`);

  return h('div', { class: `cookie${opts.selected ? ' selected' : ''}` },
    opts.onSelect && h('input', {
      type: 'checkbox',
      class: 'pick',
      'aria-label': `Sélectionner le cookie ${c.name}`,
      checked: opts.selected,
      onchange: (e) => opts.onSelect(e.target.checked),
    }),
    h('div', { class: 'cookie-main' },
      h('div', { class: 'cookie-title' },
        h('span', { class: 'cookie-name' }, c.name || '(sans nom)'),
        categoryTag(info.category),
        riskBadge(info.risk),
      ),
      h('div', { class: 'cookie-value', title: c.value }, value || '—'),
      h('div', { class: 'cookie-meta' },
        h('span', {}, meta.join(' · ')),
        flags.map((f) => h('span', { class: 'flag' }, f)),
      ),
    ),
    h('button', {
      class: 'icon-btn',
      title: 'Supprimer ce cookie',
      'aria-label': `Supprimer le cookie ${c.name}`,
      onclick: (e) => {
        e.currentTarget.disabled = true;
        onDelete(c);
      },
    }, '✕'),
  );
}
