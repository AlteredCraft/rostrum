import { api } from '../lib/api.js';
import { html, render } from '../lib/html.js';
import { initials, money, shortDate } from '../lib/format.js';
import { icons } from '../components/icons.js';
import { pageSkeleton } from '../components/skeleton.js';

function clientCard(client) {
  return html`
    <article class="card client-card" id="client-${client.id}">
      <header class="client-card-header">
        <span class="avatar avatar-lg" aria-hidden="true">${initials(client.name)}</span>
        <div>
          <h2 class="client-name">${client.name}</h2>
          <p class="muted">${client.contact} · ${client.location}</p>
        </div>
        ${client.overdue ? html`<span class="badge badge-overdue">Overdue</span>` : ''}
      </header>
      <p class="client-email">${icons.mail} <a href="mailto:${client.email}">${client.email}</a></p>
      <dl class="client-stats">
        <div><dt>Billed</dt><dd>${money(client.billed)}</dd></div>
        <div><dt>Outstanding</dt><dd class="${client.outstanding ? 'strong' : 'muted'}">${money(client.outstanding)}</dd></div>
        <div><dt>Invoices</dt><dd>${client.invoiceCount}</dd></div>
      </dl>
      <footer class="client-card-footer">
        <span class="muted">Last invoice ${client.lastInvoiceDate ? shortDate(client.lastInvoiceDate) : '—'}</span>
        <div class="client-card-actions">
          <a class="btn btn-ghost btn-sm" href="/invoices?client=${client.id}">View invoices</a>
          <button type="button" class="btn btn-secondary btn-sm" data-action="new-invoice" data-client-id="${client.id}">New invoice</button>
        </div>
      </footer>
    </article>`;
}

export async function ClientsView(root, { signal }) {
  render(root, pageSkeleton('clients'));
  const clients = await api.get('/api/clients', { signal });
  if (signal.aborted) return;

  const outstanding = clients.reduce((sum, client) => sum + client.outstanding, 0);
  const billed = clients.reduce((sum, client) => sum + client.billed, 0);

  render(root, html`
    <header class="page-header">
      <div>
        <h1>Clients</h1>
        <p class="page-subtitle">${clients.length} clients · ${money(billed)} billed all time · ${money(outstanding)} outstanding</p>
      </div>
      <div class="page-actions">
        <button type="button" class="btn btn-secondary" disabled title="Coming soon">${icons.plus} Add client</button>
      </div>
    </header>
    <div class="client-grid">
      ${clients.map(clientCard)}
    </div>
  `);
}
