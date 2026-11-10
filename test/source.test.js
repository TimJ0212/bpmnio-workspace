import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BpmnModdle } from 'bpmn-moddle';
import { blankDiagram } from '../src/diagram.js';
import { validateSource, sourcePosition } from '../src/source.js';

test('XML source accepts an editable BPMN diagram', async () => {
  const definitions = await validateSource(new BpmnModdle(), blankDiagram());
  assert.equal(definitions.$type, 'bpmn:Definitions');
  assert.equal(definitions.diagrams.length, 1);
});

test('invalid XML and missing diagrams are rejected before touching the modeler', async () => {
  await assert.rejects(validateSource(new BpmnModdle(), '<bpmn:definitions>broken'));
  await assert.rejects(validateSource(new BpmnModdle(), blankDiagram().replace(/<bpmndi:BPMNDiagram[\s\S]*<\/bpmndi:BPMNDiagram>/, '')), /kein darstellbares Diagramm/);
});

test('unresolved BPMN references are rejected instead of silently losing content', async () => {
  const xml = blankDiagram().replace(/bpmnElement="Process_[^"]+"/, 'bpmnElement="Missing_Process"');
  await assert.rejects(validateSource(new BpmnModdle(), xml), /unresolved reference/);
});

test('source cursor handles empty lines and multiline selection positions', () => {
  assert.deepEqual(sourcePosition('', 0), { line: 1, column: 1 });
  assert.deepEqual(sourcePosition('abc\n\n<xml>', 5), { line: 3, column: 1 });
  assert.deepEqual(sourcePosition('abc\n\n<xml>', 10), { line: 3, column: 6 });
});
