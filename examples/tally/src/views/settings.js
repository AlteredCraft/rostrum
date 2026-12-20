import { api } from '../lib/api.js';
import { html, render } from '../lib/html.js';
import { fieldId } from '../lib/ids.js';
import { session } from '../lib/session.js';
import { pageSkeleton } from '../components/skeleton.js';

const CURRENCIES = [
  ['USD', 'US dollar (USD)'],
  ['EUR', 'Euro (EUR)'],
  ['GBP', 'British pound (GBP)'],
  ['CAD', 'Canadian dollar (CAD)'],
  ['AUD', 'Australian dollar (AUD)'],
];

const PAYMENT_TERMS = [7, 14, 30, 45, 60];

const SWITCHES = [
  ['reminders', 'Send payment reminders', 'Email clients 3 days before an invoice is due, and again when it’s late.'],
  ['attachPdf', 'Attach a PDF to invoice emails', 'Clients get a PDF copy alongside the payment link.'],
  ['weeklySummary', 'Weekly summary', 'A Monday email with what was paid, sent and overdue last week.'],
  ['lateFees', 'Add late fees automatically', 'Adds 1.5% to invoices that are more than 30 days overdue.'],
];

function switchRow(key, label, hint, checked) {
  const id = fieldId();
  return html`
    <div class="setting-row">
      <div class="setting-text">
        <label class="setting-label" for="${id}">${label}</label>
        <p class="setting-hint" id="${id}-hint">${hint}</p>
      </div>
      <button type="button" role="switch" class="switch" id="${id}" name="${key}" aria-checked="${checked ? 'true' : 'false'}" aria-describedby="${id}-hint">
        <span class="switch-thumb"></span>
      </button>
    </div>`;
}

export async function SettingsView(root, { signal }) {
  render(root, pageSkeleton('settings'));
  const settings = await api.get('/api/settings', { signal });
  if (signal.aborted) return;

  const ids = { name: fieldId(), address: fieldId(), email: fieldId(), currency: fieldId(), terms: fieldId() };

  render(root, html`
    <header class="page-header">
      <div>
        <h1>Settings</h1>
        <p class="page-subtitle">Changes are saved automatically.</p>
      </div>
      <p class="save-status" role="status"></p>
    </header>

    <div class="settings">
      <section class="card settings-section">
        <div class="settings-intro">
          <h2>Business profile</h2>
          <p class="muted">Shown at the top of every invoice.</p>
        </div>
        <div class="settings-fields">
          <div class="field">
            <label for="${ids.name}">Business name</label>
            <input class="input" id="${ids.name}" name="businessName" value="${settings.businessName}" autocomplete="organization">
          </div>
          <div class="field">
            <label for="${ids.email}">Account email</label>
            <input class="input" id="${ids.email}" value="${session.me?.email ?? ''}" readonly>
          </div>
          <div class="field">
            <label for="${ids.address}">Address</label>
            <textarea class="input" id="${ids.address}" name="address" rows="2">${settings.address}</textarea>
          </div>
        </div>
      </section>

      <section class="card settings-section">
        <div class="settings-intro">
          <h2>Invoicing</h2>
          <p class="muted">Defaults for new invoices.</p>
        </div>
        <div class="settings-fields settings-fields-row">
          <div class="field">
            <label for="${ids.currency}">Currency</label>
            <select class="input" id="${ids.currency}" name="currency">
              ${CURRENCIES.map(([code, label]) => html`<option value="${code}" ${code === settings.currency ? 'selected' : ''}>${label}</option>`)}
            </select>
          </div>
          <div class="field">
            <label for="${ids.terms}">Payment terms</label>
            <select class="input" id="${ids.terms}" name="paymentTerms">
              ${PAYMENT_TERMS.map((days) => html`<option value="${days}" ${days === settings.paymentTerms ? 'selected' : ''}>Net ${days}</option>`)}
            </select>
          </div>
        </div>
      </section>

      <section class="card settings-section">
        <div class="settings-intro">
          <h2>Notifications</h2>
          <p class="muted">What Tally sends on your behalf.</p>
        </div>
        <div class="settings-fields">
          ${SWITCHES.map(([key, label, hint]) => switchRow(key, label, hint, settings[key]))}
        </div>
      </section>
    </div>
  `);

  const status = root.querySelector('.save-status');
  let clearTimer;

  async function save(patch) {
    clearTimeout(clearTimer);
    status.dataset.state = 'saving';
    status.textContent = 'Saving…';
    try {
      session.settings = await api.put('/api/settings', patch);
      status.dataset.state = 'saved';
      status.textContent = 'Saved';
      clearTimer = setTimeout(() => {
        status.textContent = '';
        delete status.dataset.state;
      }, 2500);
    } catch (error) {
      status.dataset.state = 'error';
      status.textContent = error.message;
    }
  }

  root.querySelectorAll('[role="switch"]').forEach((toggle) => {
    toggle.addEventListener('click', () => {
      const checked = toggle.getAttribute('aria-checked') !== 'true';
      toggle.setAttribute('aria-checked', String(checked));
      save({ [toggle.getAttribute('name')]: checked });
    });
  });

  root.querySelector('[name="currency"]').addEventListener('change', (event) => save({ currency: event.target.value }));
  root.querySelector('[name="paymentTerms"]').addEventListener('change', (event) => save({ paymentTerms: Number(event.target.value) }));

  for (const name of ['businessName', 'address']) {
    const input = root.querySelector(`[name="${name}"]`);
    input.addEventListener('change', () => {
      if (name === 'businessName' && !input.value.trim()) {
        input.value = session.settings.businessName;
        return;
      }
      save({ [name]: input.value });
    });
  }
}
