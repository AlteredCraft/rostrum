import { api } from '../lib/api.js';

// Only rendered when the server exposes /api/dev/info, i.e. outside production.
export async function mountDevBadge() {
  let info;
  try {
    info = await api.get('/api/dev/info');
  } catch {
    return;
  }
  const badge = document.createElement('div');
  badge.className = 'dev-badge';
  badge.title = `NODE_ENV=${info.env}`;
  badge.textContent = ['DEV', info.branch, info.commit].filter(Boolean).join(' · ');
  document.body.append(badge);
}
