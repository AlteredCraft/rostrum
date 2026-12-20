import { addDays, toISODate } from './lib/dates.mjs';

// Demo data for local development. Dates are relative to "now" so the
// dashboard always has something paid this month and something overdue.

const clients = [
  { id: 1, name: 'Northwind Studio', contact: 'Priya Raman', email: 'priya@northwind.example.test', location: 'Portland, OR' },
  { id: 2, name: 'Larkspur Coffee Co.', contact: 'Tomás Ibarra', email: 'tomas@larkspur.example.test', location: 'Austin, TX' },
  { id: 3, name: 'Halcyon Health', contact: 'Mei Chen', email: 'accounts@halcyon.example.test', location: 'Boston, MA' },
  { id: 4, name: 'Fieldnote Press', contact: 'Jonah Weiss', email: 'jonah@fieldnote.example.test', location: 'Brooklyn, NY' },
  { id: 5, name: 'Brightline Robotics', contact: 'Sana Qureshi', email: 'ap@brightline.example.test', location: 'Pittsburgh, PA' },
  { id: 6, name: 'Marlow & Finch LLP', contact: 'Eleanor Marlow', email: 'billing@marlowfinch.example.test', location: 'Chicago, IL' },
  { id: 7, name: 'Openshelf Foundation', contact: 'Kofi Mensah', email: 'kofi@openshelf.example.test', location: 'Oakland, CA' },
  { id: 8, name: 'Cobalt Bike Works', contact: 'Ruth Okafor', email: 'ruth@cobaltbikes.example.test', location: 'Denver, CO' },
];

// [id, clientId, { issued, terms, sent, paid, viewed }, items, notes]
// Day values are offsets from today; `paid: ['month', n]` keeps a payment inside the current month.
const invoiceSpecs = [
  [1027, 1, { issued: -160, sent: -160, paid: -141 }, [['Brand guidelines v2', 1, 480000]]],
  [1028, 3, { issued: -131, sent: -130, paid: -112 }, [['Patient portal UX audit (hours)', 32, 14500]]],
  [1029, 4, { issued: -104, sent: -104, paid: -90 }, [['Book cover design', 3, 95000], ['Interior typesetting', 1, 120000]]],
  [1030, 5, { issued: -79, sent: -79, paid: -62 }, [['Investor deck design', 1, 360000], ['Custom icon set', 24, 4500]]],
  [1031, 2, { issued: -55, sent: -55, paid: -40 }, [['Packaging illustrations', 6, 42000], ['Menu redesign', 1, 85000]]],
  [1032, 1, { issued: -41, sent: -41, paid: -26 }, [['Website design sprint', 1, 650000]]],
  [1033, 6, { issued: -28, sent: -28, paid: ['month', -9] }, [['Website accessibility review (hours)', 18, 16000]]],
  [1034, 3, { issued: -21, sent: -21, paid: ['month', -3] }, [['Design system components (hours)', 40, 14500]]],
  [1035, 7, { issued: -45, sent: -45, viewed: -38 }, [['Annual report layout', 1, 420000], ['Infographics', 5, 28000]], 'Grant-funded project — please reference PO 7731.'],
  [1036, 8, { issued: -38, sent: -38, viewed: -36 }, [['Product photo retouching', 60, 1800], ['Lookbook layout', 1, 140000]]],
  [1037, 5, { issued: -12, sent: -12, viewed: -2 }, [['Trade show booth graphics', 1, 520000]]],
  [1038, 4, { issued: -9, terms: 14, sent: -9, viewed: -1 }, [['Catalog design — Spring list', 1, 380000], ['Author photo edits', 12, 3500]]],
  [1039, 2, { issued: -4, sent: -4 }, [['Seasonal campaign assets', 1, 240000], ['Social media templates', 8, 9000]]],
  [1040, 1, { issued: -2 }, [['Design support retainer (hours)', 20, 15000]], 'Retainer for January.'],
  [1041, 6, { issued: -1 }, [['Client intake form redesign', 1, 185000]]],
  [1042, 8, { issued: 0 }, [['Spring campaign landing page', 1, 320000], ['Copy editing (hours)', 4, 8500]]],
];

export const SEED_SETTINGS = {
  businessName: 'Moreau Studio',
  ownerName: 'Ada Moreau',
  address: '418 Alder Street, Suite 3\nPortland, OR 97205',
  currency: 'USD',
  paymentTerms: 30,
  reminders: true,
  attachPdf: true,
  weeklySummary: false,
  lateFees: false,
};

export function createSeedState(now = new Date()) {
  const day = (offset) => toISODate(addDays(now, offset));
  const at = (offset, hour, minute) => {
    const date = addDays(now, offset);
    date.setHours(hour, minute, 0, 0);
    return new Date(Math.min(date.getTime(), now.getTime() - 60_000)).toISOString();
  };
  const clampToMonth = (offset) => Math.max(offset, -(now.getDate() - 1));

  const invoices = [];
  const activity = [];
  const log = (type, invoiceId, timestamp) => activity.push({ id: activity.length + 1, type, invoiceId, at: timestamp });

  for (const [id, clientId, when, items, notes = ''] of invoiceSpecs) {
    const terms = when.terms ?? SEED_SETTINGS.paymentTerms;
    const paidOffset = Array.isArray(when.paid) ? clampToMonth(when.paid[1]) : when.paid;
    const invoice = {
      id,
      number: `INV-${id}`,
      clientId,
      status: paidOffset !== undefined ? 'paid' : when.sent !== undefined ? 'sent' : 'draft',
      issueDate: day(when.issued),
      dueDate: day(when.issued + terms),
      sentAt: when.sent !== undefined ? at(when.sent, 9, 40 + (id % 17)) : null,
      paidAt: paidOffset !== undefined ? at(paidOffset, 14, 5 + (id % 50)) : null,
      items: items.map(([description, quantity, unitAmount]) => ({ description, quantity, unitAmount })),
      notes,
    };
    invoices.push(invoice);

    log('created', id, at(when.issued, 9, 12 + (id % 20)));
    if (invoice.sentAt) log('sent', id, invoice.sentAt);
    if (when.viewed !== undefined) log('viewed', id, at(when.viewed, 11, 30 + (id % 25)));
    if (invoice.paidAt) log('paid', id, invoice.paidAt);
  }

  log('reminder', 1035, at(-14, 8, 0));
  log('reminder', 1036, at(-7, 8, 0));

  activity.sort((a, b) => a.at.localeCompare(b.at));
  activity.forEach((entry, index) => { entry.id = index + 1; });

  return {
    clients: structuredClone(clients),
    invoices,
    activity,
    settings: { ...SEED_SETTINGS },
    nextInvoiceId: Math.max(...invoices.map((invoice) => invoice.id)) + 1,
    nextActivityId: activity.length + 1,
  };
}
