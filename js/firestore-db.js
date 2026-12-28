/* ==========================================================================
   Dark Apple Negombo POS - Firestore database

   Firestore is the only place shop data is stored. Every record is its own
   document: shops/{uid}/{table}/{id}. The copy held here lives in memory only,
   is fed by real-time listeners, and is gone when the page closes.

   Every write runs in a Firestore transaction. Transactions need the server,
   so a save either reaches Firebase or fails with an error; nothing is queued
   on the device.
   ========================================================================== */

const DB_TABLES = ['customers', 'products', 'sales', 'creditLedger', 'purchases', 'suppliers', 'repairs', 'users', 'settings'];

// Business numbers that must never be used twice, even by two devices at once
const DB_UNIQUE_FIELDS = {
  customers: 'customId',
  sales: 'invoiceNumber',
  purchases: 'purchaseId',
  repairs: 'jobId',
  users: 'username'
};

const DB_BATCH_SIZE = 200;

// Plain copy without undefined values (Firestore rejects undefined)
const dbClone = (value) => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)));

// Key-order independent text form, used to tell real changes from echoes
function dbCanonical(value) {
  if (Array.isArray(value)) return '[' + value.map(dbCanonical).join(',') + ']';
  if (value && typeof value === 'object') {
    return '{' + Object.keys(value).sort().map(k => JSON.stringify(k) + ':' + dbCanonical(value[k])).join(',') + '}';
  }
  return JSON.stringify(value);
}

class DuplicateIdError extends Error {
  constructor(table, value) {
    super(`"${value}" is already in use. Please try again.`);
    this.code = 'duplicate-id';
    this.table = table;
  }
}

class FireQuery {
  constructor(table, test) {
    this.table = table;
    this.test = test;
  }

  async toArray() {
    const matches = this.table._cached().filter(this.test);
    const session = this.table.db._session;
    if (!session) return matches;
    // Inside a transaction, re-read the matches from the server
    const fresh = [];
    for (const rec of matches) {
      const current = await session.read(this.table, rec[this.table.keyField]);
      if (current && this.test(current)) fresh.push(current);
    }
    return fresh;
  }

  async first() { return (await this.toArray())[0]; }

  async count() { return this.table._cached().filter(this.test).length; }

  async modify(changes) {
    const keys = this.table._cached().filter(this.test).map(r => r[this.table.keyField]);
    for (let i = 0; i < keys.length; i += DB_BATCH_SIZE) {
      await this.table.db._run(async (session) => {
        for (const key of keys.slice(i, i + DB_BATCH_SIZE)) {
          const current = await session.read(this.table, key);
          if (current) session.write(this.table, key, { ...current, ...dbClone(changes) });
        }
      });
    }
    return keys.length;
  }
}

class FireTable {
  constructor(db, name) {
    this.db = db;
    this.name = name;
    this.keyField = name === 'settings' ? 'key' : 'id';
    this.cache = new Map();
  }

  _collection() {
    if (!this.db.root) throw new Error('Not signed in to Firebase.');
    return this.db.root.collection(this.name);
  }

  _ref(key) { return this._collection().doc(String(key)); }

  _cached() {
    const rows = Array.from(this.cache.values());
    rows.sort((a, b) => (a[this.keyField] < b[this.keyField] ? -1 : a[this.keyField] > b[this.keyField] ? 1 : 0));
    return rows.map(dbClone);
  }

  async toArray() { return this._cached(); }

  async count() { return this.cache.size; }

  reverse() { return { toArray: async () => this._cached().reverse() }; }

  where(field) {
    return { equals: (value) => new FireQuery(this, rec => rec[field] === value) };
  }

  async get(key) {
    if (key === undefined || key === null) return undefined;
    if (this.db._session) return this.db._session.read(this, key);
    return dbClone(this.cache.get(String(key)));
  }

  async add(record) {
    return this.db._run(async (session) => {
      const data = dbClone(record);
      if (data.id === undefined || data.id === null) data.id = this.db.newId();
      await session.claimUnique(this, data);
      session.write(this, data.id, data);
      return data.id;
    });
  }

  async put(record) {
    return this.db._run(async (session) => {
      const data = dbClone(record);
      if (this.keyField === 'id' && (data.id === undefined || data.id === null)) data.id = this.db.newId();
      session.write(this, data[this.keyField], data);
      return data[this.keyField];
    });
  }

  async update(key, changes) {
    return this.db._run(async (session) => {
      const current = await session.read(this, key);
      if (!current) return 0;
      session.write(this, key, { ...current, ...dbClone(changes) });
      return 1;
    });
  }

  async delete(key) {
    return this.db._run(async (session) => { session.write(this, key, null); });
  }

  async bulkPut(records) {
    await this.db._writeAll(records.map(rec => {
      const data = dbClone(rec);
      if (this.keyField === 'id' && (data.id === undefined || data.id === null)) data.id = this.db.newId();
      return { table: this, key: data[this.keyField], data };
    }));
  }

  async clear() {
    await this.db._writeAll(Array.from(this.cache.keys()).map(key => ({ table: this, key, data: null })));
  }
}

/** One Firestore transaction: reads go to the server, writes are held until the end */
class FireSession {
  constructor(tx) {
    this.tx = tx;
    this.writes = new Map();
    this.claims = [];
  }

  async read(table, key) {
    const ref = table._ref(key);
    if (this.writes.has(ref.path)) return dbClone(this.writes.get(ref.path).data) || undefined;
    const snap = await this.tx.get(ref);
    return snap.exists ? dbClone(snap.data()) : undefined;
  }

  write(table, key, data) {
    const ref = table._ref(key);
    this.writes.set(ref.path, { table, key: String(key), ref, data: data ? dbClone(data) : null });
  }

  async claimUnique(table, data) {
    const field = DB_UNIQUE_FIELDS[table.name];
    const value = field ? data[field] : null;
    if (!value) return;
    if (table._cached().some(r => r[field] === value && r.id !== data.id)) throw new DuplicateIdError(table.name, value);

    const claimRef = table.db.root.collection('pos_unique').doc(`${table.name}__${encodeURIComponent(value)}`);
    const claim = await this.tx.get(claimRef);
    if (claim.exists && claim.data().id !== data.id) {
      // The claim only counts while its record still exists with that number
      const owner = await this.read(table, claim.data().id);
      if (owner && owner[field] === value) throw new DuplicateIdError(table.name, value);
    }
    this.claims.push({ ref: claimRef, id: data.id });
  }

  flush() {
    this.claims.forEach(c => this.tx.set(c.ref, { id: c.id }));
    this.writes.forEach(w => (w.data ? this.tx.set(w.ref, w.data) : this.tx.delete(w.ref)));
  }
}

const db = {
  firestore: null,
  root: null,
  onRemoteChange: null,
  onListenerError: null,
  _session: null,
  _queue: Promise.resolve(),
  _inFlight: new Set(),
  _unsubscribe: [],
  _lastId: 0,

  /** Numeric, increasing, and safe when several devices create records together */
  newId() {
    this._lastId = Math.max(this._lastId + 1, Date.now() * 1000 + Math.floor(Math.random() * 1000));
    return this._lastId;
  },

  /** Load the shop from Firestore and keep it live. Resolves once the server has answered for every table. */
  async open(firestore, uid) {
    this.firestore = firestore;
    this.root = firestore.collection('shops').doc(uid);
    await this._importOldSnapshot();
    await Promise.all(DB_TABLES.map(name => this._listen(this[name])));
  },

  _listen(table) {
    return new Promise((resolve, reject) => {
      let ready = false;
      const stop = table._collection().onSnapshot({ includeMetadataChanges: true }, (snap) => {
        let changed = false;
        snap.docChanges().forEach(({ type, doc }) => {
          const before = table.cache.get(doc.id);
          if (type === 'removed') {
            table.cache.delete(doc.id);
            if (before && !this._inFlight.has(doc.ref.path)) changed = true;
          } else {
            const data = doc.data();
            table.cache.set(doc.id, data);
            if (!this._inFlight.has(doc.ref.path) && dbCanonical(before) !== dbCanonical(data)) changed = true;
          }
        });
        // An empty answer from the SDK's own cache means "offline", not "no data"
        if (!ready && !snap.metadata.fromCache) {
          ready = true;
          resolve();
        } else if (ready && changed) {
          this.onRemoteChange?.();
        }
      }, (err) => {
        if (ready) this.onListenerError?.(err);
        else reject(err);
      });
      this._unsubscribe.push(stop);
    });
  },

  close() {
    this._unsubscribe.forEach(stop => stop());
    this._unsubscribe = [];
    DB_TABLES.forEach(name => this[name].cache.clear());
    this.root = null;
  },

  /** Same call shape the app already used: db.transaction('rw', tables..., callback) */
  transaction(...args) {
    return this._run(args[args.length - 1]);
  },

  _run(work) {
    // Calls made inside a transaction join it
    if (this._session) return work(this._session);
    const result = this._queue.then(() => this._commit(work));
    this._queue = result.catch(() => {});
    return result;
  },

  async _commit(work) {
    if (!this.root) throw new Error('Not signed in to Firebase.');
    if (!navigator.onLine) throw new Error('No internet connection. Nothing was saved.');

    let session;
    let paths = [];
    try {
      const result = await this.firestore.runTransaction(async (tx) => {
        paths.forEach(p => this._inFlight.delete(p));
        session = new FireSession(tx);
        this._session = session;
        let value;
        try {
          value = await work(session);
        } finally {
          this._session = null;
        }
        paths = Array.from(session.writes.keys());
        paths.forEach(p => this._inFlight.add(p));
        session.flush();
        return value;
      });
      session.writes.forEach(w => {
        if (w.data) w.table.cache.set(w.key, w.data);
        else w.table.cache.delete(w.key);
      });
      return result;
    } finally {
      // The listener's echo of our own write can arrive just after the commit
      setTimeout(() => paths.forEach(p => this._inFlight.delete(p)), 2000);
    }
  },

  /** Large writes, in several transactions */
  async _writeAll(ops) {
    if (this._session) {
      ops.forEach(op => this._session.write(op.table, op.key, op.data));
      return;
    }
    for (let i = 0; i < ops.length; i += DB_BATCH_SIZE) {
      await this._run(async (session) => {
        ops.slice(i, i + DB_BATCH_SIZE).forEach(op => session.write(op.table, op.key, op.data));
      });
    }
  },

  /** Replace the shop's data with a backup. New records are written before old ones are removed. */
  async replaceAll(backup) {
    for (const name of DB_TABLES) {
      const rows = Array.isArray(backup[name]) ? backup[name] : [];
      if (name === 'users' && !rows.length) continue; // never leave the shop without logins
      const table = this[name];
      const before = Array.from(table.cache.keys());
      const keep = rows.map(row => {
        const data = dbClone(row);
        if (table.keyField === 'id' && (data.id === undefined || data.id === null)) data.id = this.newId();
        return { table, key: data[table.keyField], data };
      });
      const keepKeys = new Set(keep.map(op => String(op.key)));
      await this._writeAll(keep);
      await this._writeAll(before.filter(key => !keepKeys.has(key)).map(key => ({ table, key, data: null })));
    }
  },

  /** One-time copy from the previous version's single document. That document is left untouched. */
  async _importOldSnapshot() {
    const markerRef = this.root.collection('pos_meta').doc('import');
    if ((await markerRef.get({ source: 'server' })).exists) return;

    const old = await this.root.collection('pos_data').doc('snapshot').get({ source: 'server' });
    if (old.exists) {
      const data = old.data();
      for (const name of DB_TABLES) {
        if (Array.isArray(data[name]) && data[name].length) await this[name].bulkPut(data[name]);
      }
    }
    await this.firestore.runTransaction(async (tx) => {
      tx.set(markerRef, { importedAt: new Date().toISOString(), hadOldData: old.exists });
    });
  }
};

DB_TABLES.forEach(name => { db[name] = new FireTable(db, name); });

window.db = db;
