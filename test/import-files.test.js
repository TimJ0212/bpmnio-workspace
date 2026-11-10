import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BpmnModdle } from 'bpmn-moddle';
import { blankDiagram } from '../src/diagram.js';
import { validateSource } from '../src/source.js';
import { importBpmnFiles } from '../src/import-files.js';

function memoryDirectory(initial = {}) {
  const content = new Map(Object.entries(initial));
  return {
    content,
    async *entries() { for (const name of content.keys()) yield [name, {}]; },
    async getFileHandle(name) {
      if (!content.has(name)) content.set(name, '');
      return {
        name, kind: 'file',
        async createWritable() {
          let buffer;
          return { async write(value) { buffer = value; }, async close() { content.set(name, buffer); }, async abort() {} };
        },
      };
    },
  };
}
const droppedFile = (name, xml) => ({ name, async text() { return xml; } });
const validate = xml => validateSource(new BpmnModdle(), xml);

test('imports multiple files without overwriting existing names, including case-insensitive conflicts', async () => {
  const target = memoryDirectory({ 'Prozess.bpmn': 'keep me', 'Prozess (2).bpmn': 'keep me too' });
  const first = blankDiagram(), second = blankDiagram();
  const { imported, rejected } = await importBpmnFiles(target, [droppedFile('prozess.bpmn', first), droppedFile('prozess.bpmn', second)], validate);
  assert.deepEqual(rejected, []);
  assert.deepEqual(imported.map(file => file.name), ['prozess (3).bpmn', 'prozess (4).bpmn']);
  assert.equal(target.content.get('Prozess.bpmn'), 'keep me');
  assert.equal(target.content.get('Prozess (2).bpmn'), 'keep me too');
  assert.equal(target.content.get('prozess (3).bpmn'), first);
  assert.equal(target.content.get('prozess (4).bpmn'), second);
});

test('invalid and unrelated files create no file and do not stop other imports', async () => {
  const target = memoryDirectory();
  const { imported, rejected } = await importBpmnFiles(target, [
    droppedFile('kaputt.bpmn', '<broken>'),
    droppedFile('notes.txt', 'hello'),
    droppedFile('gültig.bpmn20.xml', blankDiagram()),
    droppedFile('../escape.bpmn', blankDiagram()),
  ], validate);
  assert.deepEqual(imported.map(file => file.name), ['gültig.bpmn20.xml']);
  assert.equal(rejected.length, 3);
  assert.deepEqual([...target.content.keys()], ['gültig.bpmn20.xml']);
});

test('conflict names preserve the full bpmn20.xml extension', async () => {
  const target = memoryDirectory({ 'diagram.bpmn20.xml': 'original' });
  const { imported } = await importBpmnFiles(target, [droppedFile('diagram.bpmn20.xml', blankDiagram())], validate);
  assert.equal(imported[0].name, 'diagram (2).bpmn20.xml');
  assert.equal(target.content.get('diagram.bpmn20.xml'), 'original');
});
