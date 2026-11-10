export const isBpmn = (name) => /\.(bpmn|bpmn20\.xml)$/i.test(name);

export function validateName(name, file = false) {
  const value = name.trim();
  if (!value || value === '.' || value === '..' || /[<>:"/\\|?*\u0000-\u001f]/.test(value) || /[. ]$/.test(value) || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(value)) {
    throw new Error('Bitte einen gültigen Namen ohne Pfad oder Sonderzeichen eingeben.');
  }
  return file && !isBpmn(value) ? `${value}.bpmn` : value;
}

export async function scanDirectory(handle, prefix = '') {
  const entries = [];
  for await (const [name, child] of handle.entries()) {
    if (child.kind === 'directory') {
      if (name.startsWith('.') || name === 'node_modules') continue;
      entries.push({ name, handle: child, path: prefix + name, children: await scanDirectory(child, `${prefix}${name}/`) });
    } else if (isBpmn(name)) entries.push({ name, handle: child, path: prefix + name });
  }
  return entries.sort((a, b) => Number(b.handle.kind === 'directory') - Number(a.handle.kind === 'directory') || a.name.localeCompare(b.name, 'de', { numeric: true }));
}

export async function writeFile(handle, content) {
  const writable = await handle.createWritable();
  try { await writable.write(content); await writable.close(); }
  catch (error) { await writable.abort().catch(() => {}); throw error; }
}

// Picked local files do not consistently support native move(). Verify the
// completed copy before removing the old name, and keep both on any failure.
export async function renameFile(parent, entry, input) {
  const name = validateName(input, true);
  if (name === entry.name) return { ...entry, name };
  for await (const [existing] of parent.entries()) {
    if (existing.toLocaleLowerCase() === name.toLocaleLowerCase()) {
      throw new Error('Dieser Name ist bereits vorhanden. Für eine Änderung nur der Groß-/Kleinschreibung bitte einen Zwischennamen verwenden.');
    }
  }
  const original = new Uint8Array(await (await entry.handle.getFile()).arrayBuffer());
  const handle = await parent.getFileHandle(name, { create: true });
  try {
    await writeFile(handle, original);
    const copy = new Uint8Array(await (await handle.getFile()).arrayBuffer());
    const latest = new Uint8Array(await (await entry.handle.getFile()).arrayBuffer());
    const matches = bytes => bytes.length === original.length && bytes.every((byte, i) => byte === original[i]);
    if (!matches(copy)) throw new Error('Die Kopie konnte nicht verifiziert werden.');
    if (!matches(latest)) throw new Error('Die Originaldatei wurde während des Umbenennens extern geändert.');
    await parent.removeEntry(entry.name);
  } catch (error) {
    throw new Error(`Umbenennen nicht abgeschlossen: ${error.message} Die Originaldatei bleibt erhalten; bitte auch „${name}“ im Ordner prüfen.`);
  }
  const parentPath = entry.path.includes('/') ? entry.path.slice(0, entry.path.lastIndexOf('/')) : '';
  return { name, handle, path: parentPath ? `${parentPath}/${name}` : name };
}
