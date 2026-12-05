// What a take can act on and frame on a page, each with a selector film()'s click, to and focus accept: for writing a
// take without reading the page's source. Open shadow roots and frames are not looked into.
// A selector is the first of these that finds the element and nothing else: an id, a test id, a name; then its
// accessible name and role, which outlast a restyling; then an id that ends in a number, which is often its place in
// a list; then another attribute, its tag, or its place in the document.
// What can be framed includes rows, messages (a status, an alert) and whatever is fixed over the page, such as a toast.
export async function targets(page) {
  const found = await page.evaluate(() => {
    const act = 'a[href], button, input:not([type=hidden]), select, textarea, summary, [role=button], [role=link], [role=tab], [role=checkbox], [role=radio], [role=switch], [role=menuitem], [role=option], [role=combobox], [role=textbox], [contenteditable=""], [contenteditable=true]';
    const frame = 'main, form, dialog, [role=dialog], nav, header, footer, aside, section, article, table, figure, h1, h2, h3', part = 'li, tr, [role=row], [role=listitem], [role=status], [role=alert], [aria-live]';
    const esc = CSS.escape, quoted = v => JSON.stringify(v);
    const only = selector => { try { return document.querySelectorAll(selector).length === 1; } catch { return false; } };
    const role = e => e.getAttribute('role') || ({ a: 'link', button: 'button', select: 'combobox', textarea: 'textbox', summary: 'button' })[e.localName]
      || (e.localName === 'input' ? ({ checkbox: 'checkbox', radio: 'radio', submit: 'button', button: 'button', reset: 'button', range: 'slider' })[e.type] || 'textbox' : e.isContentEditable ? 'textbox' : e.localName);
    const labelled = e => (e.getAttribute('aria-labelledby') || '').split(/\s+/).map(id => document.getElementById(id)?.innerText ?? '').join(' ').trim();
    const name = e => (e.getAttribute('aria-label') || labelled(e) || e.labels?.[0]?.innerText || e.getAttribute('placeholder') || e.getAttribute('alt') || e.getAttribute('title')
      || (e.matches('input[type=submit], input[type=button], input[type=reset]') ? e.value : '') || (e.matches('input, select, textarea') ? '' : e.innerText) || '').trim().replace(/\s+/g, ' ').slice(0, 80);
    const by = (e, attributes) => attributes.map(a => [a, e.getAttribute(a)]).filter(([, v]) => v && v.length < 80).map(([a, v]) => `${e.localName}[${a}=${quoted(v)}]`);
    // An id a framework generated changes from one load to the next.
    const made = /\d{3,}|^:|^radix-|^react-|^headlessui-/, steady = e => [...(e.id && !made.test(e.id) && !/\d$/.test(e.id) ? [`#${esc(e.id)}`] : []), ...by(e, ['data-testid', 'data-test', 'name'])].filter(only);
    const numbered = e => e.id && !made.test(e.id) && /\d$/.test(e.id) && only(`#${esc(e.id)}`) ? `#${esc(e.id)}` : null;
    const place = e => {
      const parts = [];
      for (let at = e; at && at !== document.documentElement; at = at.parentElement) {
        if (at.id && only(`#${esc(at.id)}`)) { parts.unshift(`#${esc(at.id)}`); break; }
        const alike = [...at.parentElement.children].filter(c => c.localName === at.localName);
        parts.unshift(alike.length > 1 ? `${at.localName}:nth-of-type(${alike.indexOf(at) + 1})` : at.localName);
      }
      return parts.join(' > ');
    };
    const seen = new Set(), out = [];
    const fixed = [...document.body.querySelectorAll('*')].filter(e => getComputedStyle(e).position === 'fixed');
    for (const [kind, all] of [['act', document.querySelectorAll(act)], ['frame', document.querySelectorAll(`${frame}, ${part}`)], ['frame', fixed]]) for (const e of all) {
      const r = e.getBoundingClientRect(), style = getComputedStyle(e);
      if (seen.has(e) || r.width < 1 || r.height < 1 || style.visibility === 'hidden' || e.closest('[inert], [aria-hidden=true]')) continue;
      if (kind === 'frame' && (r.width < 24 || r.height < 12 || (all === fixed && r.width >= innerWidth && r.height >= innerHeight))) continue;
      seen.add(e); e.setAttribute('data-rostrum-target', out.length);
      // A container's text is everything in it, which names nothing; a row's or a message's is short enough to tell it by.
      const told = kind === 'act' || all === fixed || e.matches(`h1, h2, h3, ${part}`);
      out.push({ kind, role: role(e), name: told ? name(e).slice(0, kind === 'act' ? 80 : 48) : (e.getAttribute('aria-label') || '').trim(), steady: steady(e), numbered: numbered(e), loose: [...by(e, ['aria-label', 'placeholder', 'href', 'type', 'title']), e.localName].filter(only), place: place(e),
        x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), inWindow: r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight && r.right <= innerWidth });
    }
    return out;
  });
  try {
    const finds = async (selector, n) => { const all = await page.$$(selector).catch(() => []); return all.length === 1 && await all[0].evaluate((e, n) => e.getAttribute('data-rostrum-target') === String(n), n); };
    const list = [];
    for (const [n, { steady, numbered, loose, place, ...t }] of found.entries()) {
      const named = t.kind === 'act' && t.name && !/["\\]/.test(t.name) ? `::-p-aria([name="${t.name}"][role="${t.role}"])` : null;
      const selector = steady[0] ?? (named && await finds(named, n) ? named : null) ?? numbered ?? loose[0] ?? place;
      list.push({ selector, ...t });
    }
    return list.sort((a, b) => a.y - b.y || a.x - b.x);
  } finally {
    await page.evaluate(() => { for (const e of document.querySelectorAll('[data-rostrum-target]')) e.removeAttribute('data-rostrum-target'); });
  }
}

// The list as text, for reading in a terminal. `title` and the window's size head it when given.
export function listed(found, { title, width, height } = {}) {
  const wide = Math.min(56, Math.max(...found.map(t => t.selector.length), 8));
  const line = t => `  ${t.selector.padEnd(wide)}  ${`${t.role}${t.name ? ` "${t.name}"` : ''}`.padEnd(34)}  ${`${t.x},${t.y}`.padStart(9)}  ${t.w}x${t.h}${t.inWindow ? '' : '  outside the window'}`;
  const part = (heading, kind) => { const some = found.filter(t => t.kind === kind); return some.length ? [``, heading, ...some.map(line)] : []; };
  return [...(title ? [`${title}${width ? ` (window ${width}x${height})` : ''}`] : []), ...part('To act on (click, to, drag):', 'act'), ...part('To frame (focus):', 'frame')].join('\n').replace(/^\n/, '');
}
