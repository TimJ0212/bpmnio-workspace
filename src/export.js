import { scanDirectory } from './files.js';

export const exportName = (name, format) => name.replace(/\.(bpmn|bpmn20\.xml)$/i, '') + `.${format}`;

export function rasterSize(width, height) {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    throw new Error('Das Diagramm hat keine gültige Größe.');
  }
  // Render at 2× normally, but bound both the canvas dimensions and its memory use.
  const scale = Math.min(2, 8192 / width, 8192 / height, Math.sqrt(16_000_000 / width / height));
  return [width, height].map(size => Math.max(1, Math.floor(size * scale)));
}

async function rasterize(svg) {
  const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
  // These editor-only elements depend on page CSS, which SVG images don't inherit.
  doc.querySelectorAll('.djs-outline, .djs-hit').forEach(element => element.remove());
  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(doc)], { type: 'image/svg+xml' }));
  const image = new Image();
  try {
    image.src = url;
    try { await image.decode(); }
    catch { throw new Error('Das Diagramm konnte nicht als Bild gerendert werden.'); }
    const canvas = document.createElement('canvas');
    [canvas.width, canvas.height] = rasterSize(image.naturalWidth, image.naturalHeight);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Die Zeichenfläche für den Export ist nicht verfügbar.');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const png = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    if (!png) throw new Error('PNG konnte nicht erstellt werden.');
    return { png, width: canvas.width, height: canvas.height };
  } finally { URL.revokeObjectURL(url); }
}

export async function renderExport(svg, format) {
  if (format === 'svg') return new Blob([svg], { type: 'image/svg+xml' });
  const { png, width, height } = await rasterize(svg);
  if (format === 'png') return png;

  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF({ format: 'a4', orientation: width > height ? 'landscape' : 'portrait', compress: true });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const scale = Math.min((pageWidth - 20) / width, (pageHeight - 20) / height);
  const w = width * scale, h = height * scale;
  pdf.addImage(new Uint8Array(await png.arrayBuffer()), 'PNG', (pageWidth - w) / 2, (pageHeight - h) / 2, w, h, undefined, 'FAST');
  return pdf.output('blob');
}

export async function withExportViewer(Viewer, action) {
  const container = document.createElement('div');
  // Attach a measurable canvas for SVG bounds and text layout without displaying it.
  container.style.cssText = 'position:fixed;left:0;top:0;width:1024px;height:768px;visibility:hidden;pointer-events:none';
  container.inert = true;
  document.body.append(container);
  let viewer;
  try {
    viewer = new Viewer({ container });
    return await action(async (xml, format) => {
      await viewer.importXML(xml);
      return renderExport((await viewer.saveSVG()).svg, format);
    });
  } finally {
    viewer?.destroy();
    container.remove();
  }
}

function* filesIn(entries) {
  for (const entry of entries) {
    if (entry.children) yield* filesIn(entry.children);
    else yield entry;
  }
}

export async function exportDirectory(handle, format, render, progress = () => {}) {
  const tree = await scanDirectory(handle);
  const files = [...filesIn(tree)];
  const output = Object.create(null);
  const used = new Set();
  const rejected = [];
  let count = 0;

  // Don't create an archive entry with the same name as a subfolder.
  function reserveFolders(entries) {
    for (const entry of entries) {
      if (!entry.children) continue;
      used.add(entry.path.toLowerCase());
      reserveFolders(entry.children);
    }
  }
  reserveFolders(tree);

  for (const [index, entry] of files.entries()) {
    progress(index + 1, files.length, entry.path);
    try {
      const xml = await (await entry.handle.getFile()).text();
      const bytes = new Uint8Array(await (await render(xml, format)).arrayBuffer());
      const base = exportName(entry.path, format);
      let path = base;
      for (let suffix = 2; used.has(path.toLowerCase()); suffix++) {
        path = `${base.slice(0, -(format.length + 1))} (${suffix}).${format}`;
      }
      used.add(path.toLowerCase());
      output[path] = bytes;
      count++;
    } catch (error) { rejected.push({ path: entry.path, reason: error.message }); }
  }

  if (!count) return { count, rejected, archive: null };
  const { zipSync } = await import('fflate');
  // PNG and PDF already compress their image data.
  const archive = new Blob([zipSync(output, { level: 0 })], { type: 'application/zip' });
  return { count, rejected, archive };
}

export function download(blob, name) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
