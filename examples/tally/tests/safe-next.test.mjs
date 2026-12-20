import { test } from 'node:test';
import assert from 'node:assert/strict';
import { safeNext } from '../lib/safe-next.mjs';

test('a path on this site is where sign-in goes next', () => {
  assert.equal(safeNext('/invoices?status=overdue'), '/invoices?status=overdue');
  assert.equal(safeNext('/invoices/12#history'), '/invoices/12#history');
});

test('anything a browser could read as another site goes to the home page', () => {
  for (const next of ['//evil.example', '/\\evil.example', '/\\/evil.example', '/\t/evil.example', '/\n/evil.example', 'https://evil.example/', 'javascript:alert(1)', '', undefined, null, 12]) {
    assert.equal(safeNext(next), '/', JSON.stringify(next));
  }
});
