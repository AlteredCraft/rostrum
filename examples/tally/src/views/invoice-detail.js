import { api } from '../lib/api.js';
import { html, render } from '../lib/html.js';
import { dueLabel, money, shortDate } from '../lib/format.js';
import { session } from '../lib/session.js';
import { activityList } from '../components/activity.js';
import { icons } from '../components/icons.js';
import { pageSkeleton } from '../components/skeleton.js';
import { statusBadge } from '../components/status-badge.js';
import { showToast } from '../components/toast.js';
import { NotFoundView } from './not-found.js';

function actionButtons(invoice) {
  const buttons = [];
  if (invoice.status === 'draft') {
    buttons.push(html`<button type="button" class="btn btn-primary" data-send>${icons.send} Send</button>`);
  }
  if (invoice.status === 'sent' || invoice.status === 'overdue') {
    buttons.push(html`<button type="button" class="btn btn-primary" data-mark-paid>${icons.check} Mark as paid</button>`);
  }
  buttons.unshift(html`<button type="button" class="btn btn-secondary" data-copy-link>${icons.link} Copy link</button>`);
  return buttons;
}

function invoiceDocument(invoice) {
  const settings = session.settings ?? {};
  return html`
    <article class="paper" aria-label="Invoice preview">
      <header class="paper-header">
        <div>
          <p class="paper-business">${settings.businessName}</p>
          <p class="paper-address">${(settings.address ?? '').split('\n').map((line) => html`${line}<br>`)}</p>
        </div>
        <div class="paper-title">
          <p class="paper-kicker">Invoice</p>
          <p class="paper-number">${invoice.number}</p>
        </div>
      </header>

      <dl class="paper-meta">
        <div><dt>Billed to</dt><dd><strong>${invoice.client.name}</strong><br>${invoice.client.contact}<br>${invoice.client.email}</dd></div>
        <div><dt>Issued</dt><dd>${shortDate(invoice.issueDate)}</dd></div>
        <div><dt>Due</dt><dd>${shortDate(invoice.dueDate)}</dd></div>
      </dl>

      <table class="paper-items">
        <thead>
          <tr><th scope="col">Description</th><th scope="col" class="num">Qty</th><th scope="col" class="num">Rate</th><th scope="col" class="num">Amount</th></tr>
        </thead>
        <tbody>
          ${invoice.items.map((item) => html`
            <tr>
              <td>${item.description}</td>
              <td class="num">${item.quantity}</td>
              <td class="num">${money(item.unitAmount)}</td>
              <td class="num">${money(item.amount)}</td>
            </tr>`)}
        </tbody>
      </table>

      <dl class="paper-totals">
        <div><dt>Subtotal</dt><dd>${money(invoice.subtotal)}</dd></div>
        <div class="paper-total"><dt>Total due</dt><dd data-testid="invoice-detail-total">${money(invoice.total)}</dd></div>
      </dl>

      ${invoice.notes ? html`<p class="paper-notes">${invoice.notes}</p>` : ''}
    </article>`;
}

export async function InvoiceDetailView(root, { params, signal }) {
  render(root, pageSkeleton('invoice'));
  let invoice;
  try {
    invoice = await api.get(`/api/invoices/${encodeURIComponent(params.id)}`, { signal });
  } catch (error) {
    if (error.status === 404) return NotFoundView(root, { message: `We couldn’t find invoice ${params.id}.` });
    throw error;
  }
  if (signal.aborted) return;

  function draw() {
    document.title = `${invoice.number} · Tally`;
    render(root, html`
      <nav class="breadcrumbs" aria-label="Breadcrumb">
        <a href="/invoices">${icons.arrowLeft} Invoices</a>
      </nav>

      <header class="page-header">
        <div>
          <div class="title-row">
            <h1>${invoice.number}</h1>
            ${statusBadge(invoice.status, { testId: 'invoice-status' })}
          </div>
          <p class="page-subtitle">${invoice.client.name} · ${money(invoice.total)} · ${invoice.status === 'draft' ? 'Not sent yet' : dueLabel(invoice)}</p>
        </div>
        <div class="page-actions">${actionButtons(invoice)}</div>
      </header>

      <div class="detail-grid">
        ${invoiceDocument(invoice)}
        <aside class="detail-aside">
          <section class="card">
            <h2 class="card-title">Amount due</h2>
            <p class="amount-due ${invoice.status === 'paid' ? 'is-paid' : ''}">${invoice.status === 'paid' ? money(0) : money(invoice.total)}</p>
            <p class="muted">${invoice.status === 'paid' ? `Paid in full on ${shortDate(invoice.paidAt)}` : `Due ${shortDate(invoice.dueDate)}`}</p>
          </section>
          <section class="card">
            <h2 class="card-title">Client</h2>
            <p class="client-line"><strong>${invoice.client.name}</strong></p>
            <p class="client-line muted">${icons.mail} ${invoice.client.email}</p>
            <p class="client-line muted">${icons.pin} ${invoice.client.location}</p>
          </section>
          <section class="card">
            <h2 class="card-title">History</h2>
            ${activityList(invoice.activity, { showAmounts: false })}
          </section>
        </aside>
      </div>
    `);

    root.querySelector('[data-send]')?.addEventListener('click', (event) => sendInvoice(event.currentTarget));
    root.querySelector('[data-mark-paid]')?.addEventListener('click', (event) => markPaid(event.currentTarget));
    root.querySelector('[data-copy-link]')?.addEventListener('click', copyLink);
  }

  function setBusy(button, label) {
    button.disabled = true;
    button.setAttribute('aria-busy', 'true');
    render(button, html`<span class="spinner" aria-hidden="true"></span> ${label}`);
  }

  async function sendInvoice(button) {
    setBusy(button, 'Sending…');
    try {
      invoice = await api.post(`/api/invoices/${invoice.id}/send`);
      if (!signal.aborted) draw();
      showToast(`${invoice.number} sent to ${invoice.client.email}`);
    } catch (error) {
      if (!signal.aborted) draw();
      showToast(error.message, { tone: 'error' });
    }
  }

  async function markPaid(button) {
    setBusy(button, 'Saving…');
    try {
      invoice = await api.post(`/api/invoices/${invoice.id}/pay`);
      if (!signal.aborted) draw();
      showToast(`${invoice.number} marked as paid`);
    } catch (error) {
      if (!signal.aborted) draw();
      showToast(error.message, { tone: 'error' });
    }
  }

  async function copyLink() {
    const url = `${location.origin}/pay/${invoice.number.toLowerCase()}`;
    try {
      await navigator.clipboard.writeText(url);
      showToast('Payment link copied');
    } catch {
      showToast('Couldn’t copy the link', { tone: 'error' });
    }
  }

  draw();
}
