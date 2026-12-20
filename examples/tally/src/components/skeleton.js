import { html } from '../lib/html.js';

export function pageSkeleton(title) {
  return html`
    <div class="skeleton-page" aria-busy="true" aria-label="Loading ${title}">
      <div class="skeleton skeleton-title"></div>
      <div class="skeleton skeleton-block"></div>
      <div class="skeleton skeleton-block skeleton-tall"></div>
    </div>`;
}
