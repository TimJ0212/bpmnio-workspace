import { isBpmn, validateName, writeFile } from './files.js';

export async function importBpmnFiles(directory, files, validate) {
  const occupied = new Set();
  for await (const [name] of directory.entries()) occupied.add(name.toLocaleLowerCase());
  const imported = [], rejected = [];
  for (const file of files) {
    try {
      if (!isBpmn(file.name)) throw new Error('Nur .bpmn und .bpmn20.xml werden unterstützt.');
      const original = validateName(file.name);
      const xml = await file.text();
      await validate(xml);
      const extension = original.match(/\.(bpmn|bpmn20\.xml)$/i)[0];
      const stem = original.slice(0, -extension.length);
      let name = original, number = 2;
      while (occupied.has(name.toLocaleLowerCase())) name = `${stem} (${number++})${extension}`;
      const handle = await directory.getFileHandle(name, { create: true });
      // Reserve immediately, even when a write fails, so later files cannot overwrite it.
      occupied.add(name.toLocaleLowerCase());
      await writeFile(handle, xml);
      imported.push({ name, handle });
    } catch (error) { rejected.push({ name: file.name, reason: error.message }); }
  }
  return { imported, rejected };
}
