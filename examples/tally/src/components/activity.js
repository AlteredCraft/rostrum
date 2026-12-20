import { html } from '../lib/html.js';
import { money, relativeTime } from '../lib/format.js';
import { icons } from './icons.js';

const ACTIVITY = {
  created: { icon: icons.file, text: (e) => html`Draft <a href="/invoices/${e.invoice.id}">${e.invoice.number}</a> created for ${e.client.name}` },
  sent: { icon: icons.send, text: (e) => html`<a href="/invoices/${e.invoice.id}">${e.invoice.number}</a> sent to ${e.client.name}` },
  viewed: { icon: icons.eye, text: (e) => html`${e.client.name} viewed <a href="/invoices/${e.invoice.id}">${e.invoice.number}</a>` },
  paid: { icon: icons.check, text: (e) => html`${e.client.name} paid <a href="/invoices/${e.invoice.id}">${e.invoice.number}</a>` },
  reminder: { icon: icons.bell, text: (e) => html`Payment reminder sent for <a href="/invoices/${e.invoice.id}">${e.invoice.number}</a>` },
};

export function activityList(entries, { showAmounts = true } = {}) {
  if (!entries.length) return html`<p class="muted">No activity yet.</p>`;
  return html`
    <ol class="activity">
      ${entries.map((entry) => {
        const kind = ACTIVITY[entry.type] ?? ACTIVITY.created;
        return html`
          <li class="activity-item activity-${entry.type}">
            <span class="activity-icon">${kind.icon}</span>
            <div class="activity-body">
              <p>${kind.text(entry)}</p>
              <time datetime="${entry.at}">${relativeTime(entry.at)}</time>
            </div>
            ${showAmounts && entry.type === 'paid' ? html`<span class="activity-amount">+${money(entry.invoice.total)}</span>` : ''}
          </li>`;
      })}
    </ol>`;
}
