import { createRouter } from './router.js';
import { initials } from './lib/format.js';
import { loadSession, session } from './lib/session.js';
import { installShortcuts } from './lib/shortcuts.js';
import { mountDevBadge } from './components/dev-badge.js';
import { openNewInvoiceDialog } from './components/new-invoice-dialog.js';
import { showToast } from './components/toast.js';
import { ClientsView } from './views/clients.js';
import { DashboardView } from './views/dashboard.js';
import { InvoiceDetailView } from './views/invoice-detail.js';
import { InvoicesView } from './views/invoices.js';
import { NotFoundView } from './views/not-found.js';
import { SettingsView } from './views/settings.js';

const routes = [
  { path: '/', title: 'Dashboard', view: DashboardView },
  { path: '/invoices', title: 'Invoices', view: InvoicesView },
  { path: '/invoices/:id', title: 'Invoice', view: InvoiceDetailView },
  { path: '/clients', title: 'Clients', view: ClientsView },
  { path: '/settings', title: 'Settings', view: SettingsView },
];

function highlightNav(pathname) {
  for (const link of document.querySelectorAll('.nav-link')) {
    const href = link.getAttribute('href');
    const active = href === '/' ? pathname === '/' : pathname === href || pathname.startsWith(`${href}/`);
    if (active) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
}

function renderAccount() {
  const { me } = session;
  document.querySelector('[data-account-name]').textContent = me.name;
  document.querySelector('[data-account-email]').textContent = me.email;
  document.querySelector('[data-account-initials]').textContent = initials(me.name);
}

const router = createRouter(routes, {
  outlet: document.getElementById('view'),
  notFound: NotFoundView,
  onChange: highlightNav,
});

document.addEventListener('click', (event) => {
  const trigger = event.target.closest('[data-action="new-invoice"]');
  if (!trigger) return;
  openNewInvoiceDialog({
    clientId: trigger.dataset.clientId,
    onCreated: async (invoice) => {
      await router.navigate(`/invoices/${invoice.id}`);
      showToast('Invoice created');
    },
  });
});

await loadSession();
renderAccount();
installShortcuts(router);
await router.start();
mountDevBadge();
