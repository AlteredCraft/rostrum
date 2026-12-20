import { currentCurrency } from './session.js';

const formatters = new Map();

function formatter(key, factory) {
  if (!formatters.has(key)) formatters.set(key, factory());
  return formatters.get(key);
}

export function money(cents, currency = currentCurrency()) {
  return formatter(`money:${currency}`, () => new Intl.NumberFormat('en-US', { style: 'currency', currency })).format(cents / 100);
}

export function compactMoney(cents, currency = currentCurrency()) {
  return formatter(`compact:${currency}`, () => new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    notation: 'compact',
    maximumFractionDigits: 1,
  })).format(cents / 100);
}

export function currencySymbol(currency = currentCurrency()) {
  const parts = new Intl.NumberFormat('en-US', { style: 'currency', currency }).formatToParts(0);
  return parts.find((part) => part.type === 'currency')?.value ?? '$';
}

export function parseDate(value) {
  if (!value) return null;
  return value.length === 10 ? new Date(`${value}T00:00:00`) : new Date(value);
}

export function shortDate(value) {
  const date = parseDate(value);
  if (!date) return '—';
  return formatter('date', () => new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' })).format(date);
}

export function monthLabel(key) {
  return formatter('month', () => new Intl.DateTimeFormat('en-US', { month: 'short' })).format(new Date(`${key}-01T00:00:00`));
}

export function todayISO() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

export function addDaysISO(days, from = new Date()) {
  const date = new Date(from);
  date.setDate(date.getDate() + days);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function daysBetween(fromISO, toISO) {
  return Math.round((parseDate(toISO) - parseDate(fromISO)) / 86_400_000);
}

export function relativeTime(value) {
  const date = parseDate(value);
  const seconds = Math.round((Date.now() - date.getTime()) / 1000);
  if (seconds < 45) return 'Just now';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} hr ago`;
  const days = daysBetween(value.slice(0, 10), todayISO()) || 1;
  if (days === 1) return 'Yesterday';
  if (days < 7) return `${days} days ago`;
  return shortDate(value);
}

export function dueLabel(invoice) {
  if (invoice.status === 'paid') return `Paid ${shortDate(invoice.paidAt)}`;
  const days = daysBetween(todayISO(), invoice.dueDate);
  if (days === 0) return 'Due today';
  if (days < 0) return `${-days} ${days === -1 ? 'day' : 'days'} overdue`;
  return `Due in ${days} ${days === 1 ? 'day' : 'days'}`;
}

export function initials(name = '') {
  return name.split(/\s+/).filter((word) => /^\p{L}/u.test(word)).slice(0, 2).map((word) => word[0].toUpperCase()).join('');
}
