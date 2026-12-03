export interface PendingChunkItem {
  key: string;
  sessionId: string;
  segmentId: string;
  chunkIndex: number;
  blob: Blob;
  createdAt: number;
}

const DB_NAME = "ai_interview_recorder_v1";
const STORE_NAME = "pending_chunks";

function openIdb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: "key" });
        store.createIndex("sessionId", "sessionId", { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function savePendingChunk(item: PendingChunkItem): Promise<void> {
  const db = await openIdb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).put(item);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function deletePendingChunk(key: string): Promise<void> {
  const db = await openIdb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function listPendingChunksForSession(sessionId: string): Promise<PendingChunkItem[]> {
  const db = await openIdb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readonly");
    const idx = tx.objectStore(STORE_NAME).index("sessionId");
    const req = idx.getAll(sessionId);
    req.onsuccess = () => {
      const rows = (req.result as PendingChunkItem[]) || [];
      rows.sort((a, b) => a.createdAt - b.createdAt || a.chunkIndex - b.chunkIndex);
      resolve(rows);
    };
    req.onerror = () => reject(req.error);
  });
}
