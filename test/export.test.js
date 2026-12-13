import assert from 'node:assert/strict';
import { test } from 'node:test';
import { strFromU8, unzipSync } from 'fflate';
import { exportDirectory, exportName, rasterSize, renderExport } from '../src/export.js';

const directory = children => ({ kind: 'directory', entries: () => Object.entries(children) });
const file = content => ({ kind: 'file', getFile: async () => ({ text: async () => content }) });

test('export names replace both supported BPMN extensions', () => {
  assert.equal(exportName('Bestellung.BPMN', 'png'), 'Bestellung.png');
  assert.equal(exportName('Prüfung.bpmn20.XML', 'pdf'), 'Prüfung.pdf');
});

test('raster dimensions preserve proportions and bound canvas size', () => {
  assert.deepEqual(rasterSize(500, 300), [1000, 600]);
  assert.deepEqual(rasterSize(20_000, 10_000), [5656, 2828]);
  assert.deepEqual(rasterSize(40_000, 1), [8192, 1]);
  assert.throws(() => rasterSize(0, 20), /gültige Größe/);
});

test('SVG output keeps the original markup', async () => {
  const blob = await renderExport('<svg/>', 'svg');
  assert.equal(blob.type, 'image/svg+xml');
  assert.equal(await blob.text(), '<svg/>');
});

test('folder archive preserves relative paths and keeps going after failed files', async () => {
  const root = directory({
    'Prozess.bpmn': file('one'),
    'prozess.bpmn20.xml': file('two'),
    'Review.png': directory({ 'Prüfung.bpmn': file('nested') }),
    'Review.bpmn': file('top'),
    'Broken.bpmn': file('broken'),
    'Missing.bpmn': { kind: 'file', getFile: async () => { throw new Error('unreadable'); } },
    'readme.txt': file('ignore'),
    '.hidden': directory({ 'secret.bpmn': file('ignore') }),
    node_modules: directory({ 'dependency.bpmn': file('ignore') })
  });
  const seen = [];
  const result = await exportDirectory(root, 'png', async (xml, format) => {
    assert.equal(format, 'png');
    if (xml === 'broken') throw new Error('invalid BPMN');
    return new Blob([xml]);
  }, (index, total, path) => seen.push({ index, total, path }));

  assert.equal(result.count, 4);
  assert.deepEqual(result.rejected, [{ path: 'Broken.bpmn', reason: 'invalid BPMN' }, { path: 'Missing.bpmn', reason: 'unreadable' }]);
  assert.equal(result.archive.type, 'application/zip');
  assert.equal(seen.length, 6);
  assert.deepEqual(seen.map(({ index, total }) => [index, total]), [[1, 6], [2, 6], [3, 6], [4, 6], [5, 6], [6, 6]]);
  const entries = unzipSync(new Uint8Array(await result.archive.arrayBuffer()));
  assert.deepEqual(Object.fromEntries(Object.entries(entries).map(([name, bytes]) => [name.toLowerCase(), strFromU8(bytes)])), {
    'prozess.png': 'one', 'prozess (2).png': 'two', 'review.png/prüfung.png': 'nested', 'review (2).png': 'top'
  });
});

test('empty folders and all-failed exports produce no archive', async () => {
  const render = async () => { throw new Error('invalid BPMN'); };
  assert.deepEqual(await exportDirectory(directory({}), 'pdf', render), { count: 0, rejected: [], archive: null });
  assert.deepEqual(await exportDirectory(directory({ 'Broken.bpmn': file('bad') }), 'pdf', render), {
    count: 0, rejected: [{ path: 'Broken.bpmn', reason: 'invalid BPMN' }], archive: null
  });
});
