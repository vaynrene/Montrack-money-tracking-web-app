// Only unsynced new expenses live here. Each record belongs to one project and account.
let database;

function openDatabase() {
  database ??= new Promise((resolve, reject) => {
    const request = indexedDB.open('montrack-v6-offline', 1);
    request.onupgradeneeded = () => {
      const store = request.result.createObjectStore('pending', { keyPath: ['owner', 'expense.id'] });
      store.createIndex('owner', 'owner');
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => { db.close(); database = undefined; };
      resolve(db);
    };
    request.onerror = () => reject(request.error);
  }).catch((error) => { database = undefined; throw error; });
  return database;
}

async function usePending(mode, operation) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction('pending', mode);
    const request = operation(transaction.objectStore('pending'));
    transaction.oncomplete = () => resolve(request.result);
    transaction.onabort = () => reject(transaction.error ?? new Error('Pending expense storage was interrupted.'));
  });
}

export async function readPending(owner) {
  const rows = await usePending('readonly', (store) => store.index('owner').getAll(owner));
  return rows.map(({ expense }) => expense).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export function savePending(owner, expense) {
  return usePending('readwrite', (store) => store.put({ owner, expense }));
}

export function removePending(owner, id) {
  return usePending('readwrite', (store) => store.delete([owner, id]));
}

export function clearPending(owner) {
  return usePending('readwrite', (store) => store.delete(IDBKeyRange.bound([owner], [owner, []])));
}
