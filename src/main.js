import Modeler from 'bpmn-js/lib/Modeler';
import Viewer from 'bpmn-js/lib/Viewer';
import 'bpmn-js/dist/assets/diagram-js.css';
import 'bpmn-js/dist/assets/bpmn-js.css';
import 'bpmn-js/dist/assets/bpmn-font/css/bpmn.css';
import './style.css';
import './workspace.css';
import { scanDirectory, validateName, writeFile, renameFile } from './files.js';
import { blankDiagram } from './diagram.js';
import { readLayout, storeLayout, lastFolder } from './preferences.js';
import { validateSource, sourcePosition } from './source.js';
import { importBpmnFiles } from './import-files.js';
import { createAutosave } from './autosave.js';
import { download, exportDirectory, exportName, renderExport, withExportViewer } from './export.js';

const $ = (id) => document.getElementById(id);
const modeler = new Modeler({ container: '#canvas' });
const exportFormats = ['svg', 'png', 'pdf'];
let root, current, selectedFolder, entries = [], dirty = false, importing = false, busy = false, revision = 0;
const expanded = new Set();
let recentFolder;
let editorMode = 'diagram', sourceBaseline = '', sourceNeedsImport = false;
let layoutStorage;
try { layoutStorage = window.localStorage; } catch { /* optional */ }
let layout = readLayout(layoutStorage);
let beforeFocus = null;
const status = (message) => { $('status').textContent = message; $('status').title = message; };
const fail = (error) => { if (error.name !== 'AbortError') status(`Fehler: ${error.message}`); };
const autosave = createAutosave({
  isDirty: () => dirty,
  isBusy: () => busy,
  save: () => guarded(() => save({ automatic: true })),
  onError: fail
});
function applyLayout() {
  $('sidebar').hidden = !layout.sidebar;
  $('document-header').hidden = !layout.header;
  $('toggle-sidebar').setAttribute('aria-expanded', String(layout.sidebar));
  $('toggle-header').setAttribute('aria-expanded', String(layout.header));
  $('focus-mode').setAttribute('aria-pressed', String(!!beforeFocus));
  $('focus-mode').textContent = beforeFocus ? 'Fokus beenden' : 'Fokus';
  if (!beforeFocus) storeLayout(layoutStorage, layout);
}
function togglePanel(panel) {
  beforeFocus = null;
  layout[panel] = !layout[panel];
  applyLayout();
}
function toggleFocus() {
  if (beforeFocus) { layout = beforeFocus; beforeFocus = null; }
  else { beforeFocus = { ...layout }; layout = { sidebar: false, header: false }; }
  applyLayout();
}
function showRecentFolder(handle) {
  recentFolder = handle;
  $('recent-folder').hidden = !handle;
  $('recent-folder').textContent = handle ? `Zuletzt: ${handle.name}` : '';
  $('recent-folder').title = 'Zuletzt verwendeten Ordner wieder öffnen';
}
function update() {
  $('compact-title').textContent = current ? `${dirty ? '• ' : ''}${current.name}` : 'Keine Datei geöffnet';
  $('compact-title').title = current?.path || 'Keine Datei geöffnet';
  $('compact-title').classList.toggle('unsaved', dirty);
  $('save-state').textContent = dirty ? 'Ungespeichert' : current ? 'Gespeichert' : 'Bereit';
  $('save-state').classList.toggle('dirty', dirty);
  document.title = `${dirty ? '• ' : ''}${current ? current.name + ' — ' : ''}BPMN Lokal`;
  for (const id of ['save', 'diagram-mode', 'code-mode']) $(id).disabled = !current || busy;
  for (const id of ['fit', 'zoom-out', 'zoom-in']) $(id).disabled = !current || busy || editorMode === 'code';
  for (const format of exportFormats) $(`export-${format}`).disabled = !current || busy;
  $('undo').disabled = !current || busy || editorMode === 'code' || !modeler.get('commandStack').canUndo();
  $('redo').disabled = !current || busy || editorMode === 'code' || !modeler.get('commandStack').canRedo();
  $('xml-source').readOnly = busy;
  for (const id of ['new-file', 'new-folder', 'refresh']) $(id).disabled = !root || busy;
  $('open-folder').disabled = busy;
  $('welcome-open').disabled = busy;
  $('recent-folder').disabled = busy;
  $('reveal-file').disabled = !current || busy;
  for (const id of ['expand-all', 'collapse-all']) $(id).disabled = !root || busy;
}
modeler.on('commandStack.changed', () => {
  if (!importing && current) { dirty = true; revision++; update(); autosave.schedule(); }
});
function flushAutosave() {
  modeler.get('directEditing').complete();
  return autosave.flush();
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') flushAutosave();
});
window.addEventListener('beforeunload', (event) => {
  // Browsers cannot wait for an async file write at unload. Start saving, but
  // retain the native warning until the write has actually completed.
  flushAutosave();
  if (dirty) { event.preventDefault(); event.returnValue = ''; }
});

async function guarded(action) {
  if (busy) return;
  busy = true; update();
  try { return await action(); } catch (error) { fail(error); }
  finally { busy = false; update(); }
}
async function save({ automatic = false } = {}) {
  if (!current) return true;
  autosave.cancel();
  modeler.get('directEditing').complete();
  if (editorMode === 'code') await applySource();
  const target = current;
  const savedRevision = revision;
  const xml = editorMode === 'code' ? $('xml-source').value : (await modeler.saveXML({ format: true })).xml;
  const disk = await (await target.handle.getFile()).text();
  if (disk !== target.original) {
    if (automatic) throw new Error('Datei extern geändert. Bitte mit Strg+S speichern und den Konflikt prüfen.');
    if (!confirm('Die Datei wurde außerhalb des Editors geändert. Mit deiner Version überschreiben?')) return false;
  }
  await writeFile(target.handle, xml);
  target.original = xml;
  if (revision === savedRevision) dirty = false;
  status(`${target.name} gespeichert · ${new Date().toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}`);
  update();
  return !dirty;
}
async function saveBeforeLeaving() {
  modeler.get('directEditing').complete();
  return !dirty || await save();
}
function mayDiscard() {
  modeler.get('directEditing').complete();
  return !dirty || confirm('Ungespeicherte Änderungen verwerfen? Zum Speichern zuerst Abbrechen und Strg+S drücken.');
}

function updateSourcePosition() {
  const source = $('xml-source');
  const { line, column } = sourcePosition(source.value, source.selectionStart);
  $('code-position').textContent = `Zeile ${line}, Spalte ${column}`;
  $('line-numbers').textContent = Array.from({ length: source.value.split('\n').length }, (_, i) => i + 1).join('\n');
  $('line-numbers').scrollTop = source.scrollTop;
}
function fillSource(xml) {
  $('xml-source').value = xml; sourceBaseline = xml; sourceNeedsImport = false;
  $('code-error').hidden = true; updateSourcePosition();
}
function showEditor(mode) {
  editorMode = mode;
  // Keep canvas measurable so BPMN imports also work while editing XML.
  $('canvas').style.visibility = mode === 'code' ? 'hidden' : 'visible';
  $('canvas').inert = mode === 'code';
  $('code-panel').hidden = mode !== 'code';
  $('diagram-mode').setAttribute('aria-pressed', String(mode === 'diagram'));
  $('code-mode').setAttribute('aria-pressed', String(mode === 'code'));
  update();
}
async function applySource() {
  const xml = $('xml-source').value;
  if (xml === sourceBaseline && !sourceNeedsImport) return;
  const previous = (await modeler.saveXML({ format: true })).xml;
  importing = true;
  try {
    await validateSource(modeler.get('moddle'), xml);
    try { await modeler.importXML(xml); }
    catch (error) { await modeler.importXML(previous); throw error; }
    sourceBaseline = xml; sourceNeedsImport = false; $('code-error').hidden = true;
  } catch (error) {
    $('code-error').textContent = `XML konnte nicht übernommen werden: ${error.message}`;
    $('code-error').hidden = false;
    throw new Error('XML fehlerhaft. Bitte den Hinweis im Code-Editor prüfen. Deine Eingabe bleibt erhalten.');
  } finally { importing = false; }
}
async function switchEditor(mode) {
  if (!current || mode === editorMode) return;
  if (mode === 'code') {
    modeler.get('directEditing').complete();
    fillSource((await modeler.saveXML({ format: true })).xml);
  } else await applySource();
  showEditor(mode);
  if (mode === 'code') $('xml-source').focus();
  else { modeler.get('canvas').resized(); modeler.get('canvas').zoom('fit-viewport'); }
}

async function openFile(entry, reload = false, requestedMode = editorMode) {
  if (current?.path === entry.path && !reload) return;
  if (reload ? !mayDiscard() : !await saveBeforeLeaving()) return;
  const xml = await (await entry.handle.getFile()).text();
  const previous = current ? (await modeler.saveXML({ format: true })).xml : null;
  importing = true;
  try {
    let warnings = [], sourceError;
    try { ({ warnings } = await modeler.importXML(xml)); }
    catch (error) {
      if (requestedMode !== 'code') throw error;
      sourceError = error;
      await modeler.importXML(blankDiagram());
    }
    current = { ...entry, original: xml }; dirty = false; revision++;
    fillSource(xml);
    showEditor(requestedMode);
    if (sourceError) {
      sourceNeedsImport = true;
      $('code-error').textContent = `Diagramm konnte nicht geladen werden. Du kannst das XML hier reparieren: ${sourceError.message}`;
      $('code-error').hidden = false;
    }
    selectedFolder = entry.path.includes('/') ? entry.path.slice(0, entry.path.lastIndexOf('/')) : '';
    $('welcome').hidden = true;
    $('file-name').textContent = entry.name;
    $('file-path').textContent = `${root.name} / ${entry.path}`;
    modeler.get('canvas').zoom('fit-viewport');
    status(sourceError ? 'Datei als XML geöffnet. Bitte die Fehler vor dem Speichern korrigieren.' : warnings.length ? `Geöffnet mit ${warnings.length} BPMN-Hinweis(en). Details in der Browser-Konsole.` : 'Doppelklick zum Beschriften · Ziehen zum Modellieren · Strg+S zum Speichern');
    if (warnings.length) console.warn('BPMN import warnings:', warnings);
    renderTree();
  } catch (error) {
    if (previous) await modeler.importXML(previous);
    throw error;
  } finally { importing = false; update(); }
}

function renderTree() {
  const query = $('filter').value.toLocaleLowerCase();
  $('tree').replaceChildren();
  const rootButton = document.createElement('button');
  rootButton.className = `tree-entry folder ${selectedFolder === '' ? 'selected-folder' : ''}`;
  rootButton.textContent = `▾ ${root.name}`;
  rootButton.title = 'Neue Dateien im Hauptordner erstellen';
  rootButton.dataset.dropFolder = '';
  rootButton.onclick = () => { selectedFolder = ''; renderTree(); };
  attachMenu(rootButton, { name: root.name, path: '', handle: root });
  $('tree').append(rootButton);
  const matches = (entry) => entry.path.toLocaleLowerCase().includes(query) || entry.children?.some(matches);
  function append(list, depth) {
    for (const entry of list.filter(matches)) {
      const folder = entry.handle.kind === 'directory';
      const button = document.createElement('button');
      button.className = `tree-entry ${folder ? 'folder' : 'file'} ${current?.path === entry.path && !folder ? 'active' : ''} ${folder && selectedFolder === entry.path ? 'selected-folder' : ''}`;
      button.style.paddingLeft = `${14 + depth * 15}px`;
      button.textContent = `${folder ? (expanded.has(entry.path) || query ? '▾' : '▸') : '◇'} ${entry.name}`;
      button.title = entry.path;
      button.dataset.path = entry.path;
      if (folder) button.dataset.dropFolder = entry.path;
      attachMenu(button, entry);
      if (!folder && current?.path === entry.path) button.setAttribute('aria-current', 'page');
      if (folder) button.setAttribute('aria-expanded', String(expanded.has(entry.path) || !!query));
      button.onclick = () => {
        if (busy) return;
        if (folder) { selectedFolder = entry.path; expanded.has(entry.path) ? expanded.delete(entry.path) : expanded.add(entry.path); renderTree(); }
        else guarded(() => openFile(entry));
      };
      $('tree').append(button);
      if (folder && (expanded.has(entry.path) || query)) append(entry.children, depth + 1);
    }
  }
  append(entries, 1);
  if (!entries.length) {
    const hint = document.createElement('p'); hint.className = 'tree-hint';
    hint.textContent = 'Noch keine BPMN-Dateien. Erstelle deinen ersten Prozess mit + BPMN-Datei.';
    $('tree').append(hint);
  } else if (query && !entries.some(matches)) {
    const hint = document.createElement('p'); hint.className = 'tree-hint';
    hint.textContent = 'Keine passenden BPMN-Dateien oder Ordner gefunden.';
    $('tree').append(hint);
  }
}
function expandParents(path) {
  const parts = path.split('/');
  parts.slice(0, -1).forEach((_, index) => expanded.add(parts.slice(0, index + 1).join('/')));
}
function focusEntry(path) {
  const button = [...$('tree').querySelectorAll('[data-path]')].find(element => element.dataset.path === path);
  button?.scrollIntoView({ block: 'nearest' });
  button?.focus();
}
function revealCurrent() {
  if (!current || busy) return;
  beforeFocus = null; layout.sidebar = true; applyLayout();
  $('filter').value = '';
  expandParents(current.path); renderTree(); focusEntry(current.path);
}
async function renameEntry(entry) {
  const input = prompt('Neuer Dateiname:', entry.name);
  if (input === null || input === entry.name) return;
  const name = validateName(input, true);
  if (name === entry.name) return;
  if (current?.path === entry.path && !await saveBeforeLeaving()) return;
  const parentPath = entry.path.includes('/') ? entry.path.slice(0, entry.path.lastIndexOf('/')) : '';
  let renamed;
  try { renamed = await renameFile(await directoryAt(parentPath), entry, name); }
  catch (error) { await refresh(); throw error; }
  if (current?.path === entry.path) {
    current = { ...current, ...renamed };
    $('file-name').textContent = current.name;
    $('file-path').textContent = `${root.name} / ${current.path}`;
  }
  $('filter').value = '';
  expandParents(renamed.path);
  await refresh(); focusEntry(renamed.path);
  status(`${entry.name} → ${renamed.name} umbenannt.`);
}
async function refresh() { entries = await scanDirectory(root); renderTree(); }
async function chooseFolder() {
  if (!window.showDirectoryPicker) { status('Bitte diese App in Chrome oder Edge öffnen. Dieser Browser unterstützt keinen direkten Ordnerzugriff.'); return; }
  if (!await saveBeforeLeaving()) return;
  const handle = await window.showDirectoryPicker({ mode: 'readwrite', id: 'bpmn-local' });
  await openWorkspace(handle);
}
async function openWorkspace(handle) {
  // Read first: a canceled or inaccessible selection must not discard the current document.
  const scanned = await scanDirectory(handle);
  root = handle; entries = scanned; current = null; dirty = false; selectedFolder = ''; expanded.clear();
  fillSource(''); showEditor('diagram');
  modeler.clear();
  $('folder-name').textContent = root.name;
  $('file-name').textContent = 'Datei auswählen oder neu anlegen';
  $('file-path').textContent = root.name;
  $('welcome').hidden = false;
  $('export-errors').hidden = true;
  renderTree(); status('Ordner geöffnet. Wähle links eine BPMN-Datei oder lege eine neue an.');
  showRecentFolder(handle);
  try { await lastFolder(handle); }
  catch { status('Ordner geöffnet. Der Browser konnte ihn nicht für den nächsten Start merken.'); }
}
async function destination() {
  return directoryAt(selectedFolder || '');
}
async function directoryAt(path) {
  let handle = root;
  for (const part of path.split('/').filter(Boolean)) handle = await handle.getDirectoryHandle(part);
  return handle;
}
async function create(file) {
  if (file && !await saveBeforeLeaving()) return;
  const parentPath = selectedFolder || '';
  const name = prompt(`${file ? 'Neue BPMN-Datei' : 'Neuer Ordner'} in ${root.name}/${parentPath}`, file ? 'Neuer Prozess.bpmn' : 'Neuer Ordner');
  if (name === null) return;
  const valid = validateName(name, file);
  const parent = await destination();
  // Never truncate an existing entry.
  for await (const [existing] of parent.entries()) {
    if (existing.toLocaleLowerCase() === valid.toLocaleLowerCase()) throw new Error('Dieser Name ist bereits vorhanden.');
  }
  const path = parentPath ? `${parentPath}/${valid}` : valid;
  if (file) {
    const handle = await parent.getFileHandle(valid, { create: true });
    await writeFile(handle, blankDiagram());
    await openFile({ name: valid, path, handle });
  } else { await parent.getDirectoryHandle(valid, { create: true }); expanded.add(path); selectedFolder = path; }
  if (parentPath) expanded.add(parentPath);
  await refresh();
}

let dragDepth = 0;
const fileDrag = event => Array.from(event.dataTransfer?.types || []).includes('Files');
function dropDestination(target) {
  const folder = target instanceof Element ? target.closest('[data-drop-folder]') : null;
  return folder?.dataset.dropFolder ?? selectedFolder ?? '';
}
function clearDrop() {
  dragDepth = 0;
  $('drop-overlay').hidden = true;
  document.querySelectorAll('.drop-target').forEach(element => element.classList.remove('drop-target'));
}
function showDrop(event) {
  $('drop-overlay').hidden = false;
  const path = dropDestination(event.target);
  $('drop-target-name').textContent = busy ? 'Bitte warten, eine Aktion läuft noch.' : root ? `Importieren nach ${root.name}${path ? '/' + path : ''}` : 'Nach dem Ablegen wählst du den Zielordner aus.';
  document.querySelectorAll('.drop-target').forEach(element => element.classList.remove('drop-target'));
  if (!busy && event.target instanceof Element) event.target.closest('[data-drop-folder]')?.classList.add('drop-target');
}
document.addEventListener('dragenter', event => {
  if (!fileDrag(event)) return;
  event.preventDefault(); dragDepth++; showDrop(event);
});
document.addEventListener('dragover', event => {
  if (!fileDrag(event)) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = busy ? 'none' : 'copy';
  showDrop(event);
});
document.addEventListener('dragleave', event => {
  if (dragDepth > 0 && --dragDepth === 0) clearDrop();
});
document.addEventListener('drop', event => {
  if (!fileDrag(event)) return;
  event.preventDefault();
  // The browser only exposes the dropped files during this event, before any await.
  const files = Array.from(event.dataTransfer.files);
  const targetPath = dropDestination(event.target);
  clearDrop(); closeMenu();
  if (busy) { status('Bitte die laufende Aktion abwarten und die Dateien erneut ablegen.'); return; }
  if (!files.length) { status('Bitte einzelne BPMN-Dateien ablegen. Ordner werden nicht importiert.'); return; }
  if ($('shortcuts').open) { status('Bitte zuerst die Hilfe schließen und die Dateien erneut ablegen.'); return; }
  guarded(async () => {
    if (!root) {
      await chooseFolder();
      if (!root) return;
    }
    const directory = await directoryAt(targetPath);
    status(`${files.length} Datei(en) werden geprüft und importiert …`);
    const { imported, rejected } = await importBpmnFiles(directory, files, xml => validateSource(modeler.get('moddle'), xml));
    if (targetPath) {
      const parts = targetPath.split('/');
      parts.forEach((_, index) => expanded.add(parts.slice(0, index + 1).join('/')));
    }
    if (imported.length) {
      selectedFolder = targetPath;
      $('filter').value = '';
      // Leave an unsaved document untouched; imported files are still available in the tree.
      modeler.get('directEditing').complete();
      if (imported.length === 1 && !dirty) {
        const entry = imported[0];
        await openFile({ ...entry, path: targetPath ? `${targetPath}/${entry.name}` : entry.name });
      }
      await refresh();
    }
    const summary = `${imported.length} Datei(en) nach ${root.name}${targetPath ? '/' + targetPath : ''} importiert.`;
    $('import-errors').hidden = !rejected.length;
    $('import-error-list').replaceChildren();
    for (const entry of rejected) {
      const item = document.createElement('li'); item.textContent = `${entry.name}: ${entry.reason}`;
      $('import-error-list').append(item);
    }
    status(rejected.length ? `${summary} ${rejected.length} nicht importiert – siehe Hinweise.` : summary);
  });
});
document.addEventListener('dragend', clearDrop);
window.addEventListener('blur', clearDrop);
$('dismiss-import-errors').onclick = () => { $('import-errors').hidden = true; };
$('dismiss-export-errors').onclick = () => { $('export-errors').hidden = true; };

async function exportCurrent(format) {
  modeler.get('directEditing').complete();
  const name = exportName(current.name, format);
  status(`${name} wird erstellt …`);
  const blob = editorMode === 'code'
    ? await withExportViewer(Viewer, render => render($('xml-source').value, format))
    : await renderExport((await modeler.saveSVG()).svg, format);
  download(blob, name);
  status(`${name} zum Download bereitgestellt.`);
}

async function exportFolder(entry, format) {
  $('export-errors').hidden = true;
  status(`${entry.name} wird für den Export gelesen …`);
  const { count, rejected, archive } = await withExportViewer(Viewer, render => exportDirectory(entry.handle, format, render,
    (index, total, path) => status(`Export ${index}/${total}: ${path}`)));
  if (!count && !rejected.length) { status('Keine BPMN-Dateien in diesem Ordner.'); return; }
  if (archive) download(archive, `${entry.name}-${format}.zip`);
  $('export-error-list').replaceChildren();
  for (const { path, reason } of rejected) {
    const item = document.createElement('li'); item.textContent = `${path}: ${reason}`;
    $('export-error-list').append(item);
  }
  $('export-errors').hidden = !rejected.length;
  const summary = archive ? `${count} Datei(en) als ${format.toUpperCase()} im ZIP.` : 'Keine Datei exportiert.';
  status(rejected.length ? `${summary} ${rejected.length} übersprungen – siehe Hinweise.` : summary);
}

let menuOpener;
function closeMenu(restoreFocus = false) {
  $('file-menu').hidden = true;
  if (restoreFocus && menuOpener?.isConnected) menuOpener.focus();
}
function attachMenu(button, entry) {
  button.setAttribute('aria-haspopup', 'menu');
  button.addEventListener('contextmenu', event => {
    event.preventDefault();
    if (!busy) showFileMenu(entry, button, event.clientX, event.clientY);
  });
  button.addEventListener('keydown', event => {
    if (event.key === 'F2' && entry.handle.kind === 'file') {
      event.preventDefault();
      if (!busy) guarded(() => renameEntry(entry));
      return;
    }
    if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
      event.preventDefault();
      const rect = button.getBoundingClientRect();
      if (!busy) showFileMenu(entry, button, rect.left + 12, rect.bottom);
    }
  });
}
function showFileMenu(entry, opener, x, y) {
  const menu = $('file-menu');
  menuOpener = opener; menu.replaceChildren();
  const folder = entry.handle.kind === 'directory';
  const parentPath = entry.path.includes('/') ? entry.path.slice(0, entry.path.lastIndexOf('/')) : '';
  const add = (label, action) => {
    const button = document.createElement('button');
    button.type = 'button'; button.role = 'menuitem'; button.textContent = label;
    button.onclick = () => { closeMenu(true); guarded(action); };
    menu.append(button);
  };
  const openAs = async mode => { await openFile(entry, false, mode); if (current?.path === entry.path) await switchEditor(mode); };
  if (!folder) {
    add('Im Diagramm öffnen', () => openAs('diagram'));
    add('XML bearbeiten', () => openAs('code'));
    add('Umbenennen … (F2)', () => renameEntry(entry));
    add('Vom Datenträger neu laden', () => openFile(entry, true));
    add('Datei duplizieren …', async () => {
      const input = prompt('Name für die Kopie:', entry.name.replace(/(\.(?:bpmn|bpmn20\.xml))$/i, ' Kopie$1'));
      if (input === null) return;
      const name = validateName(input, true);
      if (current?.path === entry.path && !await saveBeforeLeaving()) return;
      const parent = await directoryAt(parentPath);
      for await (const [existing] of parent.entries()) {
        if (existing.toLocaleLowerCase() === name.toLocaleLowerCase()) throw new Error('Dieser Name ist bereits vorhanden.');
      }
      const xml = await (await entry.handle.getFile()).text();
      await writeFile(await parent.getFileHandle(name, { create: true }), xml);
      if (parentPath) expanded.add(parentPath);
      await refresh(); status(`${name} als Kopie erstellt.`);
    });
  } else {
    add('Ordner als PNG exportieren (ZIP)', () => exportFolder(entry, 'png'));
    add('Ordner als PDF exportieren (ZIP)', () => exportFolder(entry, 'pdf'));
    add('Neue BPMN-Datei hier …', async () => { selectedFolder = entry.path; await create(true); });
    add('Neuer Unterordner hier …', async () => { selectedFolder = entry.path; await create(false); });
    if (entry.path) add(expanded.has(entry.path) ? 'Ordner zuklappen' : 'Ordner aufklappen', async () => {
      selectedFolder = entry.path;
      expanded.has(entry.path) ? expanded.delete(entry.path) : expanded.add(entry.path);
      renderTree();
    });
  }
  add('Relativen Pfad kopieren', async () => {
    await navigator.clipboard.writeText(entry.path || '.'); status('Relativer Pfad kopiert.');
  });
  add('Dateiliste aktualisieren', refresh);
  menu.hidden = false;
  menu.style.left = '0px'; menu.style.top = '0px';
  const bounds = menu.getBoundingClientRect();
  menu.style.left = `${Math.max(8, Math.min(x, window.innerWidth - bounds.width - 8))}px`;
  menu.style.top = `${Math.max(8, Math.min(y, window.innerHeight - bounds.height - 8))}px`;
  menu.querySelector('button').focus();
}
$('file-menu').addEventListener('keydown', event => {
  const buttons = [...$('file-menu').querySelectorAll('button')];
  const index = buttons.indexOf(document.activeElement);
  if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
    event.preventDefault();
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 : (index + (event.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length;
    buttons[next].focus();
  } else if (event.key === 'Escape' || event.key === 'Tab') {
    closeMenu(true); event.preventDefault(); event.stopPropagation();
  }
});
document.addEventListener('pointerdown', event => { if (!$('file-menu').contains(event.target)) closeMenu(); });
document.addEventListener('scroll', event => { if (!$('file-menu').contains(event.target)) closeMenu(); }, true);
window.addEventListener('resize', () => closeMenu());
window.addEventListener('blur', () => closeMenu());
$('diagram-mode').onclick = () => guarded(() => switchEditor('diagram'));
$('code-mode').onclick = () => guarded(() => switchEditor('code'));
$('xml-source').addEventListener('input', () => {
  dirty = true; revision++; $('code-error').hidden = true;
  updateSourcePosition(); update(); autosave.schedule();
});
for (const event of ['click', 'keyup', 'select', 'scroll']) $('xml-source').addEventListener(event, updateSourcePosition);
for (const id of ['open-folder', 'welcome-open']) $(id).onclick = () => guarded(chooseFolder);
$('refresh').onclick = () => guarded(async () => { await refresh(); status('Dateiliste aktualisiert.'); });
$('filter').oninput = () => { if (root) renderTree(); };
$('filter').addEventListener('keydown', event => {
  if (event.key === 'Escape') {
    event.preventDefault(); $('filter').value = ''; if (root) renderTree();
  } else if (event.key === 'Enter' || event.key === 'ArrowDown') {
    const first = $('tree').querySelector('.tree-entry.file');
    if (first && !busy) { event.preventDefault(); first.focus(); if (event.key === 'Enter') first.click(); }
  }
});
$('reveal-file').onclick = revealCurrent;
$('expand-all').onclick = () => {
  if (!root || busy) return;
  function expand(list) { for (const entry of list) if (entry.children) { expanded.add(entry.path); expand(entry.children); } }
  expand(entries); renderTree();
};
$('collapse-all').onclick = () => {
  if (!root || busy) return;
  $('filter').value = ''; expanded.clear(); renderTree();
};
$('new-file').onclick = () => guarded(() => create(true));
$('new-folder').onclick = () => guarded(() => create(false));
$('save').onclick = () => guarded(save);
$('undo').onclick = () => modeler.get('commandStack').undo();
$('redo').onclick = () => modeler.get('commandStack').redo();
$('fit').onclick = () => modeler.get('canvas').zoom('fit-viewport');
for (const [id, factor] of [['zoom-in', 1.2], ['zoom-out', 1 / 1.2]]) $(id).onclick = () => { const canvas = modeler.get('canvas'); canvas.zoom(Math.max(0.1, Math.min(4, canvas.zoom() * factor))); };
for (const format of exportFormats) $(`export-${format}`).onclick = () => guarded(() => exportCurrent(format));
window.addEventListener('keydown', (event) => {
  if ($('shortcuts').open) return;
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') { event.preventDefault(); if (current) guarded(save); }
  if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 'p') {
    event.preventDefault(); beforeFocus = null; layout.sidebar = true; applyLayout(); $('filter').focus(); $('filter').select();
  }
  if ((event.ctrlKey || event.metaKey) && event.altKey && !event.shiftKey) {
    const action = { b: () => togglePanel('sidebar'), h: () => togglePanel('header'), m: toggleFocus }[event.key.toLowerCase()];
    if (action) { event.preventDefault(); action(); }
  }
});
$('toggle-sidebar').onclick = () => togglePanel('sidebar');
$('toggle-header').onclick = () => togglePanel('header');
$('focus-mode').onclick = toggleFocus;
$('help').onclick = () => $('shortcuts').showModal();
$('fullscreen').hidden = !document.fullscreenEnabled;
$('fullscreen').onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch (error) { fail(error); }
};
document.addEventListener('fullscreenchange', () => {
  $('fullscreen').textContent = document.fullscreenElement ? 'Vollbild beenden' : 'Vollbild';
  $('fullscreen').setAttribute('aria-pressed', String(!!document.fullscreenElement));
});
$('recent-folder').onclick = () => guarded(async () => {
  if (!recentFolder || !await saveBeforeLeaving()) return;
  if (await recentFolder.requestPermission({ mode: 'readwrite' }) !== 'granted') {
    status('Kein Ordnerzugriff erteilt. Du kannst den Ordner über „Ordner öffnen“ erneut auswählen.'); return;
  }
  await openWorkspace(recentFolder);
});
lastFolder().then(handle => { if (!root && handle) showRecentFolder(handle); }).catch(() => {});
applyLayout();
if (!window.showDirectoryPicker) status('Für direkten Dateizugriff bitte Chrome oder Edge verwenden.');
new ResizeObserver(() => modeler.get('canvas').resized()).observe($('canvas'));
update();
