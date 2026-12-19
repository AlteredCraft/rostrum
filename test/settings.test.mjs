import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defaults, about, settings, described } from '../src/settings.mjs';

const leaves = (o, path = []) => Object.entries(o).flatMap(([k, v]) => typeof v === 'object' ? leaves(v, [...path, k]) : [[...path, k].join('.')]);

test('every setting has a description', () => {
  assert.deepEqual(leaves(defaults), Object.keys(about));
});

test('what is given overrides the project file, which overrides the defaults', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rostrum-settings-'));
  try {
    assert.deepEqual(settings({}, { dir }), defaults);
    writeFileSync(join(dir, 'rostrum.json'), JSON.stringify({ pause: 300, camera: { move: 1400, pad: 1.3 } }));
    const s = settings({ camera: { move: 600 } }, { dir });
    assert.deepEqual([s.pause, s.camera.move, s.camera.pad, s.camera.focus], [300, 600, 1.3, defaults.camera.focus]);
    assert.equal(defaults.camera.move, 1000);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('a setting that does not exist, or is not a number, is refused by name', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rostrum-settings-'));
  try {
    assert.throws(() => settings({ camera: { speed: 2 } }, { dir }), /camera\.speed/);
    assert.throws(() => settings({ typing: { ms: 'fast' } }, { dir }), /typing\.ms/);
    writeFileSync(join(dir, 'rostrum.json'), '{ "pace": 1 }');
    assert.throws(() => settings({}, { dir }), /rostrum\.json.*pace/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the settings are listed with their values, what each does, and where a value came from', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rostrum-settings-'));
  try {
    writeFileSync(join(dir, 'rostrum.json'), JSON.stringify({ camera: { move: 1400 } }));
    const text = described({ dir });
    assert.match(text, /camera\.move\s+1400\s+\(rostrum\.json; 1000 unless set\)/);
    assert.match(text, /typing\.ms\s+105\s/);
    for (const name of Object.keys(about)) assert.ok(text.includes(name), name);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
