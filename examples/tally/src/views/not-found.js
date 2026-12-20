import { html, render } from '../lib/html.js';

export function NotFoundView(root, { message = 'The page you’re looking for doesn’t exist or has moved.' } = {}) {
  document.title = 'Not found · Tally';
  render(root, html`
    <div class="empty-state">
      <p class="eyebrow">404</p>
      <h1>Page not found</h1>
      <p>${message}</p>
      <a class="btn btn-secondary" href="/">Back to dashboard</a>
    </div>`);
}
