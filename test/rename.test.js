import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renameFile } from '../src/files.js';

function workspace({ writeError, removeError, corruptCopy, changeSource } = {}) {
  const original = new Uint8Array([0xef, 0xbb, 0xbf, 60, 62, 13, 10]);
  const files = new Map([['Old.bpmn', original]]);
  const removals = [];
  function handle(name) {
    return {
      name, kind: 'file',
      async getFile() { return new File([files.get(name)], name); },
      async createWritable() {
        let content;
        return {
          async write(value) { if (writeError) throw writeError; content = new Uint8Array(value); },
          async close() {
            files.set(name, corruptCopy ? new Uint8Array([1]) : content);
            if (changeSource) files.set('Old.bpmn', new Uint8Array([2]));
          },
          async abort() {}
        };
      }
    };
  }
  const parent = {
    async *entries() { for (const [name] of files) yield [name, handle(name)]; },
    async getFileHandle(name) { if (!files.has(name)) files.set(name, new Uint8Array()); return handle(name); },
    async removeEntry(name) { if (removeError) throw removeError; removals.push(name); files.delete(name); }
  };
  return { files, original, removals, parent, entry: { name: 'Old.bpmn', path: 'nested/Old.bpmn', handle: handle('Old.bpmn') } };
}

test('rename preserves exact bytes and returns the new path and writable handle', async () => {
  const state = workspace();
  const result = await renameFile(state.parent, state.entry, 'New');
  assert.equal(result.name, 'New.bpmn');
  assert.equal(result.path, 'nested/New.bpmn');
  assert.equal(result.handle.name, 'New.bpmn');
  assert.deepEqual(state.files.get('New.bpmn'), state.original);
  assert.equal(state.files.has('Old.bpmn'), false);
  assert.deepEqual(state.removals, ['Old.bpmn']);
});

test('rename rejects unsafe names and collisions, including folders and case-only changes', async () => {
  for (const name of ['../oops', 'CON', 'old.bpmn', 'Existing.bpmn']) {
    const state = workspace();
    state.files.set('Existing.bpmn', new Uint8Array([3]));
    await assert.rejects(renameFile(state.parent, state.entry, name));
    assert.deepEqual(state.files.get('Old.bpmn'), state.original);
    assert.deepEqual(state.files.get('Existing.bpmn'), new Uint8Array([3]));
    assert.deepEqual(state.removals, []);
  }
  const state = workspace();
  state.parent.entries = async function* () { yield ['Folder.bpmn', { kind: 'directory' }]; };
  await assert.rejects(renameFile(state.parent, state.entry, 'folder.bpmn'), /vorhanden/);
});

test('unchanged names are a no-op', async () => {
  const state = workspace();
  assert.equal((await renameFile(state.parent, state.entry, 'Old.bpmn')).handle, state.entry.handle);
  assert.equal(state.files.size, 1);
  assert.deepEqual(state.removals, []);
});

for (const [reason, options] of [
  ['write failure', { writeError: new Error('disk full') }],
  ['corrupt copy', { corruptCopy: true }],
  ['external edit', { changeSource: true }],
  ['remove failure', { removeError: new Error('permission denied') }]
]) {
  test(`rename retains the original and reports the copy on ${reason}`, async () => {
    const state = workspace(options);
    await assert.rejects(renameFile(state.parent, state.entry, 'New.bpmn20.xml'), /Originaldatei bleibt erhalten.*New.bpmn20.xml/);
    assert.equal(state.files.has('Old.bpmn'), true);
    assert.deepEqual(state.files.get('Old.bpmn'), options.changeSource ? new Uint8Array([2]) : state.original);
    assert.deepEqual(state.removals, []);
  });
}
