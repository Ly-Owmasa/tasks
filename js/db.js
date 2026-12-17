// IndexedDB storage: one object store of tasks, keyed by id.

const STORE = 'tasks';

export function openTaskDB(name) {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(name, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' });
    };
    req.onsuccess = () => {
      const db = req.result;
      // Another tab is upgrading the database: step aside.
      db.onversionchange = () => db.close();
      resolve(wrap(db));
    };
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('The task database is open in an older tab. Close it and try again.'));
  });
}

function wrap(db) {
  const run = (mode, work) => new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const store = tx.objectStore(STORE);
    let result;
    const req = work(store);
    if (req) req.onsuccess = () => { result = req.result; };
    tx.oncomplete = () => resolve(result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('Saving was cancelled.'));
  });

  return {
    getAll: () => run('readonly', (s) => s.getAll()),
    put: (task) => run('readwrite', (s) => { s.put(task); }),
    putMany: (tasks) => run('readwrite', (s) => { tasks.forEach((t) => s.put(t)); }),
    remove: (id) => run('readwrite', (s) => { s.delete(id); }),
    replaceAll: (tasks) => run('readwrite', (s) => {
      s.clear();
      tasks.forEach((t) => s.put(t));
    }),
  };
}
