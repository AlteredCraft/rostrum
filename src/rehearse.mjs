// A rehearsal runs a take's steps as fast as the page allows and records nothing: for finding out, before a take is
// filmed at a person's pace, that every step finds its target and causes what the take expects.
// - It begins with what the page holds: the targets (targets.mjs) a take can act on and frame.
// - After each step it says what the step caused: the requests the page made, where it went, what appeared and what
//   went. A picture of the window after each step is kept beside the take's directory, in <dir>-rehearsal.
// explained() says the same of the page when a step fails, in a rehearsal or in a take.
import { mkdirSync, readdirSync, rmSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { targets, listed } from './targets.mjs';

const sleep = ms => new Promise(r => setTimeout(r, ms));
const short = path => { const from = relative(process.cwd(), path); return from && !from.startsWith('..') ? from : path; };
const indent = (text, by) => text.split('\n').map(line => line ? by + line : line).join('\n');
const secs = ms => `${(ms / 1000).toFixed(1)} s`;
const pathOf = url => { try { return new URL(url).pathname; } catch { return url; } };
// A URL as the page it is asked from would write it.
const within = (url, base) => { try { const u = new URL(url), b = new URL(base); return u.origin === b.origin ? u.pathname + u.search + u.hash : url; } catch { return url; } };
const called = t => `${t.role}${t.name ? ` "${t.name}"` : ''}`;

// The error a failed step throws: which step, why, and what the page holds now, with a picture of it.
export async function explained(page, error, { n, label, picture }) {
  let pictured = '', held = '';
  try { mkdirSync(dirname(picture), { recursive: true }); await page.screenshot({ path: picture }); pictured = `, pictured in ${short(picture)}`; } catch {}
  try { held = `. On it now:\n${listed(await targets(page))}`; } catch {}
  return Object.assign(new Error(`Step ${n}, ${label}: ${error.message}\nThe page is ${page.url()}${pictured}${held}`, { cause: error }), { step: n });
}

export async function rehearsal(page, dir, { say = console.log } = {}) {
  const script = process.argv[1] ? short(process.argv[1]) : '<take.mjs>';
  const shots = `${dir.replace(/[\\/]+$/, '')}-rehearsal`, notes = [];
  mkdirSync(shots, { recursive: true });
  for (const file of readdirSync(shots)) if (/^(start|failed|\d+)\.png$/.test(file)) rmSync(join(shots, file));
  const picture = name => page.screenshot({ path: join(shots, `${name}.png`) }).catch(() => {});

  // The requests the page has out, and those answered since the last step. A page's own files are not told of; what it
  // asks a server for with fetch, or sends, is. A socket or an event stream stays open and is waited for by nothing.
  const out = new Map(), answered = [], told = r => r.method() !== 'GET' || ['fetch', 'xhr'].includes(r.resourceType());
  const ended = (r, status) => { if (!out.has(r)) return; const ms = Date.now() - out.get(r); out.delete(r); if (told(r)) answered.push({ r, status, ms }); };
  page.on('request', r => { if (!['websocket', 'eventsource'].includes(r.resourceType())) out.set(r, Date.now()); });
  page.on('requestfinished', r => ended(r, r.response()?.status() ?? 'no answer'));
  page.on('requestfailed', r => ended(r, 'failed'));
  // What a step causes is waited for: until the page has had no request out for a moment, and four seconds at most.
  const settle = async () => {
    const until = Date.now() + 4000; await sleep(120);
    for (let quiet = 0; quiet < 2 && Date.now() < until;) { await sleep(100); quiet = [...out.keys()].some(told) ? 0 : quiet + 1; }
    await page.waitForFunction(() => document.readyState === 'complete', { timeout: 4000 }).catch(() => {});
  };
  // The page as a take meets it. It may be between two pages, so it is asked again.
  const seen = async () => {
    for (let tries = 0; ; tries++) try {
      return { url: page.url(), lines: await page.evaluate(() => (document.body?.innerText ?? '').split('\n').map(l => l.trim()).filter(Boolean)), found: await targets(page) };
    } catch (e) { if (tries === 4) throw e; await sleep(300); }
  };
  const key = t => `${t.kind} ${t.role} ${t.name}`;
  // What one list holds that the other does not, counted, since a selector that gives a place moves when a row is added.
  const beyond = (a, b) => { const left = new Map(); for (const t of b) left.set(key(t), (left.get(key(t)) ?? 0) + 1); return a.filter(t => { const n = left.get(key(t)) ?? 0; left.set(key(t), n - 1); return n < 1; }); };

  let was = await seen(), loaded = false;
  const { width, height } = page.viewport();
  say(`Rehearsing: nothing is recorded. A picture of the window after each step is written to ${short(shots)}/`);
  say(''); say(listed(was.found, { title: `${await page.title()} — ${was.url}`, width, height })); say('');
  await picture('start');

  return {
    shots,
    // Said under the step that is under way.
    note: text => { notes.push(text); },
    arrived: () => { loaded = true; out.clear(); },
    // `expects` is whether the step is one that should change the page.
    async step(n, label, began, expects) {
      const took = Date.now() - began; await settle();
      const now = await seen(), lines = [], asked = answered.splice(0);
      for (const { r, status, ms } of asked.slice(0, 6)) lines.push(`asked     ${r.method()} ${within(r.url(), now.url)} → ${status}, ${secs(ms)}${ms > 1500 ? ': a viewer waits this long for what it brings. To leave the wait out, follow the step with f.skip(), an f.wait() for what it brings, and f.resume()' : ''}`);
      if (asked.length > 6) lines.push(`asked     ${asked.length - 6} more`);
      for (const [r, from] of out) if (told(r)) lines.push(`asked     ${r.method()} ${within(r.url(), now.url)}, not answered after ${secs(Date.now() - from)}: wait for what it brings with f.wait(), between f.skip() and f.resume() if it is slow`);
      if (loaded) lines.push(`loaded    ${within(now.url, was.url)}, a new page: the camera cuts to the whole window`);
      else if (now.url !== was.url) lines.push(`went to   ${within(now.url, was.url)} without loading a page${pathOf(now.url) !== pathOf(was.url) ? ': the camera pulls back to the whole window' : ''}`);
      const appeared = beyond(now.found, was.found), gone = beyond(was.found, now.found);
      // A new page or a new view is listed whole; a change in place, by what it brought.
      if (loaded || pathOf(now.url) !== pathOf(was.url)) lines.push(`now on the page:\n${indent(listed(now.found), '  ')}`);
      else {
        if (appeared.length) lines.push(`appeared:\n${indent(listed(appeared), '  ')}`);
        // What stayed but is found by another selector now, as a row is when the list around it is filtered.
        const known = new Set(was.found.map(t => t.selector)), fresh = new Set(appeared), moved = now.found.filter(t => !fresh.has(t) && !known.has(t.selector));
        if (moved.length) lines.push(`found by another selector now:\n${indent(listed(moved), '  ')}`);
        // What a dialog opens over is no longer listed, and is not worth naming.
        if (gone.length) lines.push(gone.length > 8 ? `gone      ${gone.length} that were listed: replaced, or behind what opened` : `gone      ${gone.map(called).join(', ')}`);
        // A name already listed as having appeared is not said twice.
        const had = new Set([...was.lines, ...appeared.map(t => t.name)]), text = now.lines.filter(l => !had.has(l));
        if (text.length) lines.push(`new text  ${text.slice(0, 4).map(l => JSON.stringify(l.length > 60 ? `${l.slice(0, 59)}…` : l)).join(', ')}${text.length > 4 ? ` and ${text.length - 4} more lines` : ''}`);
      }
      if (expects && !lines.length) lines.push('no change seen (a tick, a value or a style may still have changed: the picture shows)');
      await picture(String(n).padStart(2, '0'));
      say(`${String(n).padStart(2)}  ${label}${took >= 500 ? `  (${secs(took)})` : ''}`);
      for (const line of [...lines, ...notes.splice(0)]) say(indent(line, '      '));
      was = now; loaded = false;
    },
    end(steps) {
      say(''); say(`Rehearsed ${steps} step${steps === 1 ? '' : 's'}: every one found its target. Nothing was recorded. To film it: npx rostrum film ${script}`);
      return { rehearsed: true, steps };
    },
  };
}
