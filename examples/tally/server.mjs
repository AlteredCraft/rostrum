import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { createSeedState } from './seed.mjs';
import { addDays, monthKey, toISODate, todayISO } from './lib/dates.mjs';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(ROOT, 'public');
const SRC_DIR = path.join(ROOT, 'src');
const PORT = Number(process.env.PORT ?? 4310);
const IS_PRODUCTION = process.env.NODE_ENV === 'production';
const { DEMO_EMAIL, DEMO_PASSWORD } = process.env;

const SESSION_COOKIE = 'tally_session';
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const SEND_DELAY_MS = [2500, 4000];

if (!DEMO_EMAIL || !DEMO_PASSWORD) {
  console.error('DEMO_EMAIL and DEMO_PASSWORD must be set. Copy .env.example to .env, then run `npm run dev`.');
  process.exit(1);
}

let db = createSeedState();
const sessions = new Map();

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
};

// ---------------------------------------------------------------------------
// HTTP helpers

function send(res, status, body, headers = {}) {
  res.writeHead(status, { 'cache-control': 'no-store', ...headers });
  res.end(body);
}

function sendJson(res, status, data) {
  send(res, status, JSON.stringify(data), { 'content-type': MIME_TYPES['.json'] });
}

function redirect(res, location, headers = {}) {
  send(res, 303, '', { location, ...headers });
}

function parseCookies(header = '') {
  return Object.fromEntries(
    header.split(';').map((part) => part.trim().split('=')).filter(([key]) => key).map(([key, ...rest]) => [key, decodeURIComponent(rest.join('='))]),
  );
}

async function readBody(req, limit = 1_000_000) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw Object.assign(new Error('Payload too large'), { status: 413 });
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

async function readJson(req) {
  const raw = await readBody(req);
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    throw Object.assign(new Error('Invalid JSON body'), { status: 400 });
  }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const between = ([min, max]) => min + Math.round(Math.random() * (max - min));

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
}

// ---------------------------------------------------------------------------
// Sessions

function digest(value) {
  return createHash('sha256').update(String(value)).digest();
}

function credentialsMatch(email, password) {
  const emailOk = timingSafeEqual(digest(email.trim().toLowerCase()), digest(DEMO_EMAIL.toLowerCase()));
  const passwordOk = timingSafeEqual(digest(password), digest(DEMO_PASSWORD));
  return emailOk && passwordOk;
}

function getSession(req) {
  const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
  const session = token && sessions.get(token);
  if (!session) return null;
  if (session.expiresAt < Date.now()) {
    sessions.delete(token);
    return null;
  }
  return session;
}

function sessionCookie(token, maxAgeSeconds) {
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeconds}`;
}

function safeNext(next) {
  return typeof next === 'string' && next.startsWith('/') && !next.startsWith('//') ? next : '/';
}

// ---------------------------------------------------------------------------
// Domain

function lineTotal(item) {
  return Math.round(item.quantity * item.unitAmount);
}

function invoiceTotal(invoice) {
  return invoice.items.reduce((sum, item) => sum + lineTotal(item), 0);
}

function effectiveStatus(invoice) {
  if (invoice.status === 'sent' && invoice.dueDate < todayISO()) return 'overdue';
  return invoice.status;
}

function findClient(id) {
  return db.clients.find((client) => client.id === Number(id));
}

function findInvoice(id) {
  return db.invoices.find((invoice) => invoice.id === Number(id));
}

function serializeInvoice(invoice, { withActivity = false } = {}) {
  const client = findClient(invoice.clientId);
  const subtotal = invoiceTotal(invoice);
  const result = {
    id: invoice.id,
    number: invoice.number,
    status: effectiveStatus(invoice),
    issueDate: invoice.issueDate,
    dueDate: invoice.dueDate,
    sentAt: invoice.sentAt,
    paidAt: invoice.paidAt,
    client: { id: client.id, name: client.name, contact: client.contact, email: client.email, location: client.location },
    items: invoice.items.map((item) => ({ ...item, amount: lineTotal(item) })),
    notes: invoice.notes,
    subtotal,
    total: subtotal,
  };
  if (withActivity) {
    result.activity = db.activity.filter((entry) => entry.invoiceId === invoice.id).map(serializeActivity).reverse();
  }
  return result;
}

function serializeClient(client) {
  const invoices = db.invoices.filter((invoice) => invoice.clientId === client.id);
  const sum = (list) => list.reduce((total, invoice) => total + invoiceTotal(invoice), 0);
  const open = invoices.filter((invoice) => ['sent', 'overdue'].includes(effectiveStatus(invoice)));
  const lastInvoice = invoices.map((invoice) => invoice.issueDate).sort().at(-1) ?? null;
  return {
    ...client,
    invoiceCount: invoices.length,
    billed: sum(invoices.filter((invoice) => invoice.status !== 'draft')),
    paid: sum(invoices.filter((invoice) => invoice.status === 'paid')),
    outstanding: sum(open),
    overdue: open.some((invoice) => effectiveStatus(invoice) === 'overdue'),
    lastInvoiceDate: lastInvoice,
  };
}

function serializeActivity(entry) {
  const invoice = findInvoice(entry.invoiceId);
  const client = invoice && findClient(invoice.clientId);
  return {
    id: entry.id,
    type: entry.type,
    at: entry.at,
    invoice: invoice ? { id: invoice.id, number: invoice.number, total: invoiceTotal(invoice) } : null,
    client: client ? { id: client.id, name: client.name, email: client.email } : null,
  };
}

function logActivity(type, invoiceId) {
  db.activity.push({ id: db.nextActivityId++, type, invoiceId, at: new Date().toISOString() });
}

function buildDashboard() {
  const invoices = db.invoices.map((invoice) => ({ invoice, status: effectiveStatus(invoice), total: invoiceTotal(invoice) }));
  const thisMonth = monthKey(new Date());
  const sumOf = (list) => list.reduce((total, entry) => total + entry.total, 0);

  const open = invoices.filter((entry) => entry.status === 'sent' || entry.status === 'overdue');
  const overdue = invoices.filter((entry) => entry.status === 'overdue');
  const paidThisMonth = invoices.filter((entry) => entry.status === 'paid' && monthKey(entry.invoice.paidAt) === thisMonth);
  const drafts = invoices.filter((entry) => entry.status === 'draft');

  const now = new Date();
  const revenue = [];
  for (let offset = 5; offset >= 0; offset -= 1) {
    const month = new Date(now.getFullYear(), now.getMonth() - offset, 1);
    const key = monthKey(month);
    const paid = invoices.filter((entry) => entry.status === 'paid' && monthKey(entry.invoice.paidAt) === key);
    revenue.push({ month: key, total: sumOf(paid), count: paid.length });
  }

  const today = new Date(`${todayISO()}T00:00:00`);
  const attention = overdue
    .sort((a, b) => a.invoice.dueDate.localeCompare(b.invoice.dueDate))
    .map((entry) => ({
      ...serializeInvoice(entry.invoice),
      daysOverdue: Math.round((today - new Date(`${entry.invoice.dueDate}T00:00:00`)) / 86_400_000),
    }));

  return {
    totals: {
      outstanding: sumOf(open),
      outstandingCount: open.length,
      paidThisMonth: sumOf(paidThisMonth),
      paidThisMonthCount: paidThisMonth.length,
      overdue: sumOf(overdue),
      overdueCount: overdue.length,
      draftCount: drafts.length,
    },
    revenue,
    attention,
    activity: db.activity.slice(-8).reverse().map(serializeActivity),
  };
}

function validateNewInvoice(body) {
  const client = findClient(body.clientId);
  if (!client) return { error: 'Choose a client for this invoice.' };
  if (!Array.isArray(body.items) || body.items.length === 0) return { error: 'Add at least one line item.' };

  const items = [];
  for (const item of body.items) {
    const description = String(item.description ?? '').trim();
    const quantity = Number(item.quantity);
    const unitAmount = Math.round(Number(item.unitAmount));
    if (!description) return { error: 'Every line item needs a description.' };
    if (!Number.isFinite(quantity) || quantity <= 0) return { error: `Quantity for “${description}” must be more than zero.` };
    if (!Number.isFinite(unitAmount) || unitAmount < 0) return { error: `Rate for “${description}” can’t be negative.` };
    items.push({ description: description.slice(0, 200), quantity, unitAmount });
  }

  const dueDate = /^\d{4}-\d{2}-\d{2}$/.test(body.dueDate ?? '')
    ? body.dueDate
    : toISODate(addDays(new Date(), db.settings.paymentTerms));

  return { client, items, dueDate, notes: String(body.notes ?? '').trim().slice(0, 1000) };
}

const SETTINGS_SCHEMA = {
  businessName: (value) => typeof value === 'string' && value.trim().length > 0 && value.length <= 120,
  address: (value) => typeof value === 'string' && value.length <= 300,
  currency: (value) => ['USD', 'EUR', 'GBP', 'CAD', 'AUD'].includes(value),
  paymentTerms: (value) => [7, 14, 30, 45, 60].includes(value),
  reminders: (value) => typeof value === 'boolean',
  attachPdf: (value) => typeof value === 'boolean',
  weeklySummary: (value) => typeof value === 'boolean',
  lateFees: (value) => typeof value === 'boolean',
};

function readGitInfo() {
  try {
    const head = readFileSync(path.join(ROOT, '.git', 'HEAD'), 'utf8').trim();
    if (!head.startsWith('ref: ')) return { branch: 'detached', commit: head.slice(0, 7) };
    const ref = head.slice(5);
    let commit = null;
    try {
      commit = readFileSync(path.join(ROOT, '.git', ref), 'utf8').trim().slice(0, 7);
    } catch {
      // Packed refs or an unborn branch: the branch name alone is enough.
    }
    return { branch: ref.replace('refs/heads/', ''), commit };
  } catch {
    return { branch: null, commit: null };
  }
}

// ---------------------------------------------------------------------------
// API routes

const apiRoutes = [
  ['GET', /^\/api\/me$/, (ctx) => ({
    email: DEMO_EMAIL,
    name: db.settings.ownerName,
    businessName: db.settings.businessName,
  })],

  ['GET', /^\/api\/dashboard$/, async () => {
    await sleep(between([120, 320]));
    return buildDashboard();
  }],

  ['GET', /^\/api\/clients$/, async () => {
    await sleep(between([80, 240]));
    return db.clients.map(serializeClient).sort((a, b) => a.name.localeCompare(b.name));
  }],

  ['GET', /^\/api\/clients\/(\d+)$/, (ctx) => {
    const client = findClient(ctx.params[0]);
    if (!client) throw Object.assign(new Error('Client not found'), { status: 404 });
    return serializeClient(client);
  }],

  ['GET', /^\/api\/invoices$/, async (ctx) => {
    await sleep(between([100, 280]));
    const status = ctx.query.get('status');
    const clientId = ctx.query.get('client');
    const q = (ctx.query.get('q') ?? '').trim().toLowerCase();
    return db.invoices
      .map((invoice) => serializeInvoice(invoice))
      .filter((invoice) => !status || status === 'all' || invoice.status === status)
      .filter((invoice) => !clientId || invoice.client.id === Number(clientId))
      .filter((invoice) => !q || `${invoice.number} ${invoice.client.name} ${invoice.items.map((i) => i.description).join(' ')}`.toLowerCase().includes(q))
      .sort((a, b) => b.id - a.id);
  }],

  ['POST', /^\/api\/invoices$/, async (ctx) => {
    const body = await readJson(ctx.req);
    const result = validateNewInvoice(body);
    if (result.error) throw Object.assign(new Error(result.error), { status: 422 });
    await sleep(between([300, 600]));
    const id = db.nextInvoiceId++;
    const invoice = {
      id,
      number: `INV-${id}`,
      clientId: result.client.id,
      status: 'draft',
      issueDate: todayISO(),
      dueDate: result.dueDate,
      sentAt: null,
      paidAt: null,
      items: result.items,
      notes: result.notes,
    };
    db.invoices.push(invoice);
    logActivity('created', id);
    ctx.status = 201;
    return serializeInvoice(invoice, { withActivity: true });
  }],

  ['GET', /^\/api\/invoices\/(\d+)$/, async (ctx) => {
    await sleep(between([80, 200]));
    const invoice = findInvoice(ctx.params[0]);
    if (!invoice) throw Object.assign(new Error('Invoice not found'), { status: 404 });
    return serializeInvoice(invoice, { withActivity: true });
  }],

  ['POST', /^\/api\/invoices\/(\d+)\/send$/, async (ctx) => {
    const invoice = findInvoice(ctx.params[0]);
    if (!invoice) throw Object.assign(new Error('Invoice not found'), { status: 404 });
    if (invoice.status !== 'draft') throw Object.assign(new Error(`${invoice.number} has already been sent.`), { status: 409 });
    // Delivery goes through the mail provider; it is slow in real life too.
    await sleep(between(SEND_DELAY_MS));
    invoice.status = 'sent';
    invoice.sentAt = new Date().toISOString();
    logActivity('sent', invoice.id);
    return serializeInvoice(invoice, { withActivity: true });
  }],

  ['POST', /^\/api\/invoices\/(\d+)\/pay$/, async (ctx) => {
    const invoice = findInvoice(ctx.params[0]);
    if (!invoice) throw Object.assign(new Error('Invoice not found'), { status: 404 });
    if (invoice.status !== 'sent') {
      const reason = invoice.status === 'paid' ? 'is already paid' : 'has not been sent yet';
      throw Object.assign(new Error(`${invoice.number} ${reason}.`), { status: 409 });
    }
    await sleep(between([250, 500]));
    invoice.status = 'paid';
    invoice.paidAt = new Date().toISOString();
    logActivity('paid', invoice.id);
    return serializeInvoice(invoice, { withActivity: true });
  }],

  ['GET', /^\/api\/settings$/, () => db.settings],

  ['PUT', /^\/api\/settings$/, async (ctx) => {
    const patch = await readJson(ctx.req);
    for (const [key, value] of Object.entries(patch)) {
      const valid = SETTINGS_SCHEMA[key];
      if (!valid) throw Object.assign(new Error(`Unknown setting: ${key}`), { status: 422 });
      if (!valid(value)) throw Object.assign(new Error(`Invalid value for ${key}`), { status: 422 });
    }
    await sleep(between([350, 700]));
    Object.assign(db.settings, patch);
    return db.settings;
  }],

  ['GET', /^\/api\/dev\/info$/, () => {
    if (IS_PRODUCTION) throw Object.assign(new Error('Not found'), { status: 404 });
    return { env: process.env.NODE_ENV ?? 'development', ...readGitInfo() };
  }],

  ['POST', /^\/api\/dev\/reset$/, () => {
    if (IS_PRODUCTION) throw Object.assign(new Error('Not found'), { status: 404 });
    db = createSeedState();
    return { ok: true, invoices: db.invoices.length, clients: db.clients.length };
  }],
];

async function handleApi(req, res, url) {
  if (!getSession(req)) return sendJson(res, 401, { error: 'Not signed in' });

  const route = apiRoutes.find(([method, pattern]) => method === req.method && pattern.test(url.pathname));
  if (!route) {
    const pathExists = apiRoutes.some(([, pattern]) => pattern.test(url.pathname));
    return sendJson(res, pathExists ? 405 : 404, { error: pathExists ? 'Method not allowed' : 'Not found' });
  }

  const [, pattern, handler] = route;
  const ctx = { req, res, query: url.searchParams, params: url.pathname.match(pattern).slice(1), status: 200 };
  try {
    const data = await handler(ctx);
    sendJson(res, ctx.status, data);
  } catch (error) {
    if (!error.status) console.error(error);
    sendJson(res, error.status ?? 500, { error: error.status ? error.message : 'Something went wrong' });
  }
}

// ---------------------------------------------------------------------------
// Pages and assets

async function serveFile(res, filePath) {
  try {
    const body = await readFile(filePath);
    send(res, 200, body, { 'content-type': MIME_TYPES[path.extname(filePath)] ?? 'application/octet-stream' });
  } catch {
    send(res, 404, 'Not found', { 'content-type': 'text/plain; charset=utf-8' });
  }
}

async function serveLogin(res, url, { error = false, email = '' } = {}) {
  const template = await readFile(path.join(PUBLIC_DIR, 'login.html'), 'utf8');
  const errorHtml = error ? '<p class="form-error" role="alert">That email and password don’t match our records.</p>' : '';
  const page = template
    .replace('<!--login-error-->', errorHtml)
    .replaceAll('{{next}}', escapeHtml(safeNext(url.searchParams.get('next'))))
    .replaceAll('{{email}}', escapeHtml(email));
  send(res, error ? 401 : 200, page, { 'content-type': MIME_TYPES['.html'] });
}

async function handleLogin(req, res, url) {
  const form = new URLSearchParams(await readBody(req));
  const email = form.get('email') ?? '';
  const password = form.get('password') ?? '';
  if (!credentialsMatch(email, password)) {
    await sleep(400);
    return serveLogin(res, url, { error: true, email });
  }
  const token = randomBytes(24).toString('base64url');
  sessions.set(token, { email: DEMO_EMAIL, expiresAt: Date.now() + SESSION_TTL_MS });
  redirect(res, safeNext(form.get('next')), { 'set-cookie': sessionCookie(token, SESSION_TTL_MS / 1000) });
}

function handleLogout(req, res) {
  const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
  if (token) sessions.delete(token);
  redirect(res, '/login', { 'set-cookie': sessionCookie('', 0) });
}

async function handleRequest(req, res) {
  const url = new URL(req.url, `http://${req.headers.host ?? 'localhost'}`);
  const { pathname } = url;

  if (pathname.startsWith('/api/')) return handleApi(req, res, url);

  if (pathname.startsWith('/src/')) {
    const filePath = path.normalize(path.join(SRC_DIR, pathname.slice('/src/'.length)));
    if (!filePath.startsWith(SRC_DIR + path.sep)) return send(res, 404, 'Not found');
    return serveFile(res, filePath);
  }

  if (pathname === '/favicon.svg') return serveFile(res, path.join(PUBLIC_DIR, 'favicon.svg'));

  if (pathname === '/login') {
    if (req.method === 'POST') return handleLogin(req, res, url);
    if (getSession(req)) return redirect(res, '/');
    return serveLogin(res, url);
  }

  if (pathname === '/logout' && req.method === 'POST') return handleLogout(req, res);

  if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method not allowed');
  if (path.extname(pathname)) return send(res, 404, 'Not found', { 'content-type': 'text/plain; charset=utf-8' });

  if (!getSession(req)) {
    const next = pathname === '/' ? '' : `?next=${encodeURIComponent(pathname + url.search)}`;
    return redirect(res, `/login${next}`);
  }

  // Every app route is rendered client-side by the SPA.
  return serveFile(res, path.join(PUBLIC_DIR, 'index.html'));
}

const server = http.createServer((req, res) => {
  handleRequest(req, res).catch((error) => {
    console.error(error);
    if (!res.headersSent) send(res, 500, 'Internal server error');
  });
});

server.listen(PORT, () => {
  console.log(`Tally running at http://localhost:${PORT} (${IS_PRODUCTION ? 'production' : 'development'})`);
});
