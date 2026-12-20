import { test } from 'node:test';
import assert from 'node:assert/strict';
import { open, targets, listed } from '../src/index.mjs';

const fixture = new URL('./fixtures/page.html', import.meta.url).href;

test('a page\'s targets are listed with a selector that finds each one', async () => {
  const { browser, page } = await open({ width: 640, height: 400, dpr: 1 });
  try {
    await page.goto(fixture);
    const found = await targets(page), by = selector => found.find(t => t.selector === selector);
    assert.deepEqual({ ...by('#q'), x: 0, y: 0, w: 0, h: 0 }, { selector: '#q', kind: 'act', role: 'textbox', name: 'Question', x: 0, y: 0, w: 0, h: 0, inWindow: true });
    const send = found.find(t => t.name === 'Send');
    assert.deepEqual([send.kind, send.role, send.selector], ['act', 'button', '::-p-aria([name="Send"][role="button"])']);
    assert.deepEqual([by('#far').inWindow, by('#again').role, by('form').kind], [false, 'link', 'frame']);
    // A name comes from the element that labels it; a numbered id gives way to a name, and is used where there is none.
    assert.deepEqual([by('#loud').role, by('#loud').name], ['switch', 'Loud']);
    assert.equal(found.find(t => t.name === 'Rice').selector, '::-p-aria([name="Rice"][role="checkbox"])');
    assert.deepEqual([by('#row-2').kind, by('#row-2').name], ['frame', 'Two']);
    // What is fixed over the page, as a toast is, can be framed.
    assert.deepEqual([by('#note').kind, by('#note').name], ['frame', 'Kept']);
    assert.match(listed(found, { title: 'A page', width: 640, height: 400 }), /#q +textbox "Question"/);
    for (const t of found) {
      const handles = await page.$$(t.selector);
      assert.equal(handles.length, 1, t.selector);
      const b = await handles[0].boundingBox();
      assert.deepEqual([Math.round(b.x), Math.round(b.y), Math.round(b.width), Math.round(b.height)], [t.x, t.y, t.w, t.h], t.selector);
    }
    assert.equal(await page.evaluate(() => document.querySelectorAll('[data-rostrum-target]').length), 0);
  } finally { await browser.close(); }
});

test('a field in a row is found by the row and its name, and what a dialog is open over is not listed', async () => {
  const { browser, page } = await open({ width: 640, height: 400, dpr: 1 });
  try {
    await page.setContent(`<button id="add">Add</button><div class="rows">
      <div class="row"><input name="rate" aria-label="Rate"><button aria-label="Remove">x</button></div>
      <div class="row"><input name="rate" aria-label="Rate"><button aria-label="Remove">x</button></div></div>
      <dialog><input name="title" aria-label="Title"><button>Save</button></dialog>`);
    const found = await targets(page), second = found.filter(t => t.name === 'Rate')[1];
    assert.equal(second.selector, 'div.row:nth-child(2) input[name="rate"]');
    assert.equal(found.filter(t => t.name === 'Remove')[0].selector, 'div.row:nth-child(1) button[aria-label="Remove"]');
    for (const t of found) assert.equal((await page.$$(t.selector)).length, 1, t.selector);

    await page.evaluate(() => document.querySelector('dialog').showModal());
    assert.deepEqual((await targets(page)).map(t => [t.kind, t.selector]), [['frame', 'dialog'], ['act', 'input[name="title"]'], ['act', '::-p-aria([name="Save"][role="button"])']]);
  } finally { await browser.close(); }
});
