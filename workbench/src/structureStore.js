const DB_NAME = 'hu-structure-assets';
function database() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore('assets', {keyPath: 'id'});
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new Error('Local storage is unavailable. Export the structure instead.'));
  });
}
async function transact(mode, action) {
  const db = await database();
  try {return await new Promise((resolve, reject) => {
    const transaction = db.transaction('assets', mode);
    const request = action(transaction.objectStore('assets'));
    transaction.oncomplete = () => resolve(request.result);
    transaction.onerror = () => reject(new Error('Could not save locally. Check available browser storage.'));
    transaction.onabort = () => reject(new Error('Could not save locally. Check available browser storage.'));
  });} finally {db.close();}
}
export const listStructureAssets = () => transact('readonly', store => store.getAll());
export const getStructureAsset = id => transact('readonly', store => store.get(id));
export const saveStructureAsset = asset => transact('readwrite', store => store.put(asset));
