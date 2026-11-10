export async function validateSource(moddle, xml) {
  const { rootElement, warnings } = await moddle.fromXML(xml);
  if (!rootElement.diagrams?.some(diagram => diagram.plane)) {
    throw new Error('Das BPMN-Dokument enthält kein darstellbares Diagramm (BPMNDiagram/BPMNPlane).');
  }
  // Unresolved references and unknown elements can silently remove content on import.
  if (warnings.length) throw new Error(warnings.map(warning => warning.message).join('\n'));
  return rootElement;
}

export function sourcePosition(text, offset) {
  const lines = text.slice(0, offset).split('\n');
  return { line: lines.length, column: lines.at(-1).length + 1 };
}
