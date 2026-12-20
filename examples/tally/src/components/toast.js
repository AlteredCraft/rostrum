import { html, render } from '../lib/html.js';
import { icons } from './icons.js';

const DEFAULT_DURATION_MS = 4000;

export function showToast(message, { tone = 'success', duration = DEFAULT_DURATION_MS } = {}) {
  const region = document.getElementById('toasts');
  const toast = document.createElement('div');
  toast.className = `toast toast-${tone}`;
  toast.setAttribute('role', tone === 'error' ? 'alert' : 'status');
  render(toast, html`
    <span class="toast-icon">${tone === 'error' ? icons.alert : icons.check}</span>
    <p class="toast-message">${message}</p>
    <button type="button" class="toast-close" aria-label="Dismiss">${icons.x}</button>
  `);
  region.append(toast);
  requestAnimationFrame(() => toast.classList.add('is-visible'));

  const dismiss = () => {
    toast.classList.remove('is-visible');
    toast.addEventListener('transitionend', () => toast.remove(), { once: true });
    setTimeout(() => toast.remove(), 400);
  };
  const timer = setTimeout(dismiss, duration);
  toast.querySelector('.toast-close').addEventListener('click', () => {
    clearTimeout(timer);
    dismiss();
  });
}
