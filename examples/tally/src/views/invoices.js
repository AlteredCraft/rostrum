import { api } from '../lib/api.js';
import { html, render } from '../lib/html.js';
import { fieldId } from '../lib/ids.js';
import { dueLabel, money, shortDate } from '../lib/format.js';
import { icons } from '../components/icons.js';
import { pageSkeleton } from '../components/skeleton.js';
import { statusBadge, STATUS_LABELS } from '../components/status-badge.js';
import { showToast } from '../components/toast.js';

const STATUS_OPTIONS = ['all', 'draft', 'sent', 'overdue', 'paid'];

function matches(invoice, { q, status, client }) {
  if (status !== 'all' && invoice.status !== status) return false;
  if (client && invoice.client.id !== Number(client)) return false;
  if (!q) return true;
  const haystack = [invoice.number, invoice.client.name, ...invoice.items.map((item) => item.description)].join(' ').toLowerCase();
  return haystack.includes(q.toLowerCase());
}

function invoiceRow(invoice) {
  const canMarkPaid = invoice.status === 'sent' || invoice.status === 'overdue';
  return html`
    <tr id="invoice-${invoice.id}" class="row-link" data-href="/invoices/${invoice.id}">
      <td><a class="invoice-number" href="/invoices/${invoice.id}">${invoice.number}</a></td>
      <td>
        <span class="cell-primary">${invoice.client.name}</span>
        <span class="cell-secondary">${invoice.items[0]?.description}${invoice.items.length > 1 ? ` + ${invoice.items.length - 1} more` : ''}</span>
      </td>
      <td>${shortDate(invoice.issueDate)}</td>
      <td class="${invoice.status === 'overdue' ? 'overdue-text' : ''}">${invoice.status === 'draft' ? '—' : dueLabel(invoice)}</td>
      <td class="num strong">${money(invoice.total)}</td>
      <td>${statusBadge(invoice.status)}</td>
      <td class="row-actions">
        ${canMarkPaid ? html`<button type="button" class="icon-btn row-action-pay" aria-label="Mark as paid" title="Mark as paid">${icons.check}</button>` : ''}
      </td>
    </tr>`;
}

export async function InvoicesView(root, { query, navigate, signal }) {
  render(root, pageSkeleton('invoices'));
  let invoices = await api.get('/api/invoices', { signal });
  if (signal.aborted) return;

  const filters = {
    q: query.get('q') ?? '',
    status: STATUS_OPTIONS.includes(query.get('status')) ? query.get('status') : 'all',
    client: query.get('client') ?? '',
  };
  const clientName = invoices.find((invoice) => String(invoice.client.id) === filters.client)?.client.name;
  const searchId = fieldId();
  const statusId = fieldId();

  render(root, html`
    <header class="page-header">
      <div>
        <h1>Invoices</h1>
        <p class="page-subtitle" data-summary></p>
      </div>
      <div class="page-actions">
        <button type="button" class="btn btn-primary" data-action="new-invoice">${icons.plus} New invoice</button>
      </div>
    </header>

    <div class="toolbar">
      <div class="search-field">
        ${icons.search}
        <input class="input" id="${searchId}" type="search" name="q" placeholder="Search invoices" aria-label="Search invoices" autocomplete="off" value="${filters.q}">
        <kbd aria-hidden="true">/</kbd>
      </div>
      <div class="inline-field">
        <label for="${statusId}">Status</label>
        <select class="input" id="${statusId}" name="status">
          ${STATUS_OPTIONS.map((value) => html`<option value="${value}" ${value === filters.status ? 'selected' : ''}>${value === 'all' ? 'All statuses' : STATUS_LABELS[value]}</option>`)}
        </select>
      </div>
      ${clientName ? html`
        <span class="filter-chip">
          Client: ${clientName}
          <a href="/invoices" aria-label="Clear client filter">${icons.x}</a>
        </span>` : ''}
    </div>

    <div class="card table-card">
      <table class="table" data-testid="invoices-table">
        <thead>
          <tr>
            <th scope="col">Invoice</th>
            <th scope="col">Client</th>
            <th scope="col">Issued</th>
            <th scope="col">Due</th>
            <th scope="col" class="num">Amount</th>
            <th scope="col">Status</th>
            <th scope="col"><span class="visually-hidden">Actions</span></th>
          </tr>
        </thead>
        <tbody></tbody>
      </table>
      <p class="table-footer" aria-live="polite"></p>
    </div>
  `);

  const tbody = root.querySelector('tbody');
  const footer = root.querySelector('.table-footer');
  const summary = root.querySelector('[data-summary]');
  const search = root.querySelector('input[type="search"]');
  const statusSelect = root.querySelector('select[name="status"]');

  function syncUrl() {
    const params = new URLSearchParams();
    if (filters.q) params.set('q', filters.q);
    if (filters.status !== 'all') params.set('status', filters.status);
    if (filters.client) params.set('client', filters.client);
    const search = params.toString();
    history.replaceState(null, '', `/invoices${search ? `?${search}` : ''}`);
  }

  function update() {
    const visible = invoices.filter((invoice) => matches(invoice, filters));
    render(tbody, visible.length
      ? html`${visible.map(invoiceRow)}`
      : html`<tr class="empty-row"><td colspan="7">No invoices match your filters.</td></tr>`);
    footer.textContent = `Showing ${visible.length} of ${invoices.length} invoices`;

    const open = invoices.filter((invoice) => invoice.status === 'sent' || invoice.status === 'overdue');
    summary.textContent = `${invoices.length} invoices · ${money(open.reduce((sum, invoice) => sum + invoice.total, 0))} outstanding`;
  }

  search.addEventListener('input', () => {
    filters.q = search.value.trim();
    syncUrl();
    update();
  });

  statusSelect.addEventListener('change', () => {
    filters.status = statusSelect.value;
    syncUrl();
    update();
  });

  tbody.addEventListener('click', async (event) => {
    const row = event.target.closest('tr.row-link');
    if (!row) return;

    const payButton = event.target.closest('.row-action-pay');
    if (payButton) {
      const id = Number(row.id.replace('invoice-', ''));
      payButton.disabled = true;
      payButton.classList.add('is-loading');
      try {
        const updated = await api.post(`/api/invoices/${id}/pay`);
        invoices = invoices.map((invoice) => (invoice.id === id ? updated : invoice));
        if (!signal.aborted) update();
        showToast(`${updated.number} marked as paid`);
      } catch (error) {
        payButton.disabled = false;
        payButton.classList.remove('is-loading');
        showToast(error.message, { tone: 'error' });
      }
      return;
    }

    if (!event.target.closest('a, button')) navigate(row.dataset.href);
  });

  update();
}
