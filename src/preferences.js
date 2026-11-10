// Preferences are optional: private browsing or disabled storage must not block editing.
export function readLayout(storage) {
  try {
    const value = JSON.parse(storage.getItem('bpmn-local-layout'));
    return { sidebar: value?.sidebar !== false, header: value?.header !== false };
  } catch { return { sidebar: true, header: true }; }
}

export function storeLayout(storage, layout) {
  try { storage.setItem('bpmn-local-layout', JSON.stringify(layout)); } catch { /* optional */ }
}

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('bpmn-local', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('workspace');
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('Ordnerspeicher ist blockiert.'));
    request.onsuccess = () => resolve(request.result);
  });
}

export async function lastFolder(handle) {
  const db = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction('workspace', handle ? 'readwrite' : 'readonly');
      const store = transaction.objectStore('workspace');
      const request = handle ? store.put(handle, 'last-folder') : store.get('last-folder');
      transaction.oncomplete = () => resolve(handle || request.result);
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error || new Error('Ordnerspeicher nicht verfügbar.'));
    });
  } finally { db.close(); }
}
