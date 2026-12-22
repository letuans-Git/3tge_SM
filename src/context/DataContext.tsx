import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import { 
  collection, 
  onSnapshot, 
  doc, 
  setDoc, 
  updateDoc, 
  deleteDoc,
  deleteField,
  getDoc,
  getDocs,
  query,
  where
} from 'firebase/firestore';
import { db } from '../firebase/config';
import { 
  seedInitialDatabaseIfEmpty, 
  seedExtendedCustomersBatch,
  purgeAllSimulatedData,
  purgeTestInventoryAndReceipts,
  INITIAL_CUSTOMERS, 
  INITIAL_INVENTORY, 
  INITIAL_CASH_TRANSACTIONS, 
  INITIAL_MAINTENANCE 
} from '../firebase/seed';
import {
  Customer,
  MaintenanceRecord,
  InventoryItem,
  InventoryTransaction,
  CashTransaction,
  NotificationLog,
  ActivityLog,
  ExpenseCategory,
  Supplier,
  GoodsReceiptNote,
  GoodsReceiptItem,
  CustomerPdfDocument,
  isGoodsReceiptPaid
} from '../types';
import { useAuth } from './AuthContext';
import { formatDateVN, generateMaintenanceCode } from '../utils/dateUtils';
import { roundVoucherTotal, roundVoucherTotalDetail } from '../utils/currencyUtils';
import { 
  persistCustomerPdfFiles, 
  sanitizePdfDocsForCustomerDoc, 
  removePdfFileFromStorage 
} from '../utils/pdfStorage';

export interface UsageCheckResult {
  isUsed: boolean;
  reasons: string[];
  details: string[];
}

interface DataContextType {
  customers: Customer[];
  inventory: InventoryItem[];
  inventoryTransactions: InventoryTransaction[];
  cashTransactions: CashTransaction[];
  maintenanceRecords: MaintenanceRecord[];
  notificationLogs: NotificationLog[];
  activityLogs: ActivityLog[];
  expenseCategories: ExpenseCategory[];
  suppliers: Supplier[];
  goodsReceipts: GoodsReceiptNote[];
  isLoading: boolean;
  isOnline: boolean;
  refreshData: () => Promise<void>;
  addCustomer: (cust: Omit<Customer, 'id' | 'customerCode' | 'createdAt' | 'updatedAt' | 'totalCapacityKW'>) => Promise<string>;
  updateCustomer: (id: string, updates: Partial<Customer>) => Promise<void>;
  disableCustomer: (id: string, reason?: string) => Promise<void>;
  restoreCustomer: (id: string) => Promise<void>;
  deleteCustomer: (id: string) => Promise<void>;
  generateNextCustomerCode: () => string;
  addMaintenanceRecord: (record: Omit<MaintenanceRecord, 'id' | 'createdAt'>) => Promise<void>;
  updateMaintenanceRecord: (id: string, updates: Partial<MaintenanceRecord>) => Promise<void>;
  deleteMaintenanceRecord: (id: string) => Promise<void>;
  
  // Danh mục Vật tư hàng hóa & Phiếu nhập kho đa mặt hàng
  addInventoryItem: (item: Omit<InventoryItem, 'id'>) => Promise<InventoryItem>;
  updateInventoryItem: (id: string, item: Partial<InventoryItem>) => Promise<void>;
  deleteInventoryItem: (id: string, force?: boolean) => Promise<{ success: boolean; error?: string }>;
  generateNextItemCode: () => string;
  checkInventoryItemUsage: (item: InventoryItem) => UsageCheckResult;
  recordInventoryTransaction: (trans: Omit<InventoryTransaction, 'id' | 'transactionCode'>) => Promise<void>;
  generateNextReceiptCode: () => string;
  recordGoodsReceipt: (receipt: Omit<GoodsReceiptNote, 'id' | 'receiptCode' | 'createdAt'> & { customReceiptCode?: string }) => Promise<GoodsReceiptNote>;
  updateGoodsReceipt: (receiptId: string, receipt: Omit<GoodsReceiptNote, 'id' | 'receiptCode' | 'createdAt' | 'createdBy'>) => Promise<GoodsReceiptNote>;
  markGoodsReceiptPaid: (receiptId: string) => Promise<{ success: boolean; error?: string }>;
  cancelGoodsReceiptPayment: (receiptId: string) => Promise<{ success: boolean; error?: string }>;
  updateGoodsReceiptPdfs: (receiptId: string, pdfDocuments: CustomerPdfDocument[]) => Promise<void>;
  deleteGoodsReceipt: (id: string) => Promise<{ success: boolean; error?: string }>;
  purgeTestInventoryAndReceipts: () => Promise<{ success: boolean; deletedCount?: number; error?: string }>;
  
  // Danh mục Chi phí
  addExpenseCategory: (cat: Omit<ExpenseCategory, 'id' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  updateExpenseCategory: (id: string, updates: Partial<ExpenseCategory>) => Promise<void>;
  deleteExpenseCategory: (id: string) => Promise<{ success: boolean; error?: string }>;
  generateNextExpenseCategoryCode: () => string;
  checkExpenseCategoryUsage: (cat: ExpenseCategory) => UsageCheckResult;
  
  // Danh mục Nhà cung cấp
  addSupplier: (sup: Omit<Supplier, 'id' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  updateSupplier: (id: string, updates: Partial<Supplier>) => Promise<void>;
  deleteSupplier: (id: string) => Promise<{ success: boolean; error?: string }>;
  generateNextSupplierCode: () => string;
  checkSupplierUsage: (sup: Supplier) => UsageCheckResult;

  // Thu chi quỹ
  addCashTransaction: (trans: Omit<CashTransaction, 'id' | 'code' | 'createdAt'>) => Promise<void>;
  deleteCashTransaction: (id: string) => Promise<void>;
  
  sendMaintenanceNotification: (
    customer: Customer,
    channels: Array<'Email' | 'Zalo OA' | 'Telegram Bot' | 'Push Notification'>
  ) => Promise<{ success: boolean; results: { channel: string; success: boolean; message: string }[] }>;
  logActivity: (action: string, detail: string) => void;
  seedDemoCustomersBatch: () => Promise<boolean>;
}

const DataContext = createContext<DataContextType | undefined>(undefined);

export const DataProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { currentUser, hasPermission } = useAuth();
  // Start with empty arrays to guarantee only live data from Firestore database is displayed
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [inventoryTransactions, setInventoryTransactions] = useState<InventoryTransaction[]>([]);
  const [cashTransactions, setCashTransactions] = useState<CashTransaction[]>([]);
  const [maintenanceRecords, setMaintenanceRecords] = useState<MaintenanceRecord[]>([]);
  const [notificationLogs, setNotificationLogs] = useState<NotificationLog[]>([]);
  const [activityLogs, setActivityLogs] = useState<ActivityLog[]>([]);
  const [expenseCategories, setExpenseCategories] = useState<ExpenseCategory[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [goodsReceipts, setGoodsReceipts] = useState<GoodsReceiptNote[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isOnline, setIsOnline] = useState(true);

  // Guard against duplicate maintenance ticket creations
  const pendingMaintenanceRef = React.useRef<Set<string>>(new Set());
  // Guard against double-clicking payment/edit on the same goods receipt
  const pendingPayReceiptIdsRef = React.useRef<Set<string>>(new Set());

  // Track legacy Firestore documents still containing the removed invoiceNumber field
  const [legacyInvoiceReceiptIds, setLegacyInvoiceReceiptIds] = useState<string[]>([]);
  const [legacyInvoiceTransIds, setLegacyInvoiceTransIds] = useState<string[]>([]);
  const cleanedLegacyInvoiceKeysRef = useRef<Set<string>>(new Set());

  // Explicit fetch function to guarantee fresh retrieval directly from Firestore
  const refreshData = async () => {
    try {
      const [custSnap, invSnap, invTransSnap, cashSnap, maintSnap, notifSnap, expCatSnap, supSnap, receiptSnap] = await Promise.all([
        getDocs(collection(db, 'customers')),
        getDocs(collection(db, 'inventory')),
        getDocs(collection(db, 'inventoryTransactions')),
        getDocs(collection(db, 'cashTransactions')),
        getDocs(collection(db, 'maintenanceRecords')),
        getDocs(collection(db, 'notificationLogs')),
        getDocs(collection(db, 'expenseCategories')),
        getDocs(collection(db, 'suppliers')),
        getDocs(collection(db, 'goodsReceipts'))
      ]);

      const custList: Customer[] = [];
      custSnap.forEach((d) => custList.push({ ...d.data(), id: d.id } as Customer));
      custList.sort((a, b) => {
        const tA = a.handoverDate ? new Date(a.handoverDate).getTime() : 0;
        const tB = b.handoverDate ? new Date(b.handoverDate).getTime() : 0;
        if (tB !== tA) return tB - tA;
        return (b.customerCode || '').localeCompare(a.customerCode || '');
      });
      setCustomers(custList);

      const invList: InventoryItem[] = [];
      invSnap.forEach((d) => invList.push({ ...d.data(), id: d.id } as InventoryItem));
      setInventory(invList.sort((a, b) => (a.code || '').localeCompare(b.code || '')));

      const invTransList: InventoryTransaction[] = [];
      invTransSnap.forEach((d) => {
        const raw = d.data() as Record<string, any>;
        const { invoiceNumber: _removed, ...rest } = raw;
        invTransList.push({ ...rest, id: d.id } as InventoryTransaction);
      });
      setInventoryTransactions(invTransList.sort((a, b) => (b.date || '').localeCompare(a.date || '')));

      const cashList: CashTransaction[] = [];
      cashSnap.forEach((d) => cashList.push({ ...d.data(), id: d.id } as CashTransaction));
      setCashTransactions(cashList.sort((a, b) => (b.date || '').localeCompare(a.date || '')));

      const maintList: MaintenanceRecord[] = [];
      maintSnap.forEach((d) => maintList.push({ ...d.data(), id: d.id } as MaintenanceRecord));
      setMaintenanceRecords(maintList.sort((a, b) => (b.maintenanceDate || '').localeCompare(a.maintenanceDate || '')));

      const notifList: NotificationLog[] = [];
      notifSnap.forEach((d) => notifList.push({ ...d.data(), id: d.id } as NotificationLog));
      setNotificationLogs(notifList.sort((a, b) => (b.sentAt || '').localeCompare(a.sentAt || '')));

      const expCatList: ExpenseCategory[] = [];
      expCatSnap.forEach((d) => expCatList.push({ ...d.data(), id: d.id } as ExpenseCategory));
      setExpenseCategories(expCatList.sort((a, b) => (a.code || '').localeCompare(b.code || '')));

      const supList: Supplier[] = [];
      supSnap.forEach((d) => supList.push({ ...d.data(), id: d.id } as Supplier));
      setSuppliers(supList.sort((a, b) => (a.code || '').localeCompare(b.code || '')));

      const receiptList: GoodsReceiptNote[] = [];
      receiptSnap.forEach((d) => {
        const raw = d.data() as Record<string, any>;
        const { invoiceNumber: _removed, ...rest } = raw;
        receiptList.push({ ...rest, id: d.id } as GoodsReceiptNote);
      });
      setGoodsReceipts(receiptList.sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.createdAt || '').localeCompare(a.createdAt || '')));

      setIsOnline(true);
    } catch (err) {
      console.warn('Direct refresh from Firestore:', err);
    }
  };

  // Initial boot and real-time database listeners
  useEffect(() => {
    seedInitialDatabaseIfEmpty();

    // Listen to customers in real time
    const unsubCust = onSnapshot(collection(db, 'customers'), (snapshot) => {
      const list: Customer[] = [];
      snapshot.forEach((d) => list.push({ ...d.data(), id: d.id } as Customer));
      list.sort((a, b) => {
        const tA = a.handoverDate ? new Date(a.handoverDate).getTime() : 0;
        const tB = b.handoverDate ? new Date(b.handoverDate).getTime() : 0;
        if (tB !== tA) return tB - tA;
        return (b.customerCode || '').localeCompare(a.customerCode || '');
      });
      setCustomers(list);
      setIsLoading(false);
      setIsOnline(true);
    }, (error) => {
      console.warn('Firestore live sync note:', error);
      setIsLoading(false);
      setIsOnline(false);
    });

    // Listen to inventory in real time
    const unsubInv = onSnapshot(collection(db, 'inventory'), (snapshot) => {
      const list: InventoryItem[] = [];
      snapshot.forEach((d) => list.push({ ...d.data(), id: d.id } as InventoryItem));
      setInventory(list.sort((a, b) => (a.code || '').localeCompare(b.code || '')));
    }, (error) => {
      console.warn('Inventory live sync note:', error);
    });

    // Listen to inventory transactions in real time
    const unsubInvTrans = onSnapshot(collection(db, 'inventoryTransactions'), (snapshot) => {
      const list: InventoryTransaction[] = [];
      const legacyIds: string[] = [];
      snapshot.forEach((d) => {
        const raw = d.data() as Record<string, any>;
        if (Object.prototype.hasOwnProperty.call(raw, 'invoiceNumber')) {
          legacyIds.push(d.id);
        }
        const { invoiceNumber: _removed, ...rest } = raw;
        list.push({ ...rest, id: d.id } as InventoryTransaction);
      });
      if (legacyIds.length > 0) {
        setLegacyInvoiceTransIds(legacyIds);
      }
      setInventoryTransactions(list.sort((a, b) => (b.date || '').localeCompare(a.date || '')));
    }, () => {});

    // Listen to cash transactions in real time
    const unsubCash = onSnapshot(collection(db, 'cashTransactions'), (snapshot) => {
      const list: CashTransaction[] = [];
      snapshot.forEach((d) => list.push({ ...d.data(), id: d.id } as CashTransaction));
      setCashTransactions(list.sort((a, b) => (b.date || '').localeCompare(a.date || '')));
    }, () => {});

    // Listen to maintenance records in real time with strict deduplication
    const unsubMaint = onSnapshot(collection(db, 'maintenanceRecords'), (snapshot) => {
      const map = new Map<string, MaintenanceRecord>();
      snapshot.forEach((d) => {
        const item = { ...d.data(), id: d.id } as MaintenanceRecord;
        if (!map.has(item.id)) {
          map.set(item.id, item);
        }
      });
      const list = Array.from(map.values());

      // Auto-validate and synchronize maintenance code to match creation date formula (BD + ddMMyyyy - xx)
      list.forEach((rec) => {
        if (rec.createdAt) {
          const cDate = new Date(rec.createdAt);
          if (!isNaN(cDate.getTime())) {
            const dayStr = String(cDate.getDate()).padStart(2, '0');
            const monthStr = String(cDate.getMonth() + 1).padStart(2, '0');
            const yearStr = String(cDate.getFullYear());
            const expectedPrefix = `BD${dayStr}${monthStr}${yearStr}-`;

            // If the code is missing, old format (BD-YYYYMM), or didn't match the creation date:
            if (!rec.maintenanceCode || !rec.maintenanceCode.startsWith(expectedPrefix)) {
              const correctedCode = generateMaintenanceCode(cDate, list.filter(other => other.id !== rec.id));
              rec.maintenanceCode = correctedCode;
              // Synchronize back to Firestore
              try {
                updateDoc(doc(db, 'maintenanceRecords', rec.id), { maintenanceCode: correctedCode });
              } catch (e) {
                console.warn('Auto-sync maintenanceCode failed:', e);
              }
            }
          }
        }
      });

      setMaintenanceRecords(list.sort((a, b) => (b.maintenanceDate || '').localeCompare(a.maintenanceDate || '')));
    }, () => {});

    // Listen to notification logs in real time
    const unsubNotif = onSnapshot(collection(db, 'notificationLogs'), (snapshot) => {
      const list: NotificationLog[] = [];
      snapshot.forEach((d) => list.push({ ...d.data(), id: d.id } as NotificationLog));
      setNotificationLogs(list.sort((a, b) => (b.sentAt || '').localeCompare(a.sentAt || '')));
    }, () => {});

    // Listen to expense categories in real time
    const unsubExpCat = onSnapshot(collection(db, 'expenseCategories'), (snapshot) => {
      const list: ExpenseCategory[] = [];
      snapshot.forEach((d) => list.push({ ...d.data(), id: d.id } as ExpenseCategory));
      setExpenseCategories(list.sort((a, b) => (a.code || '').localeCompare(b.code || '')));
    }, () => {});

    // Listen to suppliers in real time
    const unsubSup = onSnapshot(collection(db, 'suppliers'), (snapshot) => {
      const list: Supplier[] = [];
      snapshot.forEach((d) => list.push({ ...d.data(), id: d.id } as Supplier));
      setSuppliers(list.sort((a, b) => (a.code || '').localeCompare(b.code || '')));
    }, () => {});

    // Listen to goods receipts in real time
    const unsubReceipt = onSnapshot(collection(db, 'goodsReceipts'), (snapshot) => {
      const list: GoodsReceiptNote[] = [];
      const legacyIds: string[] = [];
      snapshot.forEach((d) => {
        const raw = d.data() as Record<string, any>;
        if (Object.prototype.hasOwnProperty.call(raw, 'invoiceNumber')) {
          legacyIds.push(d.id);
        }
        const { invoiceNumber: _removed, ...rest } = raw;
        list.push({ ...rest, id: d.id } as GoodsReceiptNote);
      });
      if (legacyIds.length > 0) {
        setLegacyInvoiceReceiptIds(legacyIds);
      }
      setGoodsReceipts(list.sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.createdAt || '').localeCompare(a.createdAt || '')));
    }, () => {});

    return () => {
      unsubCust();
      unsubInv();
      unsubInvTrans();
      unsubCash();
      unsubMaint();
      unsubNotif();
      unsubExpCat();
      unsubSup();
      unsubReceipt();
    };
  }, []);

  // Remove obsolete invoiceNumber field from existing Firestore records once an authorized user loads the app
  useEffect(() => {
    if (!currentUser || (currentUser.role !== 'admin' && !hasPermission('inventory_import'))) return;
    const targets: Array<{ col: 'goodsReceipts' | 'inventoryTransactions'; id: string }> = [];
    for (const id of legacyInvoiceReceiptIds) {
      const key = `goodsReceipts:${id}`;
      if (!cleanedLegacyInvoiceKeysRef.current.has(key)) {
        cleanedLegacyInvoiceKeysRef.current.add(key);
        targets.push({ col: 'goodsReceipts', id });
      }
    }
    for (const id of legacyInvoiceTransIds) {
      const key = `inventoryTransactions:${id}`;
      if (!cleanedLegacyInvoiceKeysRef.current.has(key)) {
        cleanedLegacyInvoiceKeysRef.current.add(key);
        targets.push({ col: 'inventoryTransactions', id });
      }
    }
    if (targets.length === 0) return;

    Promise.all(
      targets.map(({ col, id }) =>
        updateDoc(doc(db, col, id), { invoiceNumber: deleteField() }).catch((err) => {
          cleanedLegacyInvoiceKeysRef.current.delete(`${col}:${id}`);
          console.warn(`Could not remove legacy invoiceNumber from ${col}/${id}:`, err);
        })
      )
    ).finally(() => {
      setLegacyInvoiceReceiptIds([]);
      setLegacyInvoiceTransIds([]);
    });
  }, [currentUser?.id, currentUser?.role, legacyInvoiceReceiptIds, legacyInvoiceTransIds]);

  const logActivity = (action: string, detail: string) => {
    if (!currentUser) return;
    const newLog: ActivityLog = {
      id: `act_${Date.now()}`,
      userId: currentUser.id,
      userName: currentUser.fullName || currentUser.username,
      userRole: currentUser.role,
      action,
      detail,
      timestamp: new Date().toISOString()
    };
    setActivityLogs(prev => [newLog, ...prev.slice(0, 99)]);
  };

  // Generate KH000001, KH000002...
  const generateNextCustomerCode = (): string => {
    let maxNum = 0;
    customers.forEach((c) => {
      if (c.customerCode && c.customerCode.startsWith('KH')) {
        const numPart = parseInt(c.customerCode.replace('KH', ''), 10);
        if (!isNaN(numPart) && numPart > maxNum) {
          maxNum = numPart;
        }
      }
    });
    const nextNum = maxNum + 1;
    return `KH${String(nextNum).padStart(6, '0')}`;
  };

  const addCustomer = async (custData: Omit<Customer, 'id' | 'customerCode' | 'createdAt' | 'updatedAt' | 'totalCapacityKW'>): Promise<string> => {
    if (!hasPermission('customer_create')) {
      throw new Error('Bạn không có quyền thêm khách hàng mới!');
    }
    const code = generateNextCustomerCode();
    const id = `cust_${Date.now()}`;
    const inverterKW = (custData.inverters || []).reduce((acc, curr) => acc + (Number(curr.capacityKW) || 0), 0);
    const windKW = (custData.windTurbines || []).reduce((acc, curr) => acc + (Number(curr.capacityKW) || 0), 0);
    const totalKW = inverterKW + windKW;
    const now = new Date().toISOString();

    // 1. Persist full PDF files to IndexedDB & customer_pdf_files collection
    if (custData.pdfDocuments && custData.pdfDocuments.length > 0) {
      try {
        await persistCustomerPdfFiles(id, custData.pdfDocuments);
      } catch (e) {
        console.warn('PDF persist error:', e);
      }
    }

    const sanitizedPdfs = sanitizePdfDocsForCustomerDoc(custData.pdfDocuments);

    const newCustomer: Customer = {
      ...custData,
      id,
      customerCode: code,
      totalCapacityKW: totalKW,
      pdfDocuments: sanitizedPdfs,
      createdAt: now,
      updatedAt: now
    };

    // 2. Immediately update in-memory state with full pdfDocuments so user can view/download instantly
    setCustomers(prev => [{
      ...newCustomer,
      pdfDocuments: custData.pdfDocuments || []
    }, ...prev]);

    // 3. Persist to Firestore with sanitized payload so document NEVER exceeds 1MB limit
    try {
      await setDoc(doc(db, 'customers', id), newCustomer);
    } catch (e) {
      console.warn('Saved in offline/local state:', e);
    }

    logActivity('Thêm khách hàng mới', `Tạo khách hàng ${code} - ${newCustomer.customerName}`);
    return code;
  };

  const updateCustomer = async (id: string, updates: Partial<Customer>) => {
    if (!hasPermission('customer_edit')) {
      throw new Error('Bạn không có quyền chỉnh sửa thông tin khách hàng!');
    }
    const now = new Date().toISOString();
    let totalKW: number | undefined = undefined;
    if (updates.inverters || updates.windTurbines) {
      const current = customers.find(c => c.id === id || c.customerCode === id);
      const invs = updates.inverters !== undefined ? updates.inverters : (current?.inverters || []);
      const winds = updates.windTurbines !== undefined ? updates.windTurbines : (current?.windTurbines || []);
      const invKW = invs.reduce((acc, curr) => acc + (Number(curr.capacityKW) || 0), 0);
      const windKW = winds.reduce((acc, curr) => acc + (Number(curr.capacityKW) || 0), 0);
      totalKW = invKW + windKW;
    }

    const matched = customers.find(c => c.id === id || c.customerCode === id);
    const targetDocId = matched?.id || id;

    // 1. If pdfDocuments are present, persist full files to IndexedDB & Firestore chunked storage
    if (updates.pdfDocuments && updates.pdfDocuments.length > 0) {
      try {
        await persistCustomerPdfFiles(targetDocId, updates.pdfDocuments);
      } catch (e) {
        console.warn('PDF persist error:', e);
      }
    }

    // 2. Optimistically update local state immediately so user sees changes and can view full PDFs instantly
    setCustomers(prev => prev.map(c => {
      if (c.id === id || c.customerCode === id) {
        return {
          ...c,
          ...updates,
          ...(totalKW !== undefined ? { totalCapacityKW: totalKW } : {}),
          updatedAt: now
        };
      }
      return c;
    }));

    // 3. Persist to Firestore with sanitized PDF docs so customer doc never exceeds 1MB limit
    try {
      const docRef = doc(db, 'customers', targetDocId);
      
      const firestoreUpdates = {
        ...updates,
        ...(updates.pdfDocuments !== undefined ? {
          pdfDocuments: sanitizePdfDocsForCustomerDoc(updates.pdfDocuments)
        } : {}),
        ...(totalKW !== undefined ? { totalCapacityKW: totalKW } : {}),
        updatedAt: now
      };

      await updateDoc(docRef, firestoreUpdates);
    } catch (e) {
      console.warn('Updated in local state:', e);
    }

    logActivity('Cập nhật khách hàng', `Chỉnh sửa thông tin hồ sơ ID ${id}`);
  };

  const disableCustomer = async (id: string, reason?: string) => {
    if (!hasPermission('customer_disable')) {
      throw new Error('Bạn không có quyền vô hiệu hóa khách hàng!');
    }
    const target = customers.find(c => c.id === id);
    const now = new Date().toISOString();
    const updates = {
      isDisabled: true,
      disabledAt: now,
      disabledReason: reason || 'Người dùng thao tác vô hiệu hóa hồ sơ',
      updatedAt: now
    };

    try {
      await updateDoc(doc(db, 'customers', id), updates);
    } catch (e) {
      console.warn('Updated in local state:', e);
    }

    if (target) {
      logActivity('Vô hiệu hóa khách hàng', `Vô hiệu hóa hồ sơ ${target.customerCode} - ${target.customerName}${reason ? ` (Lý do: ${reason})` : ''}`);
    }
  };

  const restoreCustomer = async (id: string) => {
    if (!hasPermission('customer_disable')) {
      throw new Error('Bạn không có quyền khôi phục khách hàng!');
    }
    const target = customers.find(c => c.id === id);
    const now = new Date().toISOString();
    const updates = {
      isDisabled: false,
      disabledAt: '',
      disabledReason: '',
      updatedAt: now
    };

    try {
      await updateDoc(doc(db, 'customers', id), updates);
    } catch (e) {
      console.warn('Restored in local state:', e);
    }

    if (target) {
      logActivity('Khôi phục khách hàng', `Kích hoạt lại hồ sơ ${target.customerCode} - ${target.customerName}`);
    }
  };

  const deleteCustomer = async (id: string) => {
    if (!hasPermission('customer_delete')) {
      throw new Error('Bạn không có quyền xóa khách hàng!');
    }
    const target = customers.find(c => c.id === id);
    if (!target) return;

    // Enforce: only allow deletion if customer has already been disabled
    if (!target.isDisabled) {
      throw new Error('Chỉ được phép xóa khách hàng sau khi đã vô hiệu hóa hồ sơ!');
    }

    try {
      await deleteDoc(doc(db, 'customers', id));
    } catch (e) {
      console.warn('Deleted locally:', e);
    }

    logActivity('Xóa vĩnh viễn khách hàng', `Xóa vĩnh viễn hồ sơ đã vô hiệu hóa ${target.customerCode} - ${target.customerName}`);
  };

  // Add Maintenance Record & Automatically Add 180 Days to Next Maintenance Date for matching customerCode
  const addMaintenanceRecord = async (recordData: Omit<MaintenanceRecord, 'id' | 'createdAt'>) => {
    if (!hasPermission('maintenance_record_create')) return;
    const id = `maint_${Date.now()}`;
    const now = new Date().toISOString();

    // Ensure maintenance code strictly adheres to the ticket creation date formula (ngày tạo phiếu)
    const creationDate = new Date();
    const cDay = String(creationDate.getDate()).padStart(2, '0');
    const cMonth = String(creationDate.getMonth() + 1).padStart(2, '0');
    const cYear = String(creationDate.getFullYear());
    const expectedPrefix = `BD${cDay}${cMonth}${cYear}-`;

    const finalCode = (recordData.maintenanceCode && recordData.maintenanceCode.startsWith(expectedPrefix))
      ? recordData.maintenanceCode
      : generateMaintenanceCode(creationDate, maintenanceRecords);

    // Lock guard to strictly prevent double submission creating 2 identical records
    const lockKey = `${recordData.customerCode || recordData.customerId}_${recordData.maintenanceDate || ''}_${finalCode}`;
    if (pendingMaintenanceRef.current.has(lockKey)) {
      console.warn('Prevented duplicate maintenance creation for lock:', lockKey);
      return;
    }
    pendingMaintenanceRef.current.add(lockKey);
    setTimeout(() => {
      pendingMaintenanceRef.current.delete(lockKey);
    }, 3000);

    // Find the exact matching customer by customerCode or customerId
    const targetCustomer = customers.find(c => 
      (recordData.customerCode && c.customerCode === recordData.customerCode) ||
      (recordData.customerId && c.id === recordData.customerId) ||
      (recordData.customerId && c.customerCode === recordData.customerId)
    );

    // Calculate new maintenance date: old date + 180 days
    // Base date ("ngày cũ"): prioritize maintenanceDate from the ticket or customer's current nextMaintenanceDate
    const oldDateStr = recordData.maintenanceDate || targetCustomer?.nextMaintenanceDate || new Date().toISOString().split('T')[0];
    const baseDate = new Date(oldDateStr);
    const next180Date = new Date(baseDate);
    next180Date.setDate(next180Date.getDate() + 180);
    const nextFormatted = next180Date.toISOString().split('T')[0];

    const originalDueDate = recordData.scheduledDueDate || targetCustomer?.nextMaintenanceDate;
    const fullRecord: MaintenanceRecord = {
      ...recordData,
      id,
      maintenanceCode: finalCode,
      customerCode: targetCustomer?.customerCode || recordData.customerCode,
      customerId: targetCustomer?.id || recordData.customerId,
      customerName: targetCustomer?.customerName || recordData.customerName,
      ...(originalDueDate ? { scheduledDueDate: originalDueDate } : {}),
      nextScheduledDate: recordData.nextScheduledDate || nextFormatted,
      createdAt: now
    };

    // 1. Save maintenance record to Firestore
    try {
      await setDoc(doc(db, 'maintenanceRecords', id), fullRecord);
    } catch (e) {
      console.warn('Maintenance saved locally:', e);
    }

    // 2. Optimistically update maintenance records in React state with strict deduplication
    setMaintenanceRecords(prev => {
      if (prev.some(r => r.id === fullRecord.id || (r.maintenanceCode && r.maintenanceCode === fullRecord.maintenanceCode))) {
        return prev;
      }
      return [fullRecord, ...prev];
    });

    // 3. Immediately update the customer with new maintenance date (+180 days) matching exact customerCode
    const effectiveCode = targetCustomer?.customerCode || recordData.customerCode;
    const effectiveId = targetCustomer?.id || recordData.customerId;

    if (effectiveCode || effectiveId) {
      // Optimistically update customers in local state immediately so all views reflect the new date
      setCustomers(prev => prev.map(c => {
        if ((effectiveCode && c.customerCode === effectiveCode) || (effectiveId && c.id === effectiveId)) {
          return {
            ...c,
            nextMaintenanceDate: nextFormatted,
            status: 'Hoạt động tốt',
            updatedAt: now
          };
        }
        return c;
      }));

      // Persist customer update to Firestore
      try {
        if (effectiveId) {
          await updateDoc(doc(db, 'customers', effectiveId), {
            nextMaintenanceDate: nextFormatted,
            status: 'Hoạt động tốt',
            updatedAt: now
          });
        }
      } catch (err) {
        console.warn('Direct doc update error, falling back to query by customerCode:', err);
      }

      // Ensure Firestore update by customerCode query as well
      if (effectiveCode) {
        try {
          const q = query(collection(db, 'customers'), where('customerCode', '==', effectiveCode));
          const snap = await getDocs(q);
          snap.forEach(async (d) => {
            if (d.id !== effectiveId) {
              await updateDoc(doc(db, 'customers', d.id), {
                nextMaintenanceDate: nextFormatted,
                status: 'Hoạt động tốt',
                updatedAt: now
              });
            }
          });
        } catch (codeErr) {
          console.warn('Query update by customerCode error:', codeErr);
        }
      }
    }

    logActivity('Lập phiếu bảo dưỡng', `Phiếu ${finalCode} cho KH ${effectiveCode} - ${recordData.customerName} (Cập nhật ngày bảo dưỡng mới +180 ngày: ${nextFormatted})`);
  };

  const updateMaintenanceRecord = async (id: string, updates: Partial<MaintenanceRecord>) => {
    if (!hasPermission('maintenance_record_edit')) return;
    let nextFormatted = updates.nextScheduledDate;
    if (updates.maintenanceDate && !updates.nextScheduledDate) {
      const baseDate = new Date(updates.maintenanceDate);
      const next180Date = new Date(baseDate);
      next180Date.setDate(next180Date.getDate() + 180);
      nextFormatted = next180Date.toISOString().split('T')[0];
    }

    const payload = {
      ...updates,
      ...(nextFormatted ? { nextScheduledDate: nextFormatted } : {})
    };

    try {
      const docRef = doc(db, 'maintenanceRecords', id);
      await updateDoc(docRef, payload);
    } catch (e) {
      console.warn('Updated maintenance locally:', e);
    }

    const current = maintenanceRecords.find(r => r.id === id);
    if (current?.customerId && nextFormatted) {
      const matched = customers.find(c => c.id === current.customerId || c.customerCode === current.customerId);
      const targetDocId = matched?.id || current.customerId;
      const now = new Date().toISOString();
      setCustomers(prev => prev.map(c =>
        c.id === targetDocId || c.customerCode === current.customerId
          ? { ...c, nextMaintenanceDate: nextFormatted, updatedAt: now }
          : c
      ));
      try {
        await updateDoc(doc(db, 'customers', targetDocId), {
          nextMaintenanceDate: nextFormatted,
          updatedAt: now
        });
      } catch (e) {
        console.warn('Updated customer nextMaintenanceDate locally:', e);
      }
    }

    logActivity('Cập nhật phiếu bảo dưỡng', `Chỉnh sửa phiếu ${updates.maintenanceCode || current?.maintenanceCode || id}`);
  };

  const deleteMaintenanceRecord = async (id: string) => {
    if (!hasPermission('maintenance_record_delete')) return;
    const target = maintenanceRecords.find(r => r.id === id);
    if (!target) return;

    // Calculate rolled-back date: nextScheduledDate - 180 days
    let rolledBackDate: string;
    if (target.nextScheduledDate) {
      const d = new Date(target.nextScheduledDate);
      d.setDate(d.getDate() - 180);
      rolledBackDate = d.toISOString().split('T')[0];
    } else if (target.maintenanceDate) {
      rolledBackDate = target.maintenanceDate;
    } else {
      rolledBackDate = new Date().toISOString().split('T')[0];
    }

    // 1. Delete document from Firestore maintenanceRecords collection
    try {
      await deleteDoc(doc(db, 'maintenanceRecords', id));
    } catch (e) {
      console.warn('Deleted maintenance locally:', e);
    }

    // 2. Optimistically update local maintenanceRecords
    setMaintenanceRecords(prev => prev.filter(r => r.id !== id));

    // 3. Find customer by customerCode or customerId
    const targetCustomer = customers.find(c => 
      (target.customerCode && c.customerCode === target.customerCode) ||
      (target.customerId && c.id === target.customerId) ||
      (target.customerId && c.customerCode === target.customerId)
    );

    const effectiveCode = targetCustomer?.customerCode || target.customerCode;
    const effectiveId = targetCustomer?.id || target.customerId;
    const now = new Date().toISOString();

    if (effectiveCode || effectiveId) {
      // Optimistically update customers in React state immediately
      setCustomers(prev => prev.map(c => {
        if ((effectiveCode && c.customerCode === effectiveCode) || (effectiveId && c.id === effectiveId)) {
          return {
            ...c,
            nextMaintenanceDate: rolledBackDate,
            updatedAt: now
          };
        }
        return c;
      }));

      // Persist rolled-back maintenance date to Firestore
      try {
        if (effectiveId) {
          await updateDoc(doc(db, 'customers', effectiveId), {
            nextMaintenanceDate: rolledBackDate,
            updatedAt: now
          });
        }
      } catch (err) {
        console.warn('Direct customer update error on maintenance deletion:', err);
      }

      // Ensure update by customerCode query as well
      if (effectiveCode) {
        try {
          const q = query(collection(db, 'customers'), where('customerCode', '==', effectiveCode));
          const snap = await getDocs(q);
          snap.forEach(async (d) => {
            if (d.id !== effectiveId) {
              await updateDoc(doc(db, 'customers', d.id), {
                nextMaintenanceDate: rolledBackDate,
                updatedAt: now
              });
            }
          });
        } catch (codeErr) {
          console.warn('Query update by customerCode error on maintenance deletion:', codeErr);
        }
      }
    }

    logActivity('Xóa phiếu bảo dưỡng', `Xóa phiếu bảo dưỡng ${target.maintenanceCode || id} cho KH ${effectiveCode} (Tự động cập nhật lại ngày bảo dưỡng -180 ngày: ${rolledBackDate})`);
  };

  // --- DANH MỤC VẬT TƯ HÀNG HÓA ---
  const generateNextItemCode = (): string => {
    const nums = inventory.map(item => {
      const match = item.code?.match(/(\d+)/);
      return match ? parseInt(match[1], 10) : 0;
    });
    const maxNum = nums.length > 0 ? Math.max(0, ...nums) : 0;
    const nextNum = maxNum + 1;
    return `VT${nextNum.toString().padStart(4, '0')}`;
  };

  const checkInventoryItemUsage = (item: InventoryItem): UsageCheckResult => {
    const reasons: string[] = [];
    const details: string[] = [];

    // 1. Kiểm tra phát sinh giao dịch nhập / xuất kho
    const relatedTrans = inventoryTransactions.filter(
      t => t.itemId === item.id || t.itemCode === item.code || (t.itemName && t.itemName.toLowerCase() === item.name.toLowerCase())
    );
    if (relatedTrans.length > 0) {
      const recent = relatedTrans[0];
      reasons.push(`Đã phát sinh ${relatedTrans.length} giao dịch Nhập / Xuất kho`);
      details.push(`Giao dịch gần nhất: Phiếu ${recent.transactionCode} (${recent.type === 'IN' ? 'Nhập kho' : 'Xuất kho'}) ngày ${recent.date || 'N/A'}`);
    }

    // 2. Kiểm tra số lượng tồn kho thực tế
    if (item.stockQuantity > 0) {
      reasons.push(`Hiện đang có số lượng tồn kho thực tế: ${item.stockQuantity} ${item.unit}`);
      details.push(`Tổng giá trị tồn: ${(item.stockQuantity * item.unitPrice).toLocaleString('vi-VN')} đ`);
    }

    // 3. Kiểm tra liên kết trong hồ sơ công trình khách hàng (khớp đúng mã serial / thiết bị)
    const relatedCusts = customers.filter(c => {
      const hasInv = c.inverters?.some(i => i.serialNumber === item.code);
      const hasBat = c.batteries?.some(b => b.serialNumber === item.code);
      return hasInv || hasBat;
    });
    if (relatedCusts.length > 0) {
      reasons.push(`Đang được gắn với thiết bị tại ${relatedCusts.length} trạm khách hàng`);
      details.push(`Khách hàng: ${relatedCusts[0].customerCode} - ${relatedCusts[0].customerName}`);
    }

    return {
      isUsed: reasons.length > 0,
      reasons,
      details
    };
  };

  const addInventoryItem = async (item: Omit<InventoryItem, 'id'>): Promise<InventoryItem> => {
    if (!hasPermission('catalog_item_manage') && !hasPermission('inventory_item_create')) {
      throw new Error('Bạn không có quyền thêm vật tư!');
    }
    const id = `item_${Date.now()}`;
    const newItem: InventoryItem = { ...item, id };
    const cleanItem = Object.fromEntries(
      Object.entries(newItem).filter(([, v]) => v !== undefined)
    ) as InventoryItem;
    try {
      await setDoc(doc(db, 'inventory', id), cleanItem);
    } catch (e) {
      console.warn('Item stored locally:', e);
    }
    setInventory(prev => {
      const exists = prev.some(i => i.id === id);
      if (exists) return prev;
      return [cleanItem, ...prev].sort((a, b) => (a.code || '').localeCompare(b.code || ''));
    });
    logActivity('Thêm danh mục vật tư', `Tạo vật tư [${item.code}] ${item.name}`);
    return cleanItem;
  };

  const updateInventoryItem = async (id: string, updates: Partial<InventoryItem>) => {
    if (!hasPermission('catalog_item_manage') && !hasPermission('inventory_item_edit')) {
      throw new Error('Bạn không có quyền sửa vật tư!');
    }
    try {
      await updateDoc(doc(db, 'inventory', id), updates);
    } catch (e) {
      console.warn('Item updated locally:', e);
    }
    setInventory(prev => prev.map(i => i.id === id ? { ...i, ...updates } : i));
    logActivity('Cập nhật vật tư', `Cập nhật thông tin vật tư ${id}`);
  };

  const deleteInventoryItem = async (id: string, force: boolean = false): Promise<{ success: boolean; error?: string }> => {
    if (!hasPermission('catalog_item_manage')) {
      return { success: false, error: 'Bạn không có quyền xóa vật tư!' };
    }
    const target = inventory.find(i => i.id === id);
    if (!target) return { success: false, error: 'Không tìm thấy vật tư' };

    const usage = checkInventoryItemUsage(target);
    if (usage.isUsed && !force) {
      return {
        success: false,
        error: `Không thể xóa vật tư '${target.code} - ${target.name}' vì: ${usage.reasons.join(', ')}`
      };
    }

    try {
      await deleteDoc(doc(db, 'inventory', id));
      setInventory(prev => prev.filter(i => i.id !== id));
      logActivity('Xóa vật tư', `Xóa vật tư [${target.code}] ${target.name}`);
      return { success: true };
    } catch (e: any) {
      return { success: false, error: e.message || 'Lỗi khi xóa khỏi cơ sở dữ liệu' };
    }
  };

  // --- DANH MỤC CHI PHÍ ---
  const generateNextExpenseCategoryCode = (): string => {
    const nums = expenseCategories.map(c => {
      const match = c.code?.match(/(\d+)/);
      return match ? parseInt(match[1], 10) : 0;
    });
    const maxNum = nums.length > 0 ? Math.max(0, ...nums) : 0;
    const nextNum = maxNum + 1;
    return `CP${nextNum.toString().padStart(4, '0')}`;
  };

  const checkExpenseCategoryUsage = (cat: ExpenseCategory): UsageCheckResult => {
    const reasons: string[] = [];
    const details: string[] = [];

    // Kiểm tra đã hạch toán trong phiếu chi / sổ quỹ
    const relatedCash = cashTransactions.filter(
      t => t.type === 'CHI' && (t.category === cat.name || t.category === cat.code || (t.notes && t.notes.includes(cat.name)))
    );

    if (relatedCash.length > 0) {
      const totalAmount = relatedCash.reduce((sum, t) => sum + t.amount, 0);
      const recent = relatedCash[0];
      reasons.push(`Đã được hạch toán trong ${relatedCash.length} giao dịch / phiếu chi tiền mặt`);
      details.push(`Tổng chi đã phát sinh: ${totalAmount.toLocaleString('vi-VN')} đ (Phiếu gần nhất: ${recent.code} ngày ${recent.date || 'N/A'})`);
    }

    return {
      isUsed: reasons.length > 0,
      reasons,
      details
    };
  };

  const addExpenseCategory = async (cat: Omit<ExpenseCategory, 'id' | 'createdAt' | 'updatedAt'>) => {
    if (!hasPermission('catalog_expense_manage')) {
      throw new Error('Bạn không có quyền thêm danh mục chi phí!');
    }
    const id = `exp_cat_${Date.now()}`;
    const now = new Date().toISOString();
    const newCat: ExpenseCategory = {
      ...cat,
      id,
      createdAt: now,
      updatedAt: now
    };
    try {
      await setDoc(doc(db, 'expenseCategories', id), newCat);
    } catch (e) {
      console.warn('Expense category stored locally:', e);
    }
    setExpenseCategories(prev => {
      const exists = prev.some(c => c.id === id);
      return exists ? prev : [...prev, newCat].sort((a, b) => (a.code || '').localeCompare(b.code || ''));
    });
    logActivity('Thêm danh mục chi phí', `Tạo danh mục chi phí [${cat.code}] ${cat.name}`);
  };

  const updateExpenseCategory = async (id: string, updates: Partial<ExpenseCategory>) => {
    if (!hasPermission('catalog_expense_manage')) {
      throw new Error('Bạn không có quyền sửa danh mục chi phí!');
    }
    const now = new Date().toISOString();
    const fullUpdates = { ...updates, updatedAt: now };
    try {
      await updateDoc(doc(db, 'expenseCategories', id), fullUpdates);
    } catch (e) {
      console.warn('Expense category updated locally:', e);
    }
    setExpenseCategories(prev => prev.map(c => c.id === id ? { ...c, ...fullUpdates } : c));
    logActivity('Cập nhật danh mục chi phí', `Cập nhật danh mục chi phí ${id}`);
  };

  const deleteExpenseCategory = async (id: string): Promise<{ success: boolean; error?: string }> => {
    if (!hasPermission('catalog_expense_manage')) {
      return { success: false, error: 'Bạn không có quyền xóa danh mục chi phí!' };
    }
    const target = expenseCategories.find(c => c.id === id);
    if (!target) return { success: false, error: 'Không tìm thấy danh mục chi phí' };

    const usage = checkExpenseCategoryUsage(target);
    if (usage.isUsed) {
      return {
        success: false,
        error: `Không thể xóa danh mục chi phí '${target.code} - ${target.name}' vì đã phát sinh tác vụ: ${usage.reasons.join(', ')}`
      };
    }

    try {
      await deleteDoc(doc(db, 'expenseCategories', id));
      setExpenseCategories(prev => prev.filter(c => c.id !== id));
      logActivity('Xóa danh mục chi phí', `Xóa danh mục chi phí [${target.code}] ${target.name}`);
      return { success: true };
    } catch (e: any) {
      return { success: false, error: e.message || 'Lỗi khi xóa khỏi cơ sở dữ liệu' };
    }
  };

  // --- DANH MỤC NHÀ CUNG CẤP ---
  const generateNextSupplierCode = (): string => {
    const nums = suppliers.map(s => {
      const match = s.code?.match(/(\d+)/);
      return match ? parseInt(match[1], 10) : 0;
    });
    const maxNum = nums.length > 0 ? Math.max(0, ...nums) : 0;
    const nextNum = maxNum + 1;
    return `NCC${nextNum.toString().padStart(4, '0')}`;
  };

  const checkSupplierUsage = (sup: Supplier): UsageCheckResult => {
    const reasons: string[] = [];
    const details: string[] = [];

    // 1. Kiểm tra phiếu nhập kho
    const relatedInvTrans = inventoryTransactions.filter(
      t => t.supplierRef === sup.code || t.supplierRef === sup.name || (t.notes && t.notes.includes(sup.name))
    );
    if (relatedInvTrans.length > 0) {
      const recent = relatedInvTrans[0];
      reasons.push(`Đã phát sinh ${relatedInvTrans.length} phiếu nhập kho từ nhà cung cấp`);
      details.push(`Phiếu nhập gần nhất: ${recent.transactionCode} ngày ${recent.date || 'N/A'}`);
    }

    // 2. Kiểm tra phiếu chi tiền / giao dịch quỹ
    const relatedCash = cashTransactions.filter(
      t => (t.payerReceiver && t.payerReceiver.toLowerCase().includes(sup.name.toLowerCase())) ||
           (t.notes && (t.notes.includes(sup.name) || t.notes.includes(sup.code)))
    );
    if (relatedCash.length > 0) {
      const recent = relatedCash[0];
      reasons.push(`Đã ghi nhận trong ${relatedCash.length} giao dịch thu/chi tài chính`);
      details.push(`Giao dịch gần nhất: Phiếu ${recent.code} (${recent.amount.toLocaleString('vi-VN')} đ)`);
    }

    // 3. Kiểm tra nhà phân phối trong hồ sơ trạm khách hàng
    const relatedCusts = customers.filter(c => {
      const invMatch = c.inverters?.some(i => i.distributor === sup.name || i.distributor === sup.code);
      const batMatch = c.batteries?.some(b => b.distributor === sup.name || b.distributor === sup.code);
      const panMatch = c.solarPanels?.distributor === sup.name || c.solarPanels?.distributor === sup.code;
      return invMatch || batMatch || panMatch;
    });
    if (relatedCusts.length > 0) {
      reasons.push(`Đang là nhà phân phối thiết bị tại ${relatedCusts.length} trạm khách hàng`);
      details.push(`Ví dụ: KH ${relatedCusts[0].customerCode} - ${relatedCusts[0].customerName}`);
    }

    return {
      isUsed: reasons.length > 0,
      reasons,
      details
    };
  };

  const addSupplier = async (sup: Omit<Supplier, 'id' | 'createdAt' | 'updatedAt'>) => {
    if (!hasPermission('catalog_supplier_manage')) {
      throw new Error('Bạn không có quyền thêm nhà cung cấp!');
    }
    const id = `sup_${Date.now()}`;
    const now = new Date().toISOString();
    const newSup: Supplier = {
      ...sup,
      id,
      createdAt: now,
      updatedAt: now
    };
    try {
      await setDoc(doc(db, 'suppliers', id), newSup);
    } catch (e) {
      console.warn('Supplier stored locally:', e);
    }
    setSuppliers(prev => {
      const exists = prev.some(s => s.id === id);
      return exists ? prev : [...prev, newSup].sort((a, b) => (a.code || '').localeCompare(b.code || ''));
    });
    logActivity('Thêm nhà cung cấp', `Tạo nhà cung cấp [${sup.code}] ${sup.name}`);
  };

  const updateSupplier = async (id: string, updates: Partial<Supplier>) => {
    if (!hasPermission('catalog_supplier_manage')) {
      throw new Error('Bạn không có quyền sửa nhà cung cấp!');
    }
    const now = new Date().toISOString();
    const fullUpdates = { ...updates, updatedAt: now };
    try {
      await updateDoc(doc(db, 'suppliers', id), fullUpdates);
    } catch (e) {
      console.warn('Supplier updated locally:', e);
    }
    setSuppliers(prev => prev.map(s => s.id === id ? { ...s, ...fullUpdates } : s));
    logActivity('Cập nhật nhà cung cấp', `Cập nhật thông tin NCC ${id}`);
  };

  const deleteSupplier = async (id: string): Promise<{ success: boolean; error?: string }> => {
    if (!hasPermission('catalog_supplier_manage')) {
      return { success: false, error: 'Bạn không có quyền xóa nhà cung cấp!' };
    }
    const target = suppliers.find(s => s.id === id);
    if (!target) return { success: false, error: 'Không tìm thấy nhà cung cấp' };

    const usage = checkSupplierUsage(target);
    if (usage.isUsed) {
      return {
        success: false,
        error: `Không thể xóa nhà cung cấp '${target.code} - ${target.name}' vì đã phát sinh tác vụ: ${usage.reasons.join(', ')}`
      };
    }

    try {
      await deleteDoc(doc(db, 'suppliers', id));
      setSuppliers(prev => prev.filter(s => s.id !== id));
      logActivity('Xóa nhà cung cấp', `Xóa nhà cung cấp [${target.code}] ${target.name}`);
      return { success: true };
    } catch (e: any) {
      return { success: false, error: e.message || 'Lỗi khi xóa khỏi cơ sở dữ liệu' };
    }
  };

  const recordInventoryTransaction = async (transData: Omit<InventoryTransaction, 'id' | 'transactionCode'>) => {
    if (transData.type === 'IN' && !hasPermission('inventory_import')) return;
    if (transData.type === 'OUT' && !hasPermission('inventory_export')) return;
    const id = `trans_${Date.now()}`;
    const prefix = transData.type === 'IN' ? 'PN' : 'PX';
    const code = `${prefix}-${Date.now().toString().slice(-6)}`;
    const roundedTotalAmount = roundVoucherTotal(transData.totalAmount);
    const fullTrans: InventoryTransaction = {
      ...transData,
      totalAmount: roundedTotalAmount,
      id,
      transactionCode: code
    };

    // Adjust inventory stock
    const targetItem = inventory.find(i => i.id === transData.itemId);
    if (targetItem) {
      const newStock = transData.type === 'IN' 
        ? targetItem.stockQuantity + transData.quantity 
        : Math.max(0, targetItem.stockQuantity - transData.quantity);
      await updateDoc(doc(db, 'inventory', targetItem.id), { stockQuantity: newStock });
    }

    try {
      await setDoc(doc(db, 'inventoryTransactions', id), fullTrans);
    } catch (e) {
      console.warn('Transaction stored locally:', e);
    }

    logActivity('Giao dịch kho', `${transData.type === 'IN' ? 'Nhập kho' : 'Xuất kho'} ${transData.quantity} ${targetItem?.unit || ''} [${transData.itemCode}]`);
  };

  // --- PHIẾU NHẬP KHO ĐA MẶT HÀNG ---
  const generateNextReceiptCode = (): string => {
    const nums = goodsReceipts.map(r => {
      const match = r.receiptCode?.match(/(\d+)/);
      return match ? parseInt(match[1], 10) : 0;
    });
    const transNums = inventoryTransactions
      .filter(t => t.type === 'IN')
      .map(t => {
        const match = t.transactionCode?.match(/(\d+)/);
        return match ? parseInt(match[1], 10) : 0;
      });
    const allNums = [...nums, ...transNums];
    const maxNum = allNums.length > 0 ? Math.max(0, ...allNums) : 0;
    const nextNum = maxNum + 1;
    return `PN${nextNum.toString().padStart(4, '0')}`;
  };

  const stripReceiptUndefined = <T extends Record<string, any>>(obj: T): T => {
    const result: Record<string, any> = {};
    Object.keys(obj).forEach((key) => {
      if (obj[key] !== undefined) {
        result[key] = obj[key];
      }
    });
    return result as T;
  };

  const roundReceiptQty = (val: number): number => Math.round(val * 10000) / 10000;

  // Validate and resolve receipt items strictly against Danh mục vật tư hàng hóa
  const resolveAndValidateReceiptItems = (rawItems: GoodsReceiptItem[]): GoodsReceiptItem[] => {
    const inventoryByKey = new Map<string, InventoryItem>();
    for (const inv of inventory) {
      inventoryByKey.set(`id:${inv.id}`, inv);
      if (inv.code) {
        inventoryByKey.set(`code:${inv.code.trim().toUpperCase()}`, inv);
      }
    }
    if (!Array.isArray(rawItems) || rawItems.length === 0) {
      throw new Error('Phiếu nhập kho cần có ít nhất 1 mặt hàng!');
    }

    const resolvedItems: GoodsReceiptItem[] = [];
    for (let i = 0; i < rawItems.length; i++) {
      const it = rawItems[i];
      const codeKey = (it.itemCode || '').trim().toUpperCase();
      const targetItem =
        (it.itemId ? inventoryByKey.get(`id:${it.itemId}`) : undefined) ||
        (!it.itemId && codeKey ? inventoryByKey.get(`code:${codeKey}`) : undefined);
      if (!targetItem) {
        throw new Error(
          `Dòng ${i + 1}: Vật tư "${it.itemCode || it.itemName || '(chưa chọn)'}" không tồn tại trong Danh mục vật tư hàng hóa!`
        );
      }

      const addedQty = roundReceiptQty(Math.max(0, Number(it.actualQuantity) || 0));
      const rawDocQty = Number(it.docQuantity);
      const docQty =
        it.docQuantity !== undefined && it.docQuantity !== null && !Number.isNaN(rawDocQty)
          ? roundReceiptQty(Math.max(0, rawDocQty))
          : addedQty;
      const unitPrice = Math.max(0, Number(it.unitPrice) || 0);
      const lineTotal = Math.round(addedQty * unitPrice);
      const specification = (it.specification || '').trim();
      const itemNotes = (it.notes || '').trim();

      resolvedItems.push(
        stripReceiptUndefined({
          itemId: targetItem.id,
          itemCode: targetItem.code,
          itemName: targetItem.name,
          category: targetItem.category,
          brand: (targetItem.brand || '').trim() || undefined,
          specification: specification || undefined,
          unit: targetItem.unit || 'Cái',
          docQuantity: docQty,
          actualQuantity: addedQty,
          unitPrice,
          totalAmount: lineTotal,
          notes: itemNotes || undefined,
        })
      );
    }
    return resolvedItems;
  };

  // Apply stock increases & create inventoryTransactions (called ONLY when a receipt becomes paid)
  const applyReceiptStockAndTransactions = async (
    receiptId: string,
    receiptCode: string,
    meta: {
      supplierName: string;
      notes?: string;
      createdBy: string;
      date: string;
      delivererName?: string;
      warehouseName?: string;
    },
    resolvedItems: GoodsReceiptItem[]
  ) => {
    const distinctItemIds = Array.from(new Set(resolvedItems.map((it) => it.itemId)));
    const stockByItemId = new Map<string, number>();

    // Read latest stock from Firestore when online so concurrent updates aren't overwritten
    await Promise.all(
      distinctItemIds.map(async (invId) => {
        const localInv = inventory.find((x) => x.id === invId);
        let baseStock = Number(localInv?.stockQuantity) || 0;
        try {
          const snap = await getDoc(doc(db, 'inventory', invId));
          if (snap.exists()) {
            baseStock = Number(snap.data().stockQuantity) || 0;
          }
        } catch {
          // Fallback to local state if offline
        }
        stockByItemId.set(invId, baseStock);
      })
    );

    const updatedInventoryStocks = new Map<string, number>();
    const createdTransactions: InventoryTransaction[] = [];
    const baseTimestamp = Date.now();

    for (let rowIndex = 0; rowIndex < resolvedItems.length; rowIndex++) {
      const it = resolvedItems[rowIndex];
      const addedQty = roundReceiptQty(Math.max(0, Number(it.actualQuantity) || 0));
      const unitPrice = Math.max(0, Number(it.unitPrice) || 0);
      const lineTotal = Math.round(addedQty * unitPrice);

      const currentStock = stockByItemId.get(it.itemId) ?? 0;
      const newStock = roundReceiptQty(currentStock + addedQty);
      stockByItemId.set(it.itemId, newStock);
      updatedInventoryStocks.set(it.itemId, newStock);

      const transId = `trans_${baseTimestamp}_${rowIndex}_${Math.random().toString(36).slice(2, 6)}`;
      const trans: InventoryTransaction = stripReceiptUndefined({
        id: transId,
        transactionCode: receiptCode,
        type: 'IN',
        itemId: it.itemId,
        itemCode: it.itemCode,
        itemName: it.itemName,
        quantity: addedQty,
        unitPrice,
        totalAmount: lineTotal,
        supplierRef: meta.supplierName,
        notes: it.notes || meta.notes || `Nhập theo phiếu ${receiptCode}`,
        createdBy: meta.createdBy,
        date: meta.date,
        receiptId,
        receiptCode,
        delivererName: meta.delivererName,
        warehouseName: meta.warehouseName,
      });

      try {
        await setDoc(doc(db, 'inventoryTransactions', transId), trans);
      } catch (e) {
        console.warn('Transaction stored locally:', e);
      }
      createdTransactions.push(trans);
    }

    for (const [invId, newStock] of updatedInventoryStocks.entries()) {
      try {
        await updateDoc(doc(db, 'inventory', invId), { stockQuantity: newStock });
      } catch (e) {
        console.warn('Update stock locally:', e);
      }
    }

    if (updatedInventoryStocks.size > 0) {
      setInventory((prev) =>
        prev.map((inv) =>
          updatedInventoryStocks.has(inv.id)
            ? { ...inv, stockQuantity: updatedInventoryStocks.get(inv.id)! }
            : inv
        )
      );
    }

    if (createdTransactions.length > 0) {
      setInventoryTransactions((prev) => {
        const existingIds = new Set(prev.map((t) => t.id));
        const toAdd = createdTransactions.filter((t) => !existingIds.has(t.id));
        return [...toAdd, ...prev];
      });
    }
  };

  const recordGoodsReceipt = async (
    receiptData: Omit<GoodsReceiptNote, 'id' | 'receiptCode' | 'createdAt'> & {
      customReceiptCode?: string;
    }
  ): Promise<GoodsReceiptNote> => {
    if (!hasPermission('inventory_import')) {
      throw new Error('Bạn không có quyền lập phiếu nhập kho!');
    }

    const { customReceiptCode, pdfDocuments: rawPdfDocs, items: rawItems, ...restReceiptData } = receiptData;
    const resolvedItems = resolveAndValidateReceiptItems(rawItems);

    const id = `receipt_${Date.now()}`;
    const receiptCode = customReceiptCode || generateNextReceiptCode();
    const now = new Date().toISOString();
    const shouldApplyStock = restReceiptData.isPaid === true;
    const actorName = currentUser?.fullName || restReceiptData.createdBy || 'Thủ kho 3TGE';

    const pdfDocumentsToSave: CustomerPdfDocument[] =
      hasPermission('customer_pdf_view') && Array.isArray(rawPdfDocs) ? rawPdfDocs : [];

    // Persist full PDF invoice files to IndexedDB & shared Firestore collection
    if (pdfDocumentsToSave.length > 0) {
      try {
        await persistCustomerPdfFiles(id, pdfDocumentsToSave);
      } catch (e) {
        console.warn('Receipt PDF persist error:', e);
      }
    }

    const sanitizedPdfs = sanitizePdfDocsForCustomerDoc(pdfDocumentsToSave);

    // Chỉ cộng tồn kho và tạo lịch sử nhập khi phiếu đã thanh toán
    if (shouldApplyStock) {
      await applyReceiptStockAndTransactions(
        id,
        receiptCode,
        {
          supplierName: restReceiptData.supplierName,
          notes: restReceiptData.notes,
          createdBy: restReceiptData.createdBy,
          date: restReceiptData.date,
          delivererName: restReceiptData.delivererName,
          warehouseName: restReceiptData.warehouseName,
        },
        resolvedItems
      );
    }

    const computedTotalQty = roundReceiptQty(
      resolvedItems.reduce((sum, it) => sum + (Number(it.actualQuantity) || 0), 0)
    );
    const computedSubtotal = resolvedItems.reduce(
      (sum, it) => sum + (Number(it.totalAmount) || 0),
      0
    );
    const vatRate = Math.max(0, Number(restReceiptData.vatRate) || 0);
    const vatAmount = Math.round((computedSubtotal * vatRate) / 100);
    const totalDetail = roundVoucherTotalDetail(computedSubtotal + vatAmount);
    const computedTotalAmount = totalDetail.roundedAmount;

    const fullReceipt: GoodsReceiptNote = stripReceiptUndefined({
      ...restReceiptData,
      warehouseLocation: (restReceiptData.warehouseLocation || '').trim() || undefined,
      debitAccount: (restReceiptData.debitAccount || '').trim() || undefined,
      creditAccount: (restReceiptData.creditAccount || '').trim() || undefined,
      storekeeperName: (restReceiptData.storekeeperName || '').trim() || undefined,
      chiefAccountantName: (restReceiptData.chiefAccountantName || '').trim() || undefined,
      items: resolvedItems,
      totalQuantity: computedTotalQty,
      subtotalAmount: computedSubtotal,
      vatRate,
      vatAmount,
      totalAmount: computedTotalAmount,
      id,
      receiptCode,
      pdfDocuments: sanitizedPdfs,
      isPaid: shouldApplyStock,
      stockApplied: shouldApplyStock,
      paidAt: shouldApplyStock ? now : undefined,
      paidBy: shouldApplyStock ? (restReceiptData.paidBy || actorName) : undefined,
      createdAt: now,
    });

    const inMemoryReceipt: GoodsReceiptNote = {
      ...fullReceipt,
      pdfDocuments: pdfDocumentsToSave,
    };

    try {
      await setDoc(doc(db, 'goodsReceipts', id), fullReceipt);
    } catch (e) {
      console.warn('Receipt saved locally:', e);
    }
    setGoodsReceipts((prev) => [inMemoryReceipt, ...prev.filter((r) => r.id !== id)]);

    const statusText = shouldApplyStock
      ? 'Đã thanh toán (đã cộng tồn kho)'
      : 'Chưa thanh toán (chưa cộng tồn kho)';
    logActivity(
      'Lập phiếu nhập kho',
      `Phiếu [${receiptCode}] - ${statusText} • ${resolvedItems.length} mặt hàng, tổng SL: ${computedTotalQty}, tổng tiền: ${computedTotalAmount.toLocaleString('vi-VN')} đ${totalDetail.adjustment > 0 ? ` (làm tròn +${totalDetail.adjustment} đ)` : ''} (NCC: ${restReceiptData.supplierName})${pdfDocumentsToSave.length > 0 ? ` • Đính kèm ${pdfDocumentsToSave.length} file PDF hóa đơn` : ''}`
    );

    return inMemoryReceipt;
  };

  const updateGoodsReceipt = async (
    receiptId: string,
    receiptData: Omit<GoodsReceiptNote, 'id' | 'receiptCode' | 'createdAt' | 'createdBy'>
  ): Promise<GoodsReceiptNote> => {
    if (!hasPermission('inventory_import')) {
      throw new Error('Bạn không có quyền sửa phiếu nhập kho!');
    }
    if (pendingPayReceiptIdsRef.current.has(receiptId)) {
      throw new Error('Phiếu nhập kho đang được xử lý thanh toán, vui lòng thử lại sau giây lát!');
    }

    const target = goodsReceipts.find((r) => r.id === receiptId);
    if (!target) {
      throw new Error('Không tìm thấy phiếu nhập kho cần sửa!');
    }
    if (isGoodsReceiptPaid(target) || target.stockApplied === true) {
      throw new Error('Phiếu nhập kho đã thanh toán, không thể chỉnh sửa!');
    }

    // Check fresh Firestore state to prevent editing if another session already paid this receipt
    try {
      const freshSnap = await getDoc(doc(db, 'goodsReceipts', receiptId));
      if (freshSnap.exists()) {
        const freshData = freshSnap.data() as GoodsReceiptNote;
        if (isGoodsReceiptPaid(freshData) || freshData.stockApplied === true) {
          throw new Error('Phiếu nhập kho đã được thanh toán trên phiên làm việc khác, không thể chỉnh sửa!');
        }
      }
    } catch (e: any) {
      if (e?.message && e.message.includes('đã được thanh toán')) {
        throw e;
      }
      // Offline fallback: proceed using local check
    }

    const { pdfDocuments: rawPdfDocs, items: rawItems, ...restReceiptData } = receiptData;
    const resolvedItems = resolveAndValidateReceiptItems(rawItems);

    const now = new Date().toISOString();
    const actorName = currentUser?.fullName || 'Thủ kho 3TGE';
    const shouldApplyStock = restReceiptData.isPaid === true;

    const canViewPdf = hasPermission('customer_pdf_view');
    const pdfDocumentsToSave: CustomerPdfDocument[] = canViewPdf
      ? Array.isArray(rawPdfDocs)
        ? rawPdfDocs
        : []
      : target.pdfDocuments || [];

    const nextIds = new Set(pdfDocumentsToSave.map((d) => d.id));
    const removedDocs = canViewPdf
      ? (target.pdfDocuments || []).filter((d) => !nextIds.has(d.id))
      : [];

    if (pdfDocumentsToSave.length > 0 && canViewPdf) {
      try {
        await persistCustomerPdfFiles(receiptId, pdfDocumentsToSave);
      } catch (e) {
        console.warn('Receipt PDF persist error:', e);
      }
    }

    const sanitizedPdfs = sanitizePdfDocsForCustomerDoc(pdfDocumentsToSave);

    const computedTotalQty = roundReceiptQty(
      resolvedItems.reduce((sum, it) => sum + (Number(it.actualQuantity) || 0), 0)
    );
    const computedSubtotal = resolvedItems.reduce(
      (sum, it) => sum + (Number(it.totalAmount) || 0),
      0
    );
    const vatRate = Math.max(0, Number(restReceiptData.vatRate) || 0);
    const vatAmount = Math.round((computedSubtotal * vatRate) / 100);
    const totalDetail = roundVoucherTotalDetail(computedSubtotal + vatAmount);
    const computedTotalAmount = totalDetail.roundedAmount;

    pendingPayReceiptIdsRef.current.add(receiptId);
    try {
      if (shouldApplyStock) {
        await applyReceiptStockAndTransactions(
          receiptId,
          target.receiptCode,
          {
            supplierName: restReceiptData.supplierName,
            notes: restReceiptData.notes,
            createdBy: target.createdBy || actorName,
            date: restReceiptData.date,
            delivererName: restReceiptData.delivererName,
            warehouseName: restReceiptData.warehouseName,
          },
          resolvedItems
        );
      }

      const fullReceipt: GoodsReceiptNote = stripReceiptUndefined({
        ...restReceiptData,
        warehouseLocation: (restReceiptData.warehouseLocation || '').trim() || undefined,
        debitAccount: (restReceiptData.debitAccount || '').trim() || undefined,
        creditAccount: (restReceiptData.creditAccount || '').trim() || undefined,
        storekeeperName: (restReceiptData.storekeeperName || '').trim() || undefined,
        chiefAccountantName: (restReceiptData.chiefAccountantName || '').trim() || undefined,
        items: resolvedItems,
        totalQuantity: computedTotalQty,
        subtotalAmount: computedSubtotal,
        vatRate,
        vatAmount,
        totalAmount: computedTotalAmount,
        id: receiptId,
        receiptCode: target.receiptCode,
        pdfDocuments: sanitizedPdfs,
        isPaid: shouldApplyStock,
        stockApplied: shouldApplyStock,
        paidAt: shouldApplyStock ? now : undefined,
        paidBy: shouldApplyStock ? actorName : undefined,
        createdAt: target.createdAt,
        createdBy: target.createdBy,
        updatedAt: now,
        updatedBy: actorName,
      });

      const inMemoryReceipt: GoodsReceiptNote = {
        ...fullReceipt,
        pdfDocuments: pdfDocumentsToSave,
      };

      try {
        await setDoc(doc(db, 'goodsReceipts', receiptId), fullReceipt);
      } catch (e) {
        console.warn('Updated receipt saved locally:', e);
      }

      for (const oldDoc of removedDocs) {
        await removePdfFileFromStorage(receiptId, oldDoc.id);
      }

      setGoodsReceipts((prev) =>
        prev.map((r) => (r.id === receiptId ? inMemoryReceipt : r))
      );

      logActivity(
        'Sửa phiếu nhập kho',
        `Cập nhật phiếu [${target.receiptCode}] (${shouldApplyStock ? 'Đã thanh toán - đã cộng tồn kho' : 'Chưa thanh toán - chưa cộng tồn kho'}) • ${resolvedItems.length} mặt hàng, tổng SL: ${computedTotalQty}, tổng tiền: ${computedTotalAmount.toLocaleString('vi-VN')} đ${totalDetail.adjustment > 0 ? ` (làm tròn +${totalDetail.adjustment} đ)` : ''}`
      );

      return inMemoryReceipt;
    } finally {
      pendingPayReceiptIdsRef.current.delete(receiptId);
    }
  };

  const markGoodsReceiptPaid = async (
    receiptId: string
  ): Promise<{ success: boolean; error?: string }> => {
    if (!hasPermission('inventory_import')) {
      return { success: false, error: 'Bạn không có quyền xác nhận thanh toán phiếu nhập kho!' };
    }
    if (pendingPayReceiptIdsRef.current.has(receiptId)) {
      return { success: false, error: 'Phiếu nhập kho đang được xử lý thanh toán!' };
    }

    const target = goodsReceipts.find((r) => r.id === receiptId);
    if (!target) {
      return { success: false, error: 'Không tìm thấy phiếu nhập kho!' };
    }
    if (isGoodsReceiptPaid(target) || target.stockApplied === true) {
      return { success: false, error: 'Phiếu nhập kho này đã được thanh toán trước đó!' };
    }

    pendingPayReceiptIdsRef.current.add(receiptId);
    try {
      // Fresh Firestore check to prevent double-applying stock across tabs/users
      let effectiveReceipt: GoodsReceiptNote = target;
      try {
        const freshSnap = await getDoc(doc(db, 'goodsReceipts', receiptId));
        if (freshSnap.exists()) {
          const freshData = { ...freshSnap.data(), id: freshSnap.id } as GoodsReceiptNote;
          if (isGoodsReceiptPaid(freshData) || freshData.stockApplied === true) {
            return { success: false, error: 'Phiếu nhập kho này đã được thanh toán trước đó!' };
          }
          effectiveReceipt = freshData;
        }
      } catch {
        // Offline fallback
      }

      const resolvedItems = resolveAndValidateReceiptItems(effectiveReceipt.items);
      const now = new Date().toISOString();
      const paidBy = currentUser?.fullName || 'Thủ kho 3TGE';

      await applyReceiptStockAndTransactions(
        receiptId,
        effectiveReceipt.receiptCode,
        {
          supplierName: effectiveReceipt.supplierName,
          notes: effectiveReceipt.notes,
          createdBy: effectiveReceipt.createdBy || paidBy,
          date: effectiveReceipt.date,
          delivererName: effectiveReceipt.delivererName,
          warehouseName: effectiveReceipt.warehouseName,
        },
        resolvedItems
      );

      await updateDoc(doc(db, 'goodsReceipts', receiptId), {
        isPaid: true,
        stockApplied: true,
        paidAt: now,
        paidBy,
        updatedAt: now,
        updatedBy: paidBy,
      });

      setGoodsReceipts((prev) =>
        prev.map((r) =>
          r.id === receiptId
            ? {
                ...r,
                isPaid: true,
                stockApplied: true,
                paidAt: now,
                paidBy,
                updatedAt: now,
                updatedBy: paidBy,
              }
            : r
        )
      );

      logActivity(
        'Thanh toán phiếu nhập kho',
        `Xác nhận đã thanh toán phiếu [${effectiveReceipt.receiptCode}] (Đã cộng tồn kho ${effectiveReceipt.totalQuantity} sản phẩm và khóa chỉnh sửa)`
      );

      return { success: true };
    } catch (e: any) {
      return { success: false, error: e?.message || 'Lỗi khi xác nhận thanh toán phiếu nhập kho' };
    } finally {
      pendingPayReceiptIdsRef.current.delete(receiptId);
    }
  };

  const cancelGoodsReceiptPayment = async (
    receiptId: string
  ): Promise<{ success: boolean; error?: string }> => {
    if (!hasPermission('inventory_import')) {
      return { success: false, error: 'Bạn không có quyền hủy thanh toán phiếu nhập kho!' };
    }
    if (pendingPayReceiptIdsRef.current.has(receiptId)) {
      return { success: false, error: 'Phiếu nhập kho đang được xử lý, vui lòng thử lại sau giây lát!' };
    }

    const target = goodsReceipts.find((r) => r.id === receiptId);
    if (!target) {
      return { success: false, error: 'Không tìm thấy phiếu nhập kho!' };
    }
    if (!isGoodsReceiptPaid(target) && target.stockApplied !== true) {
      return { success: false, error: 'Phiếu nhập kho này đang ở trạng thái Chưa thanh toán!' };
    }

    pendingPayReceiptIdsRef.current.add(receiptId);
    try {
      // Fresh Firestore read to avoid cancelling an already-unpaid receipt from another tab
      let effectiveReceipt: GoodsReceiptNote = target;
      try {
        const freshSnap = await getDoc(doc(db, 'goodsReceipts', receiptId));
        if (freshSnap.exists()) {
          const freshData = { ...freshSnap.data(), id: freshSnap.id } as GoodsReceiptNote;
          if (!isGoodsReceiptPaid(freshData) && freshData.stockApplied !== true) {
            return { success: false, error: 'Phiếu nhập kho này đã được hủy thanh toán trước đó!' };
          }
          effectiveReceipt = freshData;
        }
      } catch {
        // Offline fallback
      }

      // Accumulate rollback quantities per unique inventory item (handles duplicate rows inside one receipt)
      const rollbackQtyByItemId = new Map<string, { item: InventoryItem; qtyToRevert: number }>();
      for (const it of effectiveReceipt.items || []) {
        const invItem = inventory.find(
          (i) =>
            i.id === it.itemId ||
            (it.itemCode && (i.code || '').trim().toUpperCase() === it.itemCode.trim().toUpperCase())
        );
        if (!invItem) continue;
        const qty = roundReceiptQty(Math.max(0, Number(it.actualQuantity) || 0));
        const existing = rollbackQtyByItemId.get(invItem.id);
        if (existing) {
          existing.qtyToRevert = roundReceiptQty(existing.qtyToRevert + qty);
        } else {
          rollbackQtyByItemId.set(invItem.id, { item: invItem, qtyToRevert: qty });
        }
      }

      // Fetch fresh stock for each affected item and verify rollback will not go negative
      const nextStockByItemId = new Map<string, number>();
      await Promise.all(
        Array.from(rollbackQtyByItemId.entries()).map(async ([invId, { item, qtyToRevert }]) => {
          let currentStock = Number(item.stockQuantity) || 0;
          try {
            const snap = await getDoc(doc(db, 'inventory', invId));
            if (snap.exists()) {
              currentStock = Number(snap.data().stockQuantity) || 0;
            }
          } catch {
            // Offline fallback
          }
          if (currentStock + 0.0001 < qtyToRevert) {
            throw new Error(
              `Không thể hủy thanh toán vì vật tư [${item.code}] "${item.name}" hiện chỉ còn ${currentStock} ${item.unit} trong kho (ít hơn số lượng cần hoàn lại của phiếu là ${qtyToRevert} ${item.unit}).`
            );
          }
          nextStockByItemId.set(invId, Math.max(0, roundReceiptQty(currentStock - qtyToRevert)));
        })
      );

      // 1. Update inventory stocks in Firestore
      for (const [invId, newStock] of nextStockByItemId.entries()) {
        try {
          await updateDoc(doc(db, 'inventory', invId), { stockQuantity: newStock });
        } catch (e) {
          console.warn('Rollback stock locally:', e);
        }
      }
      if (nextStockByItemId.size > 0) {
        setInventory((prev) =>
          prev.map((inv) =>
            nextStockByItemId.has(inv.id)
              ? { ...inv, stockQuantity: nextStockByItemId.get(inv.id)! }
              : inv
          )
        );
      }

      // 2. Delete all inventoryTransactions linked to this receipt (both local list and Firestore query)
      const transIdsToDelete = new Set<string>();
      for (const t of inventoryTransactions) {
        if (
          t.receiptId === receiptId ||
          (t.type === 'IN' && !t.receiptId && t.transactionCode === effectiveReceipt.receiptCode)
        ) {
          transIdsToDelete.add(t.id);
        }
      }
      try {
        const transQuerySnap = await getDocs(
          query(collection(db, 'inventoryTransactions'), where('receiptId', '==', receiptId))
        );
        transQuerySnap.forEach((d) => transIdsToDelete.add(d.id));
      } catch {
        // Offline fallback
      }
      for (const transId of transIdsToDelete) {
        try {
          await deleteDoc(doc(db, 'inventoryTransactions', transId));
        } catch (e) {
          console.warn('Delete trans locally:', e);
        }
      }
      if (transIdsToDelete.size > 0) {
        setInventoryTransactions((prev) => prev.filter((t) => !transIdsToDelete.has(t.id)));
      }

      // 3. Revert receipt status to unpaid
      const now = new Date().toISOString();
      const actorName = currentUser?.fullName || 'Thủ kho 3TGE';
      await updateDoc(doc(db, 'goodsReceipts', receiptId), {
        isPaid: false,
        stockApplied: false,
        paidAt: deleteField(),
        paidBy: deleteField(),
        updatedAt: now,
        updatedBy: actorName,
      });

      setGoodsReceipts((prev) =>
        prev.map((r) =>
          r.id === receiptId
            ? {
                ...r,
                isPaid: false,
                stockApplied: false,
                paidAt: undefined,
                paidBy: undefined,
                updatedAt: now,
                updatedBy: actorName,
              }
            : r
        )
      );

      logActivity(
        'Hủy thanh toán phiếu nhập kho',
        `Hủy thanh toán phiếu [${effectiveReceipt.receiptCode}] (Đã trừ lại tồn kho ${effectiveReceipt.totalQuantity} sản phẩm, cho phép sửa hoặc xóa phiếu)`
      );

      return { success: true };
    } catch (e: any) {
      return { success: false, error: e?.message || 'Lỗi khi hủy thanh toán phiếu nhập kho' };
    } finally {
      pendingPayReceiptIdsRef.current.delete(receiptId);
    }
  };

  const updateGoodsReceiptPdfs = async (
    receiptId: string,
    pdfDocuments: CustomerPdfDocument[]
  ): Promise<void> => {
    if (!hasPermission('inventory_import') || !hasPermission('customer_pdf_view')) {
      throw new Error('Bạn không có quyền cập nhật file hóa đơn cho phiếu nhập kho!');
    }
    const target = goodsReceipts.find(r => r.id === receiptId);
    if (!target) {
      throw new Error('Không tìm thấy phiếu nhập kho!');
    }

    const nextIds = new Set(pdfDocuments.map(d => d.id));
    const removedDocs = (target.pdfDocuments || []).filter(d => !nextIds.has(d.id));

    if (pdfDocuments.length > 0) {
      try {
        await persistCustomerPdfFiles(receiptId, pdfDocuments);
      } catch (e) {
        console.warn('Receipt PDF persist error:', e);
      }
    }

    const sanitizedPdfs = sanitizePdfDocsForCustomerDoc(pdfDocuments);

    await updateDoc(doc(db, 'goodsReceipts', receiptId), {
      pdfDocuments: sanitizedPdfs
    });

    for (const oldDoc of removedDocs) {
      await removePdfFileFromStorage(receiptId, oldDoc.id);
    }

    setGoodsReceipts(prev =>
      prev.map(r => (r.id === receiptId ? { ...r, pdfDocuments } : r))
    );

    logActivity(
      'Cập nhật hóa đơn phiếu nhập',
      `Cập nhật ${pdfDocuments.length} file PDF hóa đơn cho phiếu [${target.receiptCode}]`
    );
  };

  const deleteGoodsReceipt = async (id: string): Promise<{ success: boolean; error?: string }> => {
    if (!hasPermission('inventory_import')) {
      return { success: false, error: 'Bạn không có quyền xóa phiếu nhập kho!' };
    }
    if (pendingPayReceiptIdsRef.current.has(id)) {
      return { success: false, error: 'Phiếu nhập kho đang được xử lý thanh toán, vui lòng thử lại sau giây lát!' };
    }
    const target = goodsReceipts.find(r => r.id === id);
    if (!target) return { success: false, error: 'Không tìm thấy phiếu nhập kho' };

    if (isGoodsReceiptPaid(target) || target.stockApplied === true) {
      return {
        success: false,
        error: 'Phiếu nhập kho đã thanh toán, không thể xóa! Vui lòng hủy thanh toán trước nếu cần xóa.'
      };
    }

    // Check fresh Firestore state to ensure another session didn't pay this receipt
    try {
      const freshSnap = await getDoc(doc(db, 'goodsReceipts', id));
      if (freshSnap.exists()) {
        const freshData = freshSnap.data() as GoodsReceiptNote;
        if (isGoodsReceiptPaid(freshData) || freshData.stockApplied === true) {
          return {
            success: false,
            error: 'Phiếu nhập kho đã được thanh toán trên phiên làm việc khác, không thể xóa! Vui lòng hủy thanh toán trước.'
          };
        }
      }
    } catch {
      // Offline fallback: rely on local check
    }

    try {
      // 1. Dọn dẹp giao dịch thừa nếu có (phiếu chưa thanh toán vốn chưa cộng tồn kho nên không trừ kho)
      const relatedTrans = inventoryTransactions.filter(t => t.receiptId === id);
      for (const t of relatedTrans) {
        try {
          await deleteDoc(doc(db, 'inventoryTransactions', t.id));
        } catch (e) {
          console.warn('Delete trans locally:', e);
        }
      }
      if (relatedTrans.length > 0) {
        setInventoryTransactions(prev => prev.filter(t => t.receiptId !== id));
      }

      // 2. Xóa các file PDF hóa đơn đính kèm của phiếu (nếu có)
      if (target.pdfDocuments && target.pdfDocuments.length > 0) {
        for (const pdfDoc of target.pdfDocuments) {
          await removePdfFileFromStorage(id, pdfDoc.id);
        }
      }

      // 3. Xóa document phiếu nhập kho
      await deleteDoc(doc(db, 'goodsReceipts', id));
      setGoodsReceipts(prev => prev.filter(r => r.id !== id));

      logActivity(
        'Xóa phiếu nhập kho',
        `Xóa phiếu nhập kho chưa thanh toán [${target.receiptCode}] (Không ảnh hưởng số lượng tồn kho)`
      );
      return { success: true };
    } catch (e: any) {
      return { success: false, error: e.message || 'Lỗi khi xóa phiếu nhập kho' };
    }
  };

  const addCashTransaction = async (trans: Omit<CashTransaction, 'id' | 'code' | 'createdAt'>) => {
    if (trans.type === 'THU' && !hasPermission('cashflow_receipt_create')) return;
    if (trans.type === 'CHI' && !hasPermission('cashflow_payment_create')) return;
    const id = `cash_${Date.now()}`;
    const prefix = trans.type === 'THU' ? 'PT' : 'PC';
    const code = `${prefix}-${Date.now().toString().slice(-6)}`;
    const now = new Date().toISOString();
    const roundedAmount = roundVoucherTotal(trans.amount);
    const fullCash: CashTransaction = {
      ...trans,
      amount: roundedAmount,
      id,
      code,
      createdAt: now
    };

    try {
      await setDoc(doc(db, 'cashTransactions', id), fullCash);
    } catch (e) {
      console.warn('Cash saved locally:', e);
    }

    logActivity('Lập phiếu quỹ', `${trans.type === 'THU' ? 'Thu tiền' : 'Chi tiền'} ${roundedAmount.toLocaleString('vi-VN')} đ - ${trans.category}`);
  };

  const deleteCashTransaction = async (id: string) => {
    if (!hasPermission('cashflow_delete')) return;
    try {
      await deleteDoc(doc(db, 'cashTransactions', id));
    } catch (e) {
      console.warn('Deleted locally:', e);
    }
  };

  // Dispatch maintenance alerts via multi-channels
  const sendMaintenanceNotification = async (
    customer: Customer,
    channels: Array<'Email' | 'Zalo OA' | 'Telegram Bot' | 'Push Notification'>
  ) => {
    if (!hasPermission('maintenance_notify_send')) {
      return { success: false, results: [] };
    }
    const formattedDate = formatDateVN(customer.nextMaintenanceDate);
    const message = `Kính gửi khách hàng ${customer.customerName}.\nHệ thống điện mặt trời tại ${customer.address} sẽ đến kỳ bảo dưỡng vào ngày ${formattedDate}.\nVui lòng liên hệ với Công ty 3TGE để được hỗ trợ - ĐT: 0913.566.532`;

    const results: { channel: string; success: boolean; message: string }[] = [];

    for (const ch of channels) {
      const logId = `notif_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
      const logEntry: NotificationLog = {
        id: logId,
        customerCode: customer.customerCode,
        customerName: customer.customerName,
        phoneNumber: customer.phoneNumber,
        channel: ch,
        title: `Nhắc lịch bảo trì điện mặt trời ${customer.customerCode}`,
        message,
        sentAt: new Date().toISOString(),
        status: 'SUCCESS',
        sentBy: currentUser?.fullName || 'Hệ thống 3TGE'
      };

      setNotificationLogs(prev => [logEntry, ...prev]);
      try {
        await setDoc(doc(db, 'notificationLogs', logId), logEntry);
      } catch (err) {
        console.warn('Notification logged locally:', err);
      }

      results.push({
        channel: ch,
        success: true,
        message: `Đã gửi thành công qua kênh ${ch}`
      });
    }

    logActivity('Gửi thông báo bảo trì', `Gửi nhắc lịch bảo dưỡng cho ${customer.customerCode} qua ${channels.join(', ')}`);
    return { success: true, results };
  };

  const seedDemoCustomersBatch = async (): Promise<boolean> => {
    return false;
  };

  return (
    <DataContext.Provider
      value={{
        customers,
        inventory,
        inventoryTransactions,
        cashTransactions,
        maintenanceRecords,
        notificationLogs,
        activityLogs,
        expenseCategories,
        suppliers,
        goodsReceipts,
        isLoading,
        isOnline,
        refreshData,
        addCustomer,
        updateCustomer,
        disableCustomer,
        restoreCustomer,
        deleteCustomer,
        generateNextCustomerCode,
        addMaintenanceRecord,
        updateMaintenanceRecord,
        deleteMaintenanceRecord,
        addInventoryItem,
        updateInventoryItem,
        deleteInventoryItem,
        generateNextItemCode,
        checkInventoryItemUsage,
        recordInventoryTransaction,
        generateNextReceiptCode,
        recordGoodsReceipt,
        updateGoodsReceipt,
        markGoodsReceiptPaid,
        cancelGoodsReceiptPayment,
        updateGoodsReceiptPdfs,
        deleteGoodsReceipt,
        purgeTestInventoryAndReceipts: async () =>
          currentUser?.role === 'admin'
            ? purgeTestInventoryAndReceipts()
            : { success: false, error: 'Chỉ Quản trị viên (Admin) mới được phép thực hiện thao tác này!' },
        addExpenseCategory,
        updateExpenseCategory,
        deleteExpenseCategory,
        generateNextExpenseCategoryCode,
        checkExpenseCategoryUsage,
        addSupplier,
        updateSupplier,
        deleteSupplier,
        generateNextSupplierCode,
        checkSupplierUsage,
        addCashTransaction,
        deleteCashTransaction,
        sendMaintenanceNotification,
        logActivity,
        seedDemoCustomersBatch
      }}
    >
      {children}
    </DataContext.Provider>
  );
};

export const useData = () => {
  const context = useContext(DataContext);
  if (!context) {
    throw new Error('useData must be used within a DataProvider');
  }
  return context;
};
