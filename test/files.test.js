import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isBpmn, validateName, scanDirectory, writeFile } from '../src/files.js';
import { blankDiagram } from '../src/diagram.js';
import { BpmnModdle } from 'bpmn-moddle';

test('BPMN formats and safe file names', () => {
  assert.ok(isBpmn('Prozess.BPMN'));
  assert.ok(isBpmn('Prozess.bpmn20.xml'));
  assert.equal(isBpmn('readme.xml'), false);
  assert.equal(validateName(' Mein Prozess ', true), 'Mein Prozess.bpmn');
  assert.equal(validateName('test.bpmn20.xml', true), 'test.bpmn20.xml');
  for (const name of ['..', '../test', 'x/y', 'x\\y', 'CON', 'nul.bpmn', 'a.', '']) assert.throws(() => validateName(name));
});
const file = { kind: 'file' };
function directory(entries) { return { kind: 'directory', async *entries() { yield* entries; } }; }
test('scan includes nested BPMN files, orders folders first, ignores unrelated files', async () => {
  const root = directory([
    ['Z.bpmn', file], ['notes.txt', file], ['.git', directory([['hidden.bpmn', file]])],
    ['node_modules', directory([])], ['Unterordner', directory([['A.bpmn20.xml', file]])],
  ]);
  const result = await scanDirectory(root);
  assert.deepEqual(result.map(e => e.path), ['Unterordner', 'Z.bpmn']);
  assert.equal(result[0].children[0].path, 'Unterordner/A.bpmn20.xml');
});
test('write closes successful stream and aborts failed writes', async () => {
  const events = [];
  const handle = { async createWritable() { return { async write(value) { events.push(value); }, async close() { events.push('close'); } }; } };
  await writeFile(handle, 'xml');
  assert.deepEqual(events, ['xml', 'close']);
  let aborted = false;
  await assert.rejects(writeFile({ async createWritable() { return { async write() { throw new Error('disk full'); }, async abort() { aborted = true; } }; } }, 'xml'), /disk full/);
  assert.ok(aborted);
});
test('new diagrams use unique process ids and standard BPMN namespaces', () => {
  const first = blankDiagram();
  assert.notEqual(first, blankDiagram());
  assert.match(first, /http:\/\/www.omg.org\/spec\/BPMN\/20100524\/MODEL/);
  const process = first.match(/<bpmn:process id="([^"]+)"/)[1];
  assert.ok(first.includes(`bpmnElement="${process}"`));
});
test('new diagram imports and round-trips with the actual BPMN parser', async () => {
  const moddle = new BpmnModdle();
  const { rootElement, warnings } = await moddle.fromXML(blankDiagram());
  assert.deepEqual(warnings, []);
  assert.equal(rootElement.rootElements[0].flowElements[0].$type, 'bpmn:StartEvent');
  const { xml } = await moddle.toXML(rootElement, { format: true });
  assert.deepEqual((await moddle.fromXML(xml)).warnings, []);
});
