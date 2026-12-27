(function () {
  const COLLECTIONS = {
    med_inv_items: 'items',
    med_inv_movements: 'movements',
    med_inv_stocktakes: 'stocktakes',
    med_inv_invoices: 'invoices',
    med_inv_requisitions: 'requisitions'
  };

  const lastSynced = {};
  let pulling = false;

  function enabled() {
    return !!(window.FirebaseDB && window.FirebaseConfig && window.FirebaseConfig.enabled);
  }

  function clean(doc) {
    const out = {};
    Object.keys(doc).forEach(function (key) {
      if (doc[key] !== undefined) out[key] = doc[key];
    });
    return out;
  }

  function validId(id) {
    return typeof id === 'string' && /^[A-Za-z0-9_-]+$/.test(id);
  }

  function canWrite(coll, kind) {
    if (!window.Auth || typeof window.Auth.hasPermission !== 'function') return true;
    if (kind === 'delete') return window.Auth.hasPermission(coll, 'delete');
    return window.Auth.hasPermission(coll, 'save') ||
      window.Auth.hasPermission(coll, 'create') ||
      window.Auth.hasPermission(coll, 'update');
  }

  async function syncNow(storageKey, docs) {
    const coll = COLLECTIONS[storageKey];
    if (!coll || !Array.isArray(docs)) return;
    if (!canWrite(coll, 'save')) {
      console.warn('FirestoreSync: no save permission for ' + coll + ', skipping writes');
      docs.forEach(function (doc) {
        if (doc && validId(doc.id)) {
          (lastSynced[coll] || (lastSynced[coll] = {}))[doc.id] = JSON.stringify(clean(doc));
        }
      });
      return;
    }

    const db = window.FirebaseDB;
    const prev = lastSynced[coll] || {};
    const next = {};
    const writes = [];

    docs.forEach(function (doc) {
      if (!doc || !validId(doc.id)) return;
      const cleaned = clean(doc);
      const serialized = JSON.stringify(cleaned);
      next[doc.id] = serialized;
      if (prev[doc.id] !== serialized) writes.push(cleaned);
    });

    let deletes = Object.keys(prev).filter(function (id) { return !(id in next); });
    if (deletes.length && !canWrite(coll, 'delete')) {
      console.warn('FirestoreSync: no delete permission for ' + coll + ', skipping deletes');
      deletes = [];
      Object.keys(prev).forEach(function (id) {
        if (!(id in next)) next[id] = prev[id];
      });
    }

    while (writes.length || deletes.length) {
      const batch = db.batch();
      let count = 0;
      while (count < 400 && writes.length) {
        const doc = writes.shift();
        batch.set(db.collection(coll).doc(doc.id), doc);
        count++;
      }
      while (count < 400 && deletes.length) {
        batch.delete(db.collection(coll).doc(deletes.shift()));
        count++;
      }
      await batch.commit();
    }

    lastSynced[coll] = next;
  }

  async function syncCollection(storageKey, docs) {
    if (!enabled() || pulling) return;
    try {
      await syncNow(storageKey, docs);
    } catch (error) {
      console.error('FirestoreSync write failed for ' + storageKey + ':', error);
    }
  }

  async function pullAll() {
    if (!enabled()) return false;
    pulling = true;
    let anyRemote = false;
    try {
      const db = window.FirebaseDB;
      for (const storageKey of Object.keys(COLLECTIONS)) {
        const coll = COLLECTIONS[storageKey];
        const snap = await db.collection(coll).get();
        lastSynced[coll] = {};
        if (snap.empty) continue;
        anyRemote = true;
        const docs = snap.docs.map(function (d) {
          const data = Object.assign({}, d.data());
          delete data.id;
          return Object.assign({ id: d.id }, data);
        });
        localStorage.setItem(storageKey, JSON.stringify(docs));
        docs.forEach(function (doc) {
          lastSynced[coll][doc.id] = JSON.stringify(clean(doc));
        });
      }
    } catch (error) {
      console.error('FirestoreSync pull failed:', error);
      pulling = false;
      return false;
    }
    pulling = false;

    if (!anyRemote) {
      for (const storageKey of Object.keys(COLLECTIONS)) {
        try {
          const docs = JSON.parse(localStorage.getItem(storageKey) || '[]');
          await syncCollection(storageKey, docs);
        } catch (error) {
          console.error('FirestoreSync initial upload failed for ' + storageKey + ':', error);
        }
      }
    }
    return anyRemote;
  }

  if (window.MedicalInventory && window.MedicalInventory.Storage) {
    const storage = window.MedicalInventory.Storage;
    const originalWrite = storage.write.bind(storage);
    storage.write = function (key, data) {
      originalWrite(key, data);
      syncCollection(key, data);
    };
  }

  window.FirestoreSync = {
    enabled: enabled,
    pullAll: pullAll,
    syncCollection: syncCollection
  };
})();
