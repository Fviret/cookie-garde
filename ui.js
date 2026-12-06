// Petits utilitaires d'interface (popup + page de gestion). Tout passe par textContent : aucun HTML injecté.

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

/** Ligne d'un cookie avec son bouton de suppression. */
export function cookieRow(c, onDelete) {
  const value = c.value.length > 80 ? `${c.value.slice(0, 80)}…` : c.value;
  const flags = [];
  if (c.secure) flags.push('Secure');
  if (c.httpOnly) flags.push('HttpOnly');
  if (c.sameSite && c.sameSite !== 'unspecified') flags.push(`SameSite=${c.sameSite}`);
  if (c.partitionKey) flags.push('Partitionné');

  return h('div', { class: 'cookie' },
    h('div', { class: 'cookie-main' },
      h('div', { class: 'cookie-name' }, c.name || '(sans nom)'),
      h('div', { class: 'cookie-value', title: c.value }, value || '—'),
      h('div', { class: 'cookie-meta' },
        h('span', {}, `${c.domain}${c.path} · ${formatExpiry(c)}`),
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
