import { api } from './api.js';

export const session = {
  me: null,
  settings: null,
};

export async function loadSession() {
  const [me, settings] = await Promise.all([api.get('/api/me'), api.get('/api/settings')]);
  session.me = me;
  session.settings = settings;
  return session;
}

export function currentCurrency() {
  return session.settings?.currency ?? 'USD';
}
