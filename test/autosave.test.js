import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAutosave } from '../src/autosave.js';

function setup(t, overrides = {}) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const state = { dirty: true, busy: false, writes: 0, errors: [] };
  const autosave = createAutosave({
    isDirty: () => state.dirty,
    isBusy: () => state.busy,
    save: async () => { state.writes++; state.dirty = false; },
    onError: error => state.errors.push(error),
    ...overrides
  });
  return { state, autosave };
}

test('edits are debounced into one save of the latest content', async t => {
  const { state, autosave } = setup(t);
  autosave.schedule();
  t.mock.timers.tick(500);
  autosave.schedule();
  t.mock.timers.tick(500);
  assert.equal(state.writes, 0);
  t.mock.timers.tick(250);
  assert.equal(state.writes, 1);
  assert.equal(state.dirty, false);
});

test('closing or hiding flushes immediately and cancels the delayed write', async t => {
  const { state, autosave } = setup(t);
  autosave.schedule();
  await autosave.flush();
  assert.equal(state.writes, 1);
  t.mock.timers.tick(2000);
  assert.equal(state.writes, 1);
});

test('autosave waits for active editor actions instead of overlapping writes', async t => {
  const { state, autosave } = setup(t);
  state.busy = true;
  await autosave.flush();
  t.mock.timers.tick(750);
  assert.equal(state.writes, 0);
  state.busy = false;
  t.mock.timers.tick(750);
  assert.equal(state.writes, 1);
});

test('validation or disk failures preserve changes without endless retries', async t => {
  const error = new Error('Cannot save');
  let attempts = 0;
  const { state, autosave } = setup(t, {
    save: async () => { attempts++; throw error; }
  });
  await autosave.flush();
  assert.equal(state.dirty, true);
  assert.deepEqual(state.errors, [error]);
  t.mock.timers.tick(10000);
  assert.equal(attempts, 1);
  autosave.schedule();
  t.mock.timers.tick(750);
  assert.equal(attempts, 2);
});

test('a clean document is never written and pending saves can be canceled', async t => {
  const { state, autosave } = setup(t);
  autosave.schedule();
  autosave.cancel();
  t.mock.timers.tick(1000);
  assert.equal(state.writes, 0);
  state.dirty = false;
  await autosave.flush();
  assert.equal(state.writes, 0);
});
