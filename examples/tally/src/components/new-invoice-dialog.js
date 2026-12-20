import { api } from '../lib/api.js';
import { html, render } from '../lib/html.js';
import { useId } from '../lib/ids.js';
import { addDaysISO, currencySymbol, money } from '../lib/format.js';
import { session } from '../lib/session.js';
import { icons } from './icons.js';

function lineItemRow() {
  const row = document.createElement('div');
  row.className = 'line-item';
  render(row, html`
    <input class="input" name="description" aria-label="Description" placeholder="e.g. Homepage design" autocomplete="off">
    <input class="input num" name="quantity" type="number" aria-label="Quantity" min="0" step="0.25" value="1" inputmode="decimal">
    <div class="input-affix">
      <span aria-hidden="true">${currencySymbol()}</span>
      <input class="input num" name="rate" type="number" aria-label="Rate" min="0" step="0.01" placeholder="0.00" inputmode="decimal">
    </div>
    <output class="line-amount num">${money(0)}</output>
    <button type="button" class="icon-btn" aria-label="Remove line item">${icons.x}</button>
  `);
  return row;
}

function readLine(row) {
  const description = row.querySelector('[name="description"]').value.trim();
  const quantity = Number(row.querySelector('[name="quantity"]').value || 0);
  const rateValue = row.querySelector('[name="rate"]').value;
  const unitAmount = Math.round(Number(rateValue || 0) * 100);
  return { description, quantity, unitAmount, blank: !description && !rateValue };
}

export function openNewInvoiceDialog({ clientId, onCreated } = {}) {
  if (document.querySelector('dialog.modal[open]')) return;

  const titleId = useId();
  const clientFieldId = useId();
  const dueFieldId = useId();
  const notesFieldId = useId();

  const dialog = document.createElement('dialog');
  dialog.className = 'modal';
  dialog.setAttribute('aria-labelledby', titleId);
  render(dialog, html`
    <form class="modal-form" novalidate>
      <header class="modal-header">
        <div>
          <h2 id="${titleId}">New invoice</h2>
          <p class="modal-subtitle">Saved as a draft. Nothing is emailed until you send it.</p>
        </div>
        <button type="button" class="icon-btn" aria-label="Close" data-dismiss>${icons.x}</button>
      </header>

      <div class="modal-body">
        <div class="form-grid">
          <div class="field">
            <label for="${clientFieldId}">Client</label>
            <select class="input" id="${clientFieldId}" name="clientId" disabled>
              <option value="">Loading clients…</option>
            </select>
          </div>
          <div class="field">
            <label for="${dueFieldId}">Due date</label>
            <input class="input" id="${dueFieldId}" name="dueDate" type="date" value="${addDaysISO(session.settings?.paymentTerms ?? 30)}">
          </div>
        </div>

        <fieldset class="line-items">
          <legend>Line items</legend>
          <div class="line-items-head" aria-hidden="true">
            <span>Description</span><span class="num">Qty</span><span class="num">Rate</span><span class="num">Amount</span><span></span>
          </div>
          <div class="line-items-rows"></div>
          <button type="button" class="btn btn-ghost btn-sm add-line">${icons.plus} Add line item</button>
        </fieldset>

        <div class="field">
          <label for="${notesFieldId}">Notes <span class="optional">Optional</span></label>
          <textarea class="input" id="${notesFieldId}" name="notes" rows="2" placeholder="Thanks for your business!"></textarea>
        </div>

        <p class="form-error" role="alert" hidden></p>
      </div>

      <footer class="modal-footer">
        <div class="modal-total">
          <span>Total</span>
          <output data-testid="invoice-total">${money(0)}</output>
        </div>
        <div class="modal-actions">
          <button type="button" class="btn btn-secondary" data-dismiss>Cancel</button>
          <button type="submit" class="btn btn-primary">Create invoice</button>
        </div>
      </footer>
    </form>
  `);

  const form = dialog.querySelector('form');
  const rows = dialog.querySelector('.line-items-rows');
  const clientSelect = dialog.querySelector('select[name="clientId"]');
  const totalOutput = dialog.querySelector('[data-testid="invoice-total"]');
  const errorMessage = dialog.querySelector('.form-error');
  const submitButton = dialog.querySelector('button[type="submit"]');
  let submitting = false;

  function recalculate() {
    let total = 0;
    for (const row of rows.children) {
      const line = readLine(row);
      const amount = Math.round(line.quantity * line.unitAmount);
      row.querySelector('.line-amount').textContent = money(amount);
      total += amount;
    }
    totalOutput.textContent = money(total);
    rows.querySelectorAll('[aria-label="Remove line item"]').forEach((button) => {
      button.disabled = rows.children.length === 1;
    });
  }

  function addLine({ focus = false } = {}) {
    const row = lineItemRow();
    rows.append(row);
    recalculate();
    if (focus) row.querySelector('[name="description"]').focus();
  }

  function showError(message) {
    errorMessage.textContent = message;
    errorMessage.hidden = !message;
  }

  rows.addEventListener('input', recalculate);
  rows.addEventListener('click', (event) => {
    const remove = event.target.closest('[aria-label="Remove line item"]');
    if (!remove) return;
    remove.closest('.line-item').remove();
    recalculate();
  });
  dialog.querySelector('.add-line').addEventListener('click', () => addLine({ focus: true }));

  dialog.addEventListener('click', (event) => {
    if (event.target === dialog || event.target.closest('[data-dismiss]')) dialog.close();
  });
  dialog.addEventListener('cancel', (event) => {
    if (submitting) event.preventDefault();
  });
  dialog.addEventListener('close', () => dialog.remove());

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    showError('');

    const lines = [...rows.children].map(readLine).filter((line) => !line.blank);
    const payload = {
      clientId: Number(clientSelect.value),
      dueDate: form.elements.dueDate.value,
      notes: form.elements.notes.value,
      items: lines.map(({ description, quantity, unitAmount }) => ({ description, quantity, unitAmount })),
    };

    if (!payload.clientId) return showError('Choose a client for this invoice.');
    if (lines.length === 0) return showError('Add at least one line item.');
    if (lines.some((line) => !line.description)) return showError('Every line item needs a description.');

    submitting = true;
    submitButton.disabled = true;
    submitButton.textContent = 'Creating…';
    try {
      const invoice = await api.post('/api/invoices', payload);
      submitting = false;
      dialog.close();
      onCreated?.(invoice);
    } catch (error) {
      submitting = false;
      submitButton.disabled = false;
      submitButton.textContent = 'Create invoice';
      showError(error.message);
    }
  });

  document.body.append(dialog);
  dialog.showModal();
  addLine();

  api.get('/api/clients').then((clients) => {
    render(clientSelect, html`
      <option value="">Select a client</option>
      ${clients.map((client) => html`<option value="${client.id}">${client.name}</option>`)}
    `);
    clientSelect.disabled = false;
    if (clientId) clientSelect.value = String(clientId);
    if (!dialog.contains(document.activeElement) || document.activeElement.matches('[aria-label="Close"]')) {
      clientSelect.focus();
    }
  }).catch(() => showError('Couldn’t load your clients. Close this dialog and try again.'));
}
