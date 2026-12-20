import { api } from '../lib/api.js';
import { html, render } from '../lib/html.js';
import { compactMoney, money, monthLabel, shortDate } from '../lib/format.js';
import { session } from '../lib/session.js';
import { activityList } from '../components/activity.js';
import { icons } from '../components/icons.js';
import { pageSkeleton } from '../components/skeleton.js';

function greeting() {
  const hour = new Date().getHours();
  const part = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const firstName = session.me?.name?.split(' ')[0];
  return firstName ? `${part}, ${firstName}` : part;
}

function statCard({ label, value, detail, tone = '', testId }) {
  return html`
    <section class="stat-card ${tone}" data-testid="${testId}">
      <h2 class="stat-label">${label}</h2>
      <p class="stat-value">${value}</p>
      <p class="stat-detail">${detail}</p>
    </section>`;
}

function revenueChart(revenue) {
  const max = Math.max(...revenue.map((month) => month.total), 1);
  const total = revenue.reduce((sum, month) => sum + month.total, 0);
  return html`
    <section class="card chart-card">
      <header class="card-header">
        <div>
          <h2>Payments received</h2>
          <p class="card-subtitle">Last 6 months · ${money(total)}</p>
        </div>
      </header>
      <div class="bar-chart" role="img" aria-label="Payments received per month">
        ${revenue.map((month, index) => html`
          <div class="bar-column ${index === revenue.length - 1 ? 'is-current' : ''}" title="${monthLabel(month.month)}: ${money(month.total)}">
            <span class="bar-value">${month.total ? compactMoney(month.total) : ''}</span>
            <div class="bar" style="--value: ${Math.max(month.total / max, 0.02).toFixed(3)}"></div>
            <span class="bar-label">${monthLabel(month.month)}</span>
          </div>`)}
      </div>
    </section>`;
}

function attentionCard(invoices) {
  return html`
    <section class="card">
      <header class="card-header">
        <div>
          <h2>Needs attention</h2>
          <p class="card-subtitle">${invoices.length ? `${invoices.length} overdue ${invoices.length === 1 ? 'invoice' : 'invoices'}` : 'Nothing overdue'}</p>
        </div>
        <a class="link-sm" href="/invoices?status=overdue">View all</a>
      </header>
      ${invoices.length ? html`
        <ul class="attention-list">
          ${invoices.map((invoice) => html`
            <li>
              <a class="attention-item" href="/invoices/${invoice.id}">
                <span>
                  <strong>${invoice.client.name}</strong>
                  <span class="muted">${invoice.number} · due ${shortDate(invoice.dueDate)}</span>
                </span>
                <span class="attention-amount">
                  <strong>${money(invoice.total)}</strong>
                  <span class="overdue-text">${invoice.daysOverdue} days late</span>
                </span>
              </a>
            </li>`)}
        </ul>` : html`<p class="muted">You’re all caught up.</p>`}
    </section>`;
}

export async function DashboardView(root, { signal }) {
  render(root, pageSkeleton('dashboard'));
  const data = await api.get('/api/dashboard', { signal });
  if (signal.aborted) return;
  const { totals } = data;

  render(root, html`
    <header class="page-header">
      <div>
        <p class="eyebrow">${greeting()}</p>
        <h1>Dashboard</h1>
      </div>
      <div class="page-actions">
        <button type="button" class="btn btn-primary" data-action="new-invoice">${icons.plus} New invoice</button>
      </div>
    </header>

    <div class="stats">
      ${statCard({
        label: 'Outstanding',
        value: money(totals.outstanding),
        detail: `${totals.outstandingCount} open ${totals.outstandingCount === 1 ? 'invoice' : 'invoices'}`,
        testId: 'stat-outstanding',
      })}
      ${statCard({
        label: 'Paid this month',
        value: money(totals.paidThisMonth),
        detail: `${totals.paidThisMonthCount} ${totals.paidThisMonthCount === 1 ? 'payment' : 'payments'} received`,
        tone: 'stat-positive',
        testId: 'stat-paid',
      })}
      ${statCard({
        label: 'Overdue',
        value: money(totals.overdue),
        detail: totals.overdueCount ? `${totals.overdueCount} past due date` : 'Nothing past due',
        tone: totals.overdueCount ? 'stat-warning' : '',
        testId: 'stat-overdue',
      })}
    </div>

    <div class="dashboard-grid">
      ${revenueChart(data.revenue)}
      ${attentionCard(data.attention)}
    </div>

    <section class="card">
      <header class="card-header">
        <div>
          <h2>Recent activity</h2>
          <p class="card-subtitle">${totals.draftCount} ${totals.draftCount === 1 ? 'draft' : 'drafts'} waiting to be sent</p>
        </div>
        <a class="link-sm" href="/invoices">All invoices</a>
      </header>
      ${activityList(data.activity)}
    </section>
  `);
}
