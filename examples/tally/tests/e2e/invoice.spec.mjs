import { test, expect } from '@playwright/test';

const EMAIL = process.env.DEMO_EMAIL ?? 'ada@example.test';
const PASSWORD = process.env.DEMO_PASSWORD;

async function signIn(page) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(EMAIL);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  await signIn(page);
  // Each test starts from the seeded data (16 invoices, next number INV-1043).
  await page.request.post('/api/dev/reset');
});

test('creates a draft invoice with two line items', async ({ page }) => {
  await page.getByRole('link', { name: 'Invoices', exact: true }).click();
  await expect(page.getByTestId('invoices-table')).toBeVisible();

  await page.getByRole('button', { name: 'New invoice' }).click();
  const dialog = page.getByRole('dialog', { name: 'New invoice' });
  await expect(dialog).toBeVisible();

  // The client list loads after the dialog opens.
  await expect(dialog.getByLabel('Client')).toBeEnabled();
  await dialog.getByLabel('Client').selectOption({ label: 'Larkspur Coffee Co.' });

  await dialog.getByRole('textbox', { name: 'Description' }).first().fill('Holiday menu illustrations');
  await dialog.getByRole('spinbutton', { name: 'Quantity' }).first().fill('4');
  await dialog.getByRole('spinbutton', { name: 'Rate' }).first().fill('350');

  await dialog.getByRole('button', { name: 'Add line item' }).click();
  await dialog.getByRole('textbox', { name: 'Description' }).nth(1).fill('Print production');
  await dialog.getByRole('spinbutton', { name: 'Quantity' }).nth(1).fill('1');
  await dialog.getByRole('spinbutton', { name: 'Rate' }).nth(1).fill('240');

  await expect(dialog.getByTestId('invoice-total')).toHaveText('$1,640.00');

  await dialog.getByRole('button', { name: 'Create invoice' }).click();

  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(/\/invoices\/1043$/);
  await expect(page.getByRole('heading', { level: 1, name: 'INV-1043' })).toBeVisible();
  await expect(page.getByTestId('invoice-status')).toHaveText('Draft');
  await expect(page.getByRole('status').filter({ hasText: 'Invoice created' })).toBeVisible();
});

test('requires a client before saving', async ({ page }) => {
  await page.getByRole('button', { name: 'New invoice' }).click();
  const dialog = page.getByRole('dialog', { name: 'New invoice' });
  await dialog.getByRole('textbox', { name: 'Description' }).fill('Discovery workshop');
  await dialog.getByRole('spinbutton', { name: 'Rate' }).fill('900');
  await dialog.getByRole('button', { name: 'Create invoice' }).click();

  await expect(dialog.getByRole('alert')).toHaveText('Choose a client for this invoice.');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
});

test('sends a draft invoice', async ({ page }) => {
  await page.goto('/invoices/1042');
  await expect(page.getByTestId('invoice-status')).toHaveText('Draft');

  await page.getByRole('button', { name: 'Send' }).click();
  // Sending waits on the mail provider, which takes a few seconds.
  await expect(page.getByTestId('invoice-status')).toHaveText('Sent', { timeout: 10_000 });
  await expect(page.getByRole('status').filter({ hasText: 'INV-1042 sent to' })).toBeVisible();
});
