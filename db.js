/* Local IndexedDB Storage Layer — 100% On-Device, Zero Network Calls */
(function (global) {
  'use strict';

  const DB_NAME = 'daypage_diary_db';
  const DB_VERSION = 1;
  const STORE_ENTRIES = 'entries';
  const STORE_META = 'meta';
  const EXPORT_VERSION = 1;
  const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
  const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

  let dbPromise = null;

  function generateId() {
    if (global.crypto && typeof global.crypto.randomUUID === 'function') {
      return global.crypto.randomUUID();
    }
    return 'entry-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
  }

  function isValidDateString(dateStr) {
    if (typeof dateStr !== 'string') return false;
    const match = DATE_RE.exec(dateStr);
    if (!match) return false;
    const y = Number(match[1]);
    const m = Number(match[2]);
    const d = Number(match[3]);
    if (m < 1 || m > 12 || d < 1 || d > 31) return false;
    const dt = new Date(y, m - 1, d);
    return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
  }

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function extractYear(dateStr) {
    return Number(dateStr.slice(0, 4));
  }

  function extractMonthDay(dateStr) {
    return dateStr.slice(5, 10);
  }

  function openDB() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = (event) => {
        const db = event.target.result;

        if (!db.objectStoreNames.contains(STORE_ENTRIES)) {
          const entryStore = db.createObjectStore(STORE_ENTRIES, { keyPath: 'id' });
          entryStore.createIndex('by_date', 'date', { unique: false });
          entryStore.createIndex('by_monthDay', 'monthDay', { unique: false });
          entryStore.createIndex('by_year', 'year', { unique: false });
        }

        if (!db.objectStoreNames.contains(STORE_META)) {
          db.createObjectStore(STORE_META, { keyPath: 'key' });
        }
      };

      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => {
          db.close();
          dbPromise = null;
        };
        resolve(db);
      };

      request.onerror = () => {
        reject(request.error || new Error('IndexedDB を開けませんでした'));
      };
    });
    return dbPromise;
  }

  function sortEntriesChronologically(entries) {
    return entries.slice().sort((a, b) => {
      if (a.time !== b.time) return a.time.localeCompare(b.time);
      const ca = a.createdAt || '';
      const cb = b.createdAt || '';
      if (ca !== cb) return ca.localeCompare(cb);
      return (a.id || '').localeCompare(b.id || '');
    });
  }

  async function addEntry({ date, time, text }) {
    if (!isValidDateString(date)) {
      throw new Error('無効な日付です');
    }
    const cleanedText = typeof text === 'string' ? text.trim() : '';
    if (!cleanedText) {
      throw new Error('本文が空です');
    }
    const nowIso = new Date().toISOString();
    const safeTime = TIME_RE.test(time || '') ? time : pad2(new Date().getHours()) + ':' + pad2(new Date().getMinutes());

    const entry = {
      id: generateId(),
      date,
      monthDay: extractMonthDay(date),
      year: extractYear(date),
      time: safeTime,
      text: cleanedText,
      createdAt: nowIso,
      updatedAt: nowIso,
      isEdited: false
    };

    const db = await openDB();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_ENTRIES, 'readwrite');
      tx.objectStore(STORE_ENTRIES).put(entry);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
    return entry;
  }

  async function updateEntry(id, { text, time }) {
    const cleanedText = typeof text === 'string' ? text.trim() : '';
    if (!cleanedText) {
      throw new Error('本文が空です');
    }

    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_ENTRIES, 'readwrite');
      const store = tx.objectStore(STORE_ENTRIES);
      const getReq = store.get(id);

      let updatedEntry = null;
      getReq.onsuccess = () => {
        const existing = getReq.result;
        if (!existing) {
          reject(new Error('記録が見つかりませんでした'));
          return;
        }
        const safeTime = TIME_RE.test(time || '') ? time : existing.time;
        const textChanged = existing.text !== cleanedText;
        const timeChanged = existing.time !== safeTime;
        updatedEntry = {
          ...existing,
          text: cleanedText,
          time: safeTime,
          updatedAt: new Date().toISOString(),
          isEdited: existing.isEdited || textChanged || timeChanged
        };
        store.put(updatedEntry);
      };

      tx.oncomplete = () => resolve(updatedEntry);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  }

  async function deleteEntry(id) {
    const db = await openDB();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_ENTRIES, 'readwrite');
      tx.objectStore(STORE_ENTRIES).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  }

  async function getEntriesByDate(date) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_ENTRIES, 'readonly');
      const index = tx.objectStore(STORE_ENTRIES).index('by_date');
      const req = index.getAll(date);
      req.onsuccess = () => resolve(sortEntriesChronologically(req.result || []));
      req.onerror = () => reject(req.error);
    });
  }

  async function getEntriesByMonthDay(monthDay, excludeYear) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_ENTRIES, 'readonly');
      const index = tx.objectStore(STORE_ENTRIES).index('by_monthDay');
      const req = index.getAll(monthDay);
      req.onsuccess = () => {
        const list = (req.result || []).filter((item) => item.year !== excludeYear);
        resolve(list);
      };
      req.onerror = () => reject(req.error);
    });
  }

  async function getAllEntries() {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_ENTRIES, 'readonly');
      const req = tx.objectStore(STORE_ENTRIES).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  }

  async function getDateCountMap() {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const map = new Map();
      const tx = db.transaction(STORE_ENTRIES, 'readonly');
      const store = tx.objectStore(STORE_ENTRIES);
      const req = store.openCursor();
      req.onsuccess = (event) => {
        const cursor = event.target.result;
        if (cursor) {
          const d = cursor.value.date;
          map.set(d, (map.get(d) || 0) + 1);
          cursor.continue();
        } else {
          resolve(map);
        }
      };
      req.onerror = () => reject(req.error);
    });
  }

  async function getMeta(key, fallback) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_META, 'readonly');
      const req = tx.objectStore(STORE_META).get(key);
      req.onsuccess = () => {
        resolve(req.result ? req.result.value : fallback);
      };
      req.onerror = () => reject(req.error);
    });
  }

  async function setMeta(key, value) {
    const db = await openDB();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_META, 'readwrite');
      tx.objectStore(STORE_META).put({ key, value });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  }

  async function clearAllEntries() {
    const db = await openDB();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_ENTRIES, 'readwrite');
      tx.objectStore(STORE_ENTRIES).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  }

  async function exportAllData() {
    const [entries, theme, weekStart] = await Promise.all([
      getAllEntries(),
      getMeta('theme', 'dark'),
      getMeta('weekStart', 0)
    ]);

    const sorted = entries.slice().sort((a, b) => {
      if (a.date !== b.date) return a.date.localeCompare(b.date);
      if (a.time !== b.time) return a.time.localeCompare(b.time);
      return (a.createdAt || '').localeCompare(b.createdAt || '');
    });

    const exportedAt = new Date().toISOString();
    await setMeta('lastBackupAt', exportedAt);

    return {
      app: 'daypage-diary-pwa',
      version: EXPORT_VERSION,
      exportedAt,
      settings: {
        theme: theme === 'light' ? 'light' : 'dark',
        weekStart: weekStart === 1 ? 1 : 0
      },
      entryCount: sorted.length,
      entries: sorted.map((e) => ({
        id: e.id,
        date: e.date,
        time: e.time,
        text: e.text,
        createdAt: e.createdAt,
        updatedAt: e.updatedAt || e.createdAt,
        isEdited: Boolean(e.isEdited)
      }))
    };
  }

  function normalizeImportedPayload(raw) {
    let parsed;
    if (typeof raw === 'string') {
      parsed = JSON.parse(raw);
    } else {
      parsed = raw;
    }

    if (!parsed || typeof parsed !== 'object') {
      throw new Error('JSONデータの形式が正しくありません');
    }

    const rawEntries = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed.entries)
        ? parsed.entries
        : null;

    if (!rawEntries) {
      throw new Error('バックアップファイルに記録データ（entries）が見つかりませんでした');
    }

    const validEntries = [];
    const seenIds = new Set();
    let skipped = 0;

    for (const item of rawEntries) {
      if (!item || typeof item !== 'object') {
        skipped++;
        continue;
      }
      const date = typeof item.date === 'string' ? item.date.trim() : '';
      const text = typeof item.text === 'string' ? item.text.trim() : '';
      if (!isValidDateString(date) || !text) {
        skipped++;
        continue;
      }

      let id = typeof item.id === 'string' && item.id.trim() ? item.id.trim() : generateId();
      if (seenIds.has(id)) {
        id = generateId();
      }
      seenIds.add(id);

      const time = TIME_RE.test(item.time || '') ? item.time : '12:00';
      const createdAt = typeof item.createdAt === 'string' && item.createdAt ? item.createdAt : new Date().toISOString();
      const updatedAt = typeof item.updatedAt === 'string' && item.updatedAt ? item.updatedAt : createdAt;

      validEntries.push({
        id,
        date,
        monthDay: extractMonthDay(date),
        year: extractYear(date),
        time,
        text,
        createdAt,
        updatedAt,
        isEdited: Boolean(item.isEdited)
      });
    }

    const dates = validEntries.map((e) => e.date).sort();
    const settings = parsed.settings && typeof parsed.settings === 'object'
      ? {
          theme: parsed.settings.theme === 'light' || parsed.settings.theme === 'dark' ? parsed.settings.theme : null,
          weekStart: parsed.settings.weekStart === 0 || parsed.settings.weekStart === 1 ? parsed.settings.weekStart : null
        }
      : { theme: null, weekStart: null };

    return {
      entries: validEntries,
      skipped,
      minDate: dates[0] || null,
      maxDate: dates[dates.length - 1] || null,
      exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : null,
      settings
    };
  }

  async function importEntries(normalized, mode) {
    const db = await openDB();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_ENTRIES, 'readwrite');
      const store = tx.objectStore(STORE_ENTRIES);

      if (mode === 'replace') {
        store.clear();
      }

      for (const entry of normalized.entries) {
        store.put(entry);
      }

      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });

    if (mode === 'replace' && normalized.settings) {
      if (normalized.settings.theme) {
        await setMeta('theme', normalized.settings.theme);
      }
      if (normalized.settings.weekStart !== null) {
        await setMeta('weekStart', normalized.settings.weekStart);
      }
    }

    return normalized.entries.length;
  }

  async function getStats() {
    const [entries, lastBackupAt] = await Promise.all([
      getAllEntries(),
      getMeta('lastBackupAt', null)
    ]);
    const daySet = new Set(entries.map((e) => e.date));
    return {
      totalEntries: entries.length,
      totalDays: daySet.size,
      lastBackupAt
    };
  }

  global.DiaryDB = {
    openDB,
    addEntry,
    updateEntry,
    deleteEntry,
    getEntriesByDate,
    getEntriesByMonthDay,
    getAllEntries,
    getDateCountMap,
    getMeta,
    setMeta,
    clearAllEntries,
    exportAllData,
    normalizeImportedPayload,
    importEntries,
    getStats,
    isValidDateString
  };
})(window);
