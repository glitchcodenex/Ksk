/**
 * IDENTITY//ZERO — On-Device Private Key Store (IndexedDB Structured Clone)
 * Stores non-extractable CryptoKey handles strictly on the participant's device.
 * Private keys are NEVER written to localStorage, sessionStorage, URLs, QR codes, or Firestore.
 */

const DB_NAME = 'identity_zero_keystore_v1';
const STORE_NAME = 'private_keys';
const DB_VERSION = 1;

export interface StoredKeyEntry {
  keyId: string;
  participantId: string;
  fingerprint: string;
  privateKey: CryptoKey;
  publicKey: CryptoKey;
  createdAtIso: string;
  extractable: boolean;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is unavailable in this browser context. On-device key custody requires IndexedDB support.'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'keyId' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Failed to open local key store.'));
  });
}

export async function saveDeviceKey(entry: StoredKeyEntry): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(entry);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('Failed to store private key locally.'));
    };
  });
}

export async function getDeviceKey(keyId: string): Promise<StoredKeyEntry | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).get(keyId);
    req.onsuccess = () => {
      db.close();
      resolve((req.result as StoredKeyEntry | undefined) ?? null);
    };
    req.onerror = () => {
      db.close();
      reject(req.error ?? new Error('Failed to read local key store.'));
    };
  });
}

export async function listDeviceKeys(): Promise<Array<Omit<StoredKeyEntry, 'privateKey' | 'publicKey'>>> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).getAll();
    req.onsuccess = () => {
      db.close();
      const rows = (req.result as StoredKeyEntry[] | undefined) ?? [];
      resolve(
        rows.map((r) => ({
          keyId: r.keyId,
          participantId: r.participantId,
          fingerprint: r.fingerprint,
          createdAtIso: r.createdAtIso,
          extractable: r.extractable,
        }))
      );
    };
    req.onerror = () => {
      db.close();
      reject(req.error ?? new Error('Failed to list local key store entries.'));
    };
  });
}

export async function deleteDeviceKey(keyId: string): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(keyId);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('Failed to remove local key.'));
    };
  });
}

export async function checkKeystoreSupport(): Promise<{
  supported: boolean;
  webCrypto: boolean;
  indexedDb: boolean;
  secureContext: boolean;
}> {
  const webCrypto = Boolean(typeof globalThis !== 'undefined' && globalThis.crypto?.subtle);
  const indexedDb = typeof indexedDB !== 'undefined';
  const secureContext = typeof window !== 'undefined' ? window.isSecureContext : false;
  return {
    supported: webCrypto && indexedDb,
    webCrypto,
    indexedDb,
    secureContext,
  };
}
