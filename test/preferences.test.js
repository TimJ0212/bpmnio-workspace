import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readLayout, storeLayout } from '../src/preferences.js';

test('layout survives reload and preserves independent panel choices', () => {
  const values = new Map();
  const storage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  assert.deepEqual(readLayout(storage), { sidebar: true, header: true });
  storeLayout(storage, { sidebar: false, header: true });
  assert.deepEqual(readLayout(storage), { sidebar: false, header: true });
  storeLayout(storage, { sidebar: true, header: false });
  assert.deepEqual(readLayout(storage), { sidebar: true, header: false });
});

test('blocked storage and invalid saved settings do not prevent startup', () => {
  assert.deepEqual(readLayout(undefined), { sidebar: true, header: true });
  assert.deepEqual(readLayout({ getItem() { return '{broken'; } }), { sidebar: true, header: true });
  assert.deepEqual(readLayout({ getItem() { return 'null'; } }), { sidebar: true, header: true });
  assert.doesNotThrow(() => storeLayout({ setItem() { throw new Error('storage blocked'); } }, { sidebar: false, header: false }));
});
