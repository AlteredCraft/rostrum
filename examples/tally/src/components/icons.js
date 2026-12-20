import { raw } from '../lib/html.js';

const icon = (body, viewBox = '0 0 20 20') => raw(`<svg class="icon" viewBox="${viewBox}" aria-hidden="true">${body}</svg>`);

export const icons = {
  plus: icon('<path d="M10 4v12M4 10h12"/>'),
  search: icon('<circle cx="9" cy="9" r="5.5"/><path d="m13.5 13.5 3.5 3.5"/>'),
  x: icon('<path d="m5 5 10 10M15 5 5 15"/>'),
  check: icon('<path d="m4.5 10.5 3.5 3.5 7.5-8"/>'),
  send: icon('<path d="M17 3 8.5 11.5M17 3l-5 14-3.5-5.5L3 8z"/>'),
  link: icon('<path d="M8.5 11.5a3.5 3.5 0 0 0 5 0l2.5-2.5a3.5 3.5 0 0 0-5-5L10 5"/><path d="M11.5 8.5a3.5 3.5 0 0 0-5 0L4 11a3.5 3.5 0 0 0 5 5l1-1"/>'),
  download: icon('<path d="M10 3v10M6 9l4 4 4-4M4 16h12"/>'),
  arrowLeft: icon('<path d="M16 10H4M9 5l-5 5 5 5"/>'),
  arrowRight: icon('<path d="M4 10h12M11 5l5 5-5 5"/>'),
  alert: icon('<path d="M10 3 2 17h16z"/><path d="M10 8v4M10 14.5v.5"/>'),
  eye: icon('<path d="M2 10s3-5.5 8-5.5S18 10 18 10s-3 5.5-8 5.5S2 10 2 10Z"/><circle cx="10" cy="10" r="2.5"/>'),
  bell: icon('<path d="M5 8a5 5 0 0 1 10 0c0 5 2 6 2 6H3s2-1 2-6M8.5 17a1.5 1.5 0 0 0 3 0"/>'),
  file: icon('<path d="M5 2.5h7l3 3v12H5zM12 2.5v3h3"/>'),
  mail: icon('<rect x="2.5" y="4.5" width="15" height="11" rx="1.5"/><path d="m3 5.5 7 5.5 7-5.5"/>'),
  pin: icon('<path d="M10 17.5s-5.5-5-5.5-9a5.5 5.5 0 0 1 11 0c0 4-5.5 9-5.5 9Z"/><circle cx="10" cy="8.5" r="2"/>'),
};
