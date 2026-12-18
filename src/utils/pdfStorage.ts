import { doc, getDoc, setDoc, deleteDoc } from 'firebase/firestore';
import { db } from '../firebase/config';
import { CustomerPdfDocument } from '../types';

const DB_NAME = '3tge_solar_pdf_db';
const STORE_NAME = 'pdf_documents';
const DB_VERSION = 1;
const CHUNK_SIZE = 650000; // ~650KB per chunk to safely stay below Firestore 1MB limit

// Initialize IndexedDB
const getIndexedDB = (): Promise<IDBDatabase> => {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !window.indexedDB) {
      reject(new Error('IndexedDB not supported'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'storageKey' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
};

export const getStorageKey = (customerId: string, docId: string): string => {
  return `${customerId}_${docId}`;
};

// Save a PDF file in IndexedDB
export const savePdfToIndexedDB = async (
  customerId: string,
  docItem: CustomerPdfDocument
): Promise<void> => {
  try {
    const idb = await getIndexedDB();
    const key = getStorageKey(customerId, docItem.id);
    return new Promise((resolve, reject) => {
      const tx = idb.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.put({
        storageKey: key,
        customerId,
        docId: docItem.id,
        name: docItem.name,
        category: docItem.category,
        fileData: docItem.fileData,
        fileSize: docItem.fileSize,
        uploadedAt: docItem.uploadedAt || new Date().toISOString()
      });
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch (err) {
    console.warn('Could not save PDF to IndexedDB:', err);
  }
};

// Get a PDF file from IndexedDB
export const getPdfFromIndexedDB = async (
  customerId: string,
  docId: string
): Promise<string | null> => {
  try {
    const idb = await getIndexedDB();
    const key = getStorageKey(customerId, docId);
    return new Promise((resolve) => {
      const tx = idb.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(key);
      req.onsuccess = () => {
        if (req.result && req.result.fileData) {
          resolve(req.result.fileData);
        } else {
          resolve(null);
        }
      };
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
};

// Delete a PDF file from IndexedDB
export const deletePdfFromIndexedDB = async (
  customerId: string,
  docId: string
): Promise<void> => {
  try {
    const idb = await getIndexedDB();
    const key = getStorageKey(customerId, docId);
    return new Promise((resolve) => {
      const tx = idb.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.delete(key);
      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
    });
  } catch {
    // Ignore error
  }
};

// Save a PDF file to Firestore in dedicated chunked collection
export const savePdfToFirestore = async (
  customerId: string,
  docItem: CustomerPdfDocument
): Promise<void> => {
  if (!docItem.fileData) return;
  const storageKey = getStorageKey(customerId, docItem.id);
  const data = docItem.fileData;

  try {
    // Split into chunks if needed to guarantee no Firestore document exceeds 1MB limit
    const totalChunks = Math.ceil(data.length / CHUNK_SIZE);

    if (totalChunks <= 1) {
      await setDoc(doc(db, 'customer_pdf_files', storageKey), {
        storageKey,
        customerId,
        docId: docItem.id,
        name: docItem.name,
        category: docItem.category,
        fileSize: docItem.fileSize,
        uploadedAt: docItem.uploadedAt || new Date().toISOString(),
        totalChunks: 1,
        fileData: data
      });
    } else {
      // Store each chunk in its own Firestore document so no document exceeds the 1MB limit
      const chunkWrites: Promise<void>[] = [];
      for (let i = 0; i < totalChunks; i++) {
        const start = i * CHUNK_SIZE;
        const end = Math.min(start + CHUNK_SIZE, data.length);
        chunkWrites.push(
          setDoc(doc(db, 'customer_pdf_files', `${storageKey}__chunk_${i}`), {
            parentKey: storageKey,
            customerId,
            docId: docItem.id,
            chunkIndex: i,
            data: data.substring(start, end)
          })
        );
      }
      await Promise.all(chunkWrites);

      await setDoc(doc(db, 'customer_pdf_files', storageKey), {
        storageKey,
        customerId,
        docId: docItem.id,
        name: docItem.name,
        category: docItem.category,
        fileSize: docItem.fileSize,
        uploadedAt: docItem.uploadedAt || new Date().toISOString(),
        totalChunks,
        chunkedDocs: true
      });
    }
  } catch (err) {
    console.warn(`Could not save PDF ${docItem.name} to Firestore customer_pdf_files:`, err);
  }
};

// Load PDF fileData from all available sources (In-Memory -> IndexedDB -> Firestore)
export const resolvePdfFileData = async (
  customerId: string,
  docItem: CustomerPdfDocument
): Promise<string> => {
  // 1. If already in memory
  if (docItem.fileData && docItem.fileData.length > 50) {
    return docItem.fileData;
  }

  // 2. Check IndexedDB (instant local storage)
  const fromLocal = await getPdfFromIndexedDB(customerId, docItem.id);
  if (fromLocal) {
    return fromLocal;
  }

  // 3. Fallback to Firestore customer_pdf_files
  try {
    const storageKey = getStorageKey(customerId, docItem.id);
    const snap = await getDoc(doc(db, 'customer_pdf_files', storageKey));
    if (snap.exists()) {
      const snapData = snap.data();
      if (snapData.fileData) {
        // Cache to IndexedDB for subsequent instant loads
        savePdfToIndexedDB(customerId, { ...docItem, fileData: snapData.fileData });
        return snapData.fileData;
      }
      if (snapData.totalChunks && snapData.totalChunks > 1) {
        if (snapData.chunkedDocs === true) {
          const chunkSnaps = await Promise.all(
            Array.from({ length: snapData.totalChunks }, (_, i) =>
              getDoc(doc(db, 'customer_pdf_files', `${storageKey}__chunk_${i}`))
            )
          );
          if (chunkSnaps.every((s) => s.exists() && typeof s.data()?.data === 'string')) {
            const fullData = chunkSnaps.map((s) => s.data()!.data as string).join('');
            if (fullData) {
              savePdfToIndexedDB(customerId, { ...docItem, fileData: fullData });
              return fullData;
            }
          }
        } else {
          // Backwards-compatible fallback for legacy inline multi-chunk docs
          let fullData = '';
          for (let i = 0; i < snapData.totalChunks; i++) {
            fullData += snapData[`chunk_${i}`] || '';
          }
          if (fullData) {
            savePdfToIndexedDB(customerId, { ...docItem, fileData: fullData });
            return fullData;
          }
        }
      }
    }
  } catch (err) {
    console.warn('Error fetching PDF from Firestore:', err);
  }

  return '';
};

// Delete a PDF file from both IndexedDB and Firestore
export const removePdfFileFromStorage = async (
  customerId: string,
  docId: string
): Promise<void> => {
  await deletePdfFromIndexedDB(customerId, docId);
  try {
    const storageKey = getStorageKey(customerId, docId);
    const metaRef = doc(db, 'customer_pdf_files', storageKey);
    const metaSnap = await getDoc(metaRef);
    if (metaSnap.exists()) {
      const metaData = metaSnap.data();
      if (metaData?.chunkedDocs === true && metaData.totalChunks > 1) {
        await Promise.all(
          Array.from({ length: metaData.totalChunks }, (_, i) =>
            deleteDoc(doc(db, 'customer_pdf_files', `${storageKey}__chunk_${i}`)).catch(() => {})
          )
        );
      }
    }
    await deleteDoc(metaRef);
  } catch (err) {
    console.warn('Error deleting PDF from Firestore:', err);
  }
};

// Batch save multiple PDF files to both local cache and Cloud Firestore
export const persistCustomerPdfFiles = async (
  customerId: string,
  pdfDocs?: CustomerPdfDocument[]
): Promise<void> => {
  if (!pdfDocs || pdfDocs.length === 0) return;
  for (const docItem of pdfDocs) {
    if (docItem.fileData) {
      // 1. Save locally for instant offline preview on current device
      await savePdfToIndexedDB(customerId, docItem);
      // 2. Await upload to Firestore chunked storage so ALL users across all devices have access immediately
      try {
        await savePdfToFirestore(customerId, docItem);
      } catch (e) {
        console.warn('Error uploading PDF to shared Firestore:', e);
      }
    }
  }
};

// Prepare customer PDF documents for saving to main customer document in Firestore
// Keeps metadata clean and compact so customers document NEVER exceeds Firestore 1MB limit
export const sanitizePdfDocsForCustomerDoc = (
  pdfDocs?: CustomerPdfDocument[]
): CustomerPdfDocument[] => {
  if (!pdfDocs || pdfDocs.length === 0) return [];
  let inlineTotal = 0;
  return pdfDocs.map((docItem) => {
    // Keep only small files inline within a safe aggregate cap so the parent document
    // NEVER exceeds Firestore's 1MB limit even when many PDFs are attached.
    // Full fileData is always preserved in customer_pdf_files and IndexedDB.
    const canInline = Boolean(
      docItem.fileData &&
      docItem.fileData.length < 80000 &&
      inlineTotal + docItem.fileData.length < 350000
    );
    if (canInline && docItem.fileData) {
      inlineTotal += docItem.fileData.length;
    }
    return {
      id: docItem.id,
      name: docItem.name,
      category: docItem.category,
      fileSize: docItem.fileSize || '',
      uploadedAt: docItem.uploadedAt || new Date().toISOString(),
      fileData: canInline ? docItem.fileData : ''
    };
  });
};
