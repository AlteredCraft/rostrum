import { html } from '../lib/html.js';

export const STATUS_LABELS = {
  draft: 'Draft',
  sent: 'Sent',
  overdue: 'Overdue',
  paid: 'Paid',
};

export function statusBadge(status, { testId } = {}) {
  return html`<span class="badge badge-${status}" ${testId ? html`data-testid="${testId}"` : ''}>${STATUS_LABELS[status] ?? status}</span>`;
}
