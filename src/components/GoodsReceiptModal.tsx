import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  X,
  Plus,
  Trash2,
  Printer,
  PackageCheck,
  FileText,
  Boxes,
  AlertCircle,
  Info,
  AlertTriangle,
  ExternalLink,
  Check,
  CheckCircle2,
  Clock,
  Lock,
  Pencil
} from 'lucide-react';
import {
  GoodsReceiptNote,
  GoodsReceiptItem,
  InventoryItem,
  ItemCategory,
  CustomerPdfDocument,
  isGoodsReceiptPaid
} from '../types';
import { useData } from '../context/DataContext';
import { useAuth } from '../context/AuthContext';
import { numberToWordsVN } from '../utils/numberToWordsVN';
import { roundVoucherTotalDetail, formatMoneyInput, parseMoneyInput } from '../utils/currencyUtils';
import { InvoicePdfManager } from './InvoicePdfManager';

interface GoodsReceiptModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaved?: (receipt: GoodsReceiptNote, isEdit: boolean) => void;
  onSavedAndPrint?: (receipt: GoodsReceiptNote) => void;
  preselectedItem?: InventoryItem | null;
  editingReceipt?: GoodsReceiptNote | null;
}

interface FormReceiptItem {
  key: string;
  itemId: string;
  specification: string;
  docQuantity: number;
  actualQuantity: number;
  unitPrice: number;
  totalAmount: number;
  notes: string;
}

const ITEM_CATEGORY_OPTIONS: Array<{ value: ItemCategory; label: string }> = [
  { value: 'INVERTER', label: 'Biến tần (Inverter)' },
  { value: 'BATTERY', label: 'Pin lưu trữ Lithium' },
  { value: 'PANEL', label: 'Tấm pin PV (Solar)' },
  { value: 'CABLE', label: 'Cáp điện Solar DC' },
  { value: 'ACCESSORY', label: 'Phụ kiện & Khác' }
];

const COMMON_UNITS = ['Bộ', 'Cái', 'Chiếc', 'Tấm', 'Mét', 'Cuộn', 'Hộp', 'Thùng', 'Thanh', 'Gói', 'Kg', 'Lít'];

const getTodayLocalISO = (): string => {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

const roundQty = (val: number): number => Math.round(val * 10000) / 10000;

const formatQty = (val: number): string =>
  Number.isFinite(val) ? roundQty(val).toLocaleString('vi-VN', { maximumFractionDigits: 4 }) : '0';

const createCatalogRow = (item?: InventoryItem | null): FormReceiptItem => {
  const price = item ? Math.max(0, Number(item.unitPrice) || 0) : 0;
  return {
    key: `row_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    itemId: item?.id || '',
    specification: '',
    docQuantity: 1,
    actualQuantity: 1,
    unitPrice: price,
    totalAmount: Math.round(price * 1),
    notes: ''
  };
};

export const GoodsReceiptModal: React.FC<GoodsReceiptModalProps> = ({
  isOpen,
  onClose,
  onSaved,
  onSavedAndPrint,
  preselectedItem,
  editingReceipt
}) => {
  const {
    inventory,
    suppliers,
    addInventoryItem,
    generateNextItemCode,
    generateNextReceiptCode,
    recordGoodsReceipt,
    updateGoodsReceipt
  } = useData();
  const isEditMode = Boolean(editingReceipt);
  const isLockedPaid = Boolean(
    editingReceipt && (isGoodsReceiptPaid(editingReceipt) || editingReceipt.stockApplied === true)
  );
  const { currentUser, hasPermission } = useAuth();
  const canImport = hasPermission('inventory_import');
  const canViewPdf = hasPermission('customer_pdf_view');
  const canViewCatalog = hasPermission('catalog_view');
  const canCreateCatalogItem =
    hasPermission('catalog_item_manage') || hasPermission('inventory_item_create');

  const sortedInventory = useMemo(
    () => [...inventory].sort((a, b) => (a.code || '').localeCompare(b.code || '')),
    [inventory]
  );

  const inventoryById = useMemo(() => {
    const map = new Map<string, InventoryItem>();
    inventory.forEach((item) => map.set(item.id, item));
    return map;
  }, [inventory]);

  // Receipt meta states
  const [receiptCode, setReceiptCode] = useState('');
  const [date, setDate] = useState(getTodayLocalISO);
  const [selectedSupplierId, setSelectedSupplierId] = useState('');

  const selectedSupplier = useMemo(
    () => suppliers.find(s => s.id === selectedSupplierId) || null,
    [suppliers, selectedSupplierId]
  );
  const supplierName = selectedSupplier?.name ?? '';
  const supplierPhone = selectedSupplier?.phone ?? '';
  const supplierAddress = selectedSupplier?.address ?? '';
  const supplierTaxCode = selectedSupplier?.taxCode ?? '';
  const [delivererName, setDelivererName] = useState('');
  const [warehouseName, setWarehouseName] = useState('Kho chính 3TGE');
  const [warehouseLocation, setWarehouseLocation] = useState('');
  const [debitAccount, setDebitAccount] = useState('156');
  const [creditAccount, setCreditAccount] = useState('331');
  const [pdfDocuments, setPdfDocuments] = useState<CustomerPdfDocument[]>([]);
  const [pdfUploading, setPdfUploading] = useState(false);
  const [reason, setReason] = useState('Nhập hàng mua mới từ nhà cung cấp bổ sung tồn kho');
  const [vatRate, setVatRate] = useState<number>(0);
  const [storekeeperName, setStorekeeperName] = useState('');
  const [chiefAccountantName, setChiefAccountantName] = useState('');
  const [generalNotes, setGeneralNotes] = useState('');
  const [isPaid, setIsPaid] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<'Tiền mặt' | 'Chuyển khoản'>('Chuyển khoản');

  // Multi-item rows list
  const [items, setItems] = useState<FormReceiptItem[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  // Quick-add modal to create a new item directly in Danh mục vật tư hàng hóa
  const [isQuickAddItemOpen, setIsQuickAddItemOpen] = useState(false);
  const [quickAddTargetRowIndex, setQuickAddTargetRowIndex] = useState<number | null>(null);
  const [isSavingQuickItem, setIsSavingQuickItem] = useState(false);
  const [quickItemError, setQuickItemError] = useState('');
  const [quickItemForm, setQuickItemForm] = useState({
    code: '',
    name: '',
    category: 'ACCESSORY' as ItemCategory,
    brand: '',
    unit: 'Bộ',
    unitPrice: 0,
    minAlertQuantity: 0,
    location: '',
    notes: ''
  });

  const prevIsOpenRef = useRef(false);
  const bodyScrollRef = useRef<HTMLDivElement | null>(null);
  const lastRowRef = useRef<HTMLTableRowElement | null>(null);
  const shouldScrollToLastRowRef = useRef(false);

  // Initialize form ONLY when modal transitions from closed -> open (avoid wiping edits on live inventory updates)
  useEffect(() => {
    const justOpened = isOpen && !prevIsOpenRef.current;
    prevIsOpenRef.current = isOpen;

    if (!justOpened) return;

    setErrorMessage('');
    setIsQuickAddItemOpen(false);
    setQuickAddTargetRowIndex(null);
    setQuickItemError('');
    shouldScrollToLastRowRef.current = false;

    if (editingReceipt) {
      setReceiptCode(editingReceipt.receiptCode);
      setDate(editingReceipt.date || getTodayLocalISO());
      const matchedSup =
        (editingReceipt.supplierId && suppliers.find(s => s.id === editingReceipt.supplierId)) ||
        suppliers.find(s => s.name.trim().toLowerCase() === (editingReceipt.supplierName || '').trim().toLowerCase()) ||
        null;
      setSelectedSupplierId(matchedSup ? matchedSup.id : (suppliers[0]?.id || ''));
      setDelivererName(editingReceipt.delivererName || '');
      setWarehouseName(editingReceipt.warehouseName || 'Kho chính 3TGE');
      setWarehouseLocation(editingReceipt.warehouseLocation || '');
      setDebitAccount(editingReceipt.debitAccount || '156');
      setCreditAccount(editingReceipt.creditAccount || '331');
      setPdfDocuments(editingReceipt.pdfDocuments || []);
      setReason(editingReceipt.reason || '');
      setVatRate(Number(editingReceipt.vatRate) || 0);
      setStorekeeperName(editingReceipt.storekeeperName || '');
      setChiefAccountantName(editingReceipt.chiefAccountantName || '');
      setGeneralNotes(editingReceipt.notes || '');
      setIsPaid(isGoodsReceiptPaid(editingReceipt));
      setPaymentMethod(editingReceipt.paymentMethod === 'Tiền mặt' ? 'Tiền mặt' : 'Chuyển khoản');

      const mappedRows: FormReceiptItem[] = (editingReceipt.items || []).map((it, idx) => {
        const matchedInv =
          inventoryById.get(it.itemId) ||
          sortedInventory.find(inv => (inv.code || '').trim().toUpperCase() === (it.itemCode || '').trim().toUpperCase());
        const actualQty = roundQty(Math.max(0, Number(it.actualQuantity) || 0));
        const docQty = roundQty(Math.max(0, Number(it.docQuantity ?? it.actualQuantity) || 0));
        const unitPrice = Math.max(0, Number(it.unitPrice) || 0);
        return {
          key: `edit_${idx}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          itemId: matchedInv?.id || '',
          specification: it.specification || '',
          docQuantity: docQty,
          actualQuantity: actualQty,
          unitPrice,
          totalAmount: Math.round(actualQty * unitPrice),
          notes: it.notes || ''
        };
      });
      setItems(mappedRows.length > 0 ? mappedRows : [createCatalogRow(sortedInventory[0] || null)]);
      return;
    }

    setDate(getTodayLocalISO());
    setDelivererName('');
    setWarehouseName('Kho chính 3TGE');
    setWarehouseLocation('');
    setDebitAccount('156');
    setCreditAccount('331');
    setReason('Nhập hàng mua mới từ nhà cung cấp bổ sung tồn kho');
    setVatRate(0);
    setStorekeeperName('');
    setChiefAccountantName('');
    setGeneralNotes('');
    setIsPaid(false);
    setPaymentMethod('Chuyển khoản');

    const initialCatalogItem =
      (preselectedItem && inventoryById.get(preselectedItem.id)) || sortedInventory[0] || null;
    setItems([createCatalogRow(initialCatalogItem)]);
  }, [isOpen, editingReceipt, preselectedItem, inventoryById, sortedInventory, suppliers]);

  // If the modal opened before Firestore finished loading inventory, auto-bind the single empty placeholder row once loaded
  useEffect(() => {
    if (!isOpen || isEditMode || sortedInventory.length === 0) return;
    setItems((prev) => {
      if (prev.length !== 1 || prev[0].itemId) return prev;
      const defaultItem =
        (preselectedItem && inventoryById.get(preselectedItem.id)) || sortedInventory[0];
      const price = Math.max(0, Number(defaultItem.unitPrice) || 0);
      const nextPrice = prev[0].unitPrice > 0 ? prev[0].unitPrice : price;
      return [
        {
          ...prev[0],
          itemId: defaultItem.id,
          unitPrice: nextPrice,
          totalAmount: Math.round(prev[0].actualQuantity * nextPrice)
        }
      ];
    });
  }, [isOpen, isEditMode, sortedInventory, inventoryById, preselectedItem]);

  // Smoothly reveal newly appended row
  useEffect(() => {
    if (shouldScrollToLastRowRef.current && lastRowRef.current) {
      lastRowRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      shouldScrollToLastRowRef.current = false;
    }
  }, [items.length]);

  // Clear attached draft PDFs only when modal closes
  useEffect(() => {
    if (!isOpen) {
      setPdfDocuments([]);
      setPdfUploading(false);
    }
  }, [isOpen]);

  // Keep auto-generated receipt code synced while modal is open in CREATE mode
  useEffect(() => {
    if (isOpen && !isEditMode && !isSubmitting) {
      setReceiptCode(generateNextReceiptCode());
    }
  }, [isOpen, isEditMode, isSubmitting, generateNextReceiptCode]);

  // Keep selectedSupplierId strictly matched to an existing supplier in catalog
  useEffect(() => {
    if (!isOpen || suppliers.length === 0) {
      setSelectedSupplierId('');
      return;
    }
    setSelectedSupplierId(prev => {
      if (suppliers.some(s => s.id === prev)) return prev;
      if (editingReceipt) {
        const match =
          (editingReceipt.supplierId && suppliers.find(s => s.id === editingReceipt.supplierId)) ||
          suppliers.find(s => s.name.trim().toLowerCase() === (editingReceipt.supplierName || '').trim().toLowerCase());
        if (match) return match.id;
      }
      return suppliers[0].id;
    });
  }, [isOpen, suppliers, editingReceipt]);

  // Handle supplier change (only accepts suppliers existing in catalog)
  const handleSupplierSelect = (supId: string) => {
    const found = suppliers.find(s => s.id === supId);
    setSelectedSupplierId(found ? found.id : '');
  };

  const handleOpenQuickAddItem = (rowIndex: number | null) => {
    if (!canCreateCatalogItem) return;
    setQuickAddTargetRowIndex(rowIndex);
    setQuickItemForm({
      code: generateNextItemCode(),
      name: '',
      category: 'ACCESSORY',
      brand: '',
      unit: 'Bộ',
      unitPrice: 0,
      minAlertQuantity: 0,
      location: warehouseLocation.trim(),
      notes: ''
    });
    setQuickItemError('');
    setIsQuickAddItemOpen(true);
  };

  const handleSaveQuickItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canCreateCatalogItem) return;

    const trimmedName = quickItemForm.name.trim();
    const trimmedCode = (quickItemForm.code || generateNextItemCode()).trim().toUpperCase();
    const trimmedUnit = quickItemForm.unit.trim() || 'Cái';

    if (!trimmedName) {
      setQuickItemError('Vui lòng nhập tên vật tư hàng hóa.');
      return;
    }

    const dupCode = inventory.find((i) => (i.code || '').trim().toUpperCase() === trimmedCode);
    if (dupCode) {
      setQuickItemError(`Mã vật tư [${trimmedCode}] đã tồn tại trong danh mục.`);
      return;
    }

    const dupName = inventory.find(
      (i) => (i.name || '').trim().toLowerCase() === trimmedName.toLowerCase()
    );
    if (dupName) {
      setQuickItemError(`Vật tư [${dupName.code}] "${dupName.name}" đã tồn tại trong danh mục.`);
      return;
    }

    setIsSavingQuickItem(true);
    setQuickItemError('');
    try {
      const created = await addInventoryItem({
        code: trimmedCode,
        name: trimmedName,
        category: quickItemForm.category,
        brand: quickItemForm.brand.trim().toUpperCase(),
        unit: trimmedUnit,
        stockQuantity: 0, // Tồn kho sẽ được cộng tự động khi lưu phiếu nhập kho
        minAlertQuantity: Math.max(0, Number(quickItemForm.minAlertQuantity) || 0),
        unitPrice: Math.max(0, Number(quickItemForm.unitPrice) || 0),
        location: quickItemForm.location.trim(),
        notes: quickItemForm.notes.trim()
      });

      const createdPrice = Math.max(0, Number(created.unitPrice) || 0);
      setItems((prev) => {
        if (prev.length === 0) return [createCatalogRow(created)];
        const targetIdx =
          quickAddTargetRowIndex !== null && quickAddTargetRowIndex < prev.length
            ? quickAddTargetRowIndex
            : prev.findIndex((r) => !r.itemId);
        if (targetIdx < 0) return [...prev, createCatalogRow(created)];
        return prev.map((row, idx) =>
          idx === targetIdx
            ? {
                ...row,
                itemId: created.id,
                unitPrice: createdPrice,
                totalAmount: Math.round(row.actualQuantity * createdPrice)
              }
            : row
        );
      });

      setErrorMessage('');
      setIsQuickAddItemOpen(false);
      setQuickAddTargetRowIndex(null);
    } catch (err: any) {
      setQuickItemError(err.message || 'Lỗi khi lưu vật tư vào danh mục.');
    } finally {
      setIsSavingQuickItem(false);
    }
  };

  const handleGoToItemCatalog = () => {
    if (!canViewCatalog) return;
    setIsQuickAddItemOpen(false);
    onClose();
    window.dispatchEvent(
      new CustomEvent('navigate-tab', { detail: { tab: 'catalog', subTab: 'items' } })
    );
  };

  // Add new item row strictly bound to Danh mục vật tư hàng hóa
  const handleAddRow = () => {
    setErrorMessage('');
    shouldScrollToLastRowRef.current = true;
    setItems((prev) => {
      if (sortedInventory.length > 0) {
        const defaultItem =
          sortedInventory.find((i) => !prev.some((row) => row.itemId === i.id)) ||
          sortedInventory[0];
        return [...prev, createCatalogRow(defaultItem)];
      }
      return [...prev, createCatalogRow(null)];
    });
  };

  // Remove row
  const handleRemoveRow = (index: number) => {
    if (items.length <= 1) {
      setErrorMessage('Phiếu nhập kho phải có ít nhất 1 mặt hàng!');
      bodyScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    setErrorMessage('');
    setItems((prev) => prev.filter((_, idx) => idx !== index));
  };

  // Update item selection strictly from Danh mục vật tư hàng hóa
  const handleItemSelectChange = (index: number, selectedId: string) => {
    setErrorMessage('');
    if (selectedId === '__ADD_NEW_ITEM__') {
      if (canCreateCatalogItem) handleOpenQuickAddItem(index);
      return;
    }

    if (!selectedId) {
      setItems((prev) =>
        prev.map((row, idx) =>
          idx === index ? { ...row, itemId: '', unitPrice: 0, totalAmount: 0 } : row
        )
      );
      return;
    }

    const it = inventoryById.get(selectedId);
    if (!it) return;

    setItems((prev) =>
      prev.map((row, idx) => {
        if (idx !== index) return row;
        const price = Math.max(0, Number(it.unitPrice) || 0);
        return {
          ...row,
          itemId: it.id,
          unitPrice: price,
          totalAmount: Math.round(price * row.actualQuantity)
        };
      })
    );
  };

  // Update row fields & auto-recalculate total amount (Col 4 = Col 2 x Col 3)
  const handleRowChange = <K extends keyof FormReceiptItem>(
    index: number,
    field: K,
    value: FormReceiptItem[K]
  ) => {
    setItems((prev) =>
      prev.map((row, idx) => {
        if (idx !== index) return row;
        const updated: FormReceiptItem = { ...row, [field]: value };

        if (field === 'actualQuantity' || field === 'unitPrice') {
          const qty =
            field === 'actualQuantity'
              ? Math.max(0, Number(value) || 0)
              : row.actualQuantity;
          const price =
            field === 'unitPrice'
              ? Math.max(0, Number(value) || 0)
              : row.unitPrice;
          updated.totalAmount = Math.round(qty * price);
        }
        return updated;
      })
    );
  };

  // Calculations
  const totalDocQuantity = useMemo(
    () => roundQty(items.reduce((acc, row) => acc + Math.max(0, Number(row.docQuantity) || 0), 0)),
    [items]
  );

  const totalQuantity = useMemo(
    () => roundQty(items.reduce((acc, row) => acc + Math.max(0, Number(row.actualQuantity) || 0), 0)),
    [items]
  );

  const subtotalAmount = useMemo(
    () => items.reduce((acc, row) => acc + (Number(row.totalAmount) || 0), 0),
    [items]
  );

  const vatAmount = useMemo(
    () => Math.round((subtotalAmount * Math.max(0, vatRate)) / 100),
    [subtotalAmount, vatRate]
  );

  const totalDetail = useMemo(
    () => roundVoucherTotalDetail(subtotalAmount + vatAmount),
    [subtotalAmount, vatAmount]
  );

  const totalAmount = totalDetail.roundedAmount;
  const roundingAdjustment = totalDetail.adjustment;

  const showValidationError = (msg: string) => {
    setErrorMessage(msg);
    bodyScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Submit Handler
  const handleSubmit = async (andPrint: boolean = false) => {
    if (!canImport) return;
    if (isLockedPaid) {
      showValidationError('Phiếu nhập kho đã thanh toán, không thể chỉnh sửa!');
      return;
    }
    if (!date) {
      showValidationError('Vui lòng chọn ngày nhập kho!');
      return;
    }
    if (!selectedSupplier) {
      showValidationError('Vui lòng chọn nhà cung cấp hợp lệ từ danh mục nhà cung cấp!');
      return;
    }
    if (items.length === 0) {
      showValidationError('Phiếu nhập kho cần có ít nhất 1 mặt hàng!');
      return;
    }

    const validatedRows: Array<{ row: FormReceiptItem; catalogItem: InventoryItem }> = [];

    for (let idx = 0; idx < items.length; idx++) {
      const row = items[idx];
      const lineNo = idx + 1;
      const catalogItem = row.itemId ? inventoryById.get(row.itemId) : undefined;

      if (!catalogItem) {
        showValidationError(
          `Dòng ${lineNo}: Vui lòng chọn vật tư hợp lệ từ Danh mục vật tư hàng hóa!`
        );
        return;
      }
      if (row.docQuantity < 0 || Number.isNaN(row.docQuantity)) {
        showValidationError(
          `Dòng ${lineNo} [${catalogItem.code}]: Số lượng theo chứng từ không hợp lệ!`
        );
        return;
      }
      if (!row.actualQuantity || row.actualQuantity <= 0 || Number.isNaN(row.actualQuantity)) {
        showValidationError(
          `Dòng ${lineNo} [${catalogItem.code} - ${catalogItem.name}]: Số lượng thực nhập phải lớn hơn 0!`
        );
        return;
      }
      if (row.unitPrice < 0 || Number.isNaN(row.unitPrice)) {
        showValidationError(
          `Dòng ${lineNo} [${catalogItem.code}]: Đơn giá nhập không được âm!`
        );
        return;
      }
      validatedRows.push({ row, catalogItem });
    }

    setErrorMessage('');
    setIsSubmitting(true);

    try {
      const receiptItems: GoodsReceiptItem[] = validatedRows.map(({ row, catalogItem }) => {
        const actualQty = roundQty(Math.max(0, Number(row.actualQuantity) || 0));
        const docQty = roundQty(Math.max(0, Number(row.docQuantity) || 0));
        const unitPrice = Math.max(0, Number(row.unitPrice) || 0);
        return {
          itemId: catalogItem.id,
          itemCode: catalogItem.code,
          itemName: catalogItem.name,
          category: catalogItem.category,
          brand: (catalogItem.brand || '').trim() || undefined,
          specification: row.specification.trim() || undefined,
          unit: catalogItem.unit || 'Cái',
          docQuantity: docQty,
          actualQuantity: actualQty,
          unitPrice,
          totalAmount: Math.round(actualQty * unitPrice),
          notes: row.notes.trim() || undefined
        };
      });

      const payload = {
        date,
        supplierId: selectedSupplier.id,
        supplierName: selectedSupplier.name.trim(),
        supplierPhone: (selectedSupplier.phone || '').trim(),
        supplierAddress: (selectedSupplier.address || '').trim(),
        supplierTaxCode: (selectedSupplier.taxCode || '').trim(),
        delivererName: delivererName.trim() || 'Đại diện nhà cung cấp',
        warehouseName: warehouseName.trim(),
        warehouseLocation: warehouseLocation.trim() || undefined,
        debitAccount: debitAccount.trim() || undefined,
        creditAccount: creditAccount.trim() || undefined,
        pdfDocuments: canViewPdf ? pdfDocuments : [],
        reason: reason.trim(),
        items: receiptItems,
        totalQuantity,
        subtotalAmount,
        vatRate,
        vatAmount,
        totalAmount,
        isPaid,
        paymentMethod: isPaid ? paymentMethod : undefined,
        storekeeperName: storekeeperName.trim() || undefined,
        chiefAccountantName: chiefAccountantName.trim() || undefined,
        notes: generalNotes.trim()
      };

      const saved = editingReceipt
        ? await updateGoodsReceipt(editingReceipt.id, payload)
        : await recordGoodsReceipt({
            ...payload,
            createdBy: currentUser?.fullName || 'Thủ kho 3TGE'
          });

      setIsSubmitting(false);
      onClose();

      if (andPrint && onSavedAndPrint) {
        onSavedAndPrint(saved);
      } else if (onSaved) {
        onSaved(saved, Boolean(editingReceipt));
      }
    } catch (err: any) {
      setIsSubmitting(false);
      showValidationError(err.message || 'Lỗi khi lưu phiếu nhập kho');
    }
  };

  if (!isOpen || !canImport) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-900/70 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-6xl my-4 overflow-hidden flex flex-col max-h-[95vh]">
        
        {/* Header */}
        <div className="bg-gradient-to-r from-teal-700 via-emerald-700 to-teal-800 text-white px-5 py-3.5 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-white/15 text-white flex items-center justify-center border border-white/20">
              {isEditMode ? (
                <Pencil className="w-5 h-5 text-emerald-200" />
              ) : (
                <PackageCheck className="w-5 h-5 text-emerald-200" />
              )}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-extrabold text-base text-white tracking-tight">
                  {isEditMode
                    ? `Chỉnh Sửa Phiếu Nhập Kho [${editingReceipt?.receiptCode}]`
                    : 'Lập Phiếu Nhập Kho Đa Mặt Hàng'}
                </h3>
                <span className="bg-emerald-400/20 text-emerald-200 border border-emerald-300/30 text-[10px] font-bold px-2 py-0.5 rounded-full">
                  Mẫu 01 - VT
                </span>
              </div>
              <p className="text-xs text-emerald-100/80">
                {isEditMode
                  ? 'Chỉ chỉnh sửa được khi phiếu chưa thanh toán &bull; Đánh dấu Đã thanh toán để cộng tồn kho và khóa sửa'
                  : 'Mặc định lưu Chưa thanh toán (chưa cộng tồn kho, được phép sửa) &bull; Chọn Đã thanh toán để cộng tồn kho ngay'}
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 text-white/70 hover:text-white rounded-lg hover:bg-white/10 transition"
            title="Đóng cửa sổ"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div ref={bodyScrollRef} className="p-4 sm:p-6 overflow-y-auto space-y-4 text-xs">
          
          {/* Locked Paid Warning */}
          {isLockedPaid && (
            <div className="p-3 rounded-lg bg-amber-50 border border-amber-300 text-amber-900 flex items-center gap-2 font-semibold">
              <Lock className="w-4 h-4 shrink-0 text-amber-700" />
              <span>Phiếu nhập kho này đã thanh toán nên đã bị khóa, không thể chỉnh sửa nội dung.</span>
            </div>
          )}

          {/* Error Banner */}
          {errorMessage && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 flex items-center gap-2 font-medium">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          {/* Section 1: Thông tin chung phiếu nhập */}
          <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-3">
            <div className="font-bold text-slate-800 text-xs uppercase flex items-center gap-1.5">
              <FileText className="w-4 h-4 text-emerald-600" />
              <span>1. Thông Tin Chung Của Phiếu Nhập Kho</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {/* Mã phiếu */}
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Mã Phiếu Nhập <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={receiptCode}
                  readOnly
                  disabled
                  title="Mã phiếu nhập được tạo tự động, không thể tự sửa"
                  className="w-full px-2.5 py-1.5 bg-slate-100 border border-slate-300 rounded-lg font-mono font-bold text-emerald-800 text-xs cursor-not-allowed disabled:opacity-100 focus:outline-none"
                  placeholder="PN0001"
                  required
                />
              </div>

              {/* Ngày nhập */}
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Ngày Nhập Kho <span className="text-rose-500">*</span>
                </label>
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg font-semibold text-slate-800 focus:outline-emerald-500 text-xs"
                  required
                />
              </div>

              {/* Nhà cung cấp */}
              <div className="lg:col-span-2">
                <label className="block font-bold text-slate-700 mb-1 flex items-center justify-between">
                  <span>Nhà Cung Cấp / Đối Tác Cung Ứng <span className="text-rose-500">*</span></span>
                  <span className="text-[10px] text-slate-400 font-normal">Chọn từ danh mục NCC</span>
                </label>
                <div className="flex gap-2">
                  <select
                    value={selectedSupplierId}
                    onChange={(e) => handleSupplierSelect(e.target.value)}
                    disabled={suppliers.length === 0}
                    className="w-1/2 px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg font-semibold text-slate-800 focus:outline-emerald-500 text-xs disabled:bg-slate-100 disabled:text-slate-500 disabled:cursor-not-allowed"
                    required
                  >
                    {suppliers.length === 0 ? (
                      <option value="">-- Chưa có NCC trong danh mục --</option>
                    ) : (
                      suppliers.map(s => (
                        <option key={s.id} value={s.id}>
                          [{s.code}] {s.name}
                        </option>
                      ))
                    )}
                  </select>
                  <input
                    type="text"
                    value={supplierName}
                    readOnly
                    disabled
                    title="Tên nhà cung cấp tự động lấy theo mã NCC đã chọn, không thể tự sửa"
                    placeholder="Tự động theo mã NCC..."
                    className="w-1/2 px-2.5 py-1.5 bg-slate-100 border border-slate-300 rounded-lg font-bold text-slate-700 text-xs cursor-not-allowed disabled:opacity-100 focus:outline-none"
                    required
                  />
                </div>
              </div>
            </div>

            {/* Sub row: SĐT, Người giao, Kho nhập */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-1">
              <div>
                <label className="block font-semibold text-slate-600 mb-1">SĐT & MST Nhà Cung Cấp</label>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={supplierPhone}
                    readOnly
                    disabled
                    title="SĐT tự động lấy theo mã NCC đã chọn, không thể tự sửa"
                    placeholder="Chưa có SĐT"
                    className="w-1/2 px-2 py-1.5 bg-slate-100 border border-slate-300 rounded-lg text-slate-700 text-xs font-mono cursor-not-allowed disabled:opacity-100 focus:outline-none"
                  />
                  <input
                    type="text"
                    value={supplierTaxCode}
                    readOnly
                    disabled
                    title="Mã số thuế tự động lấy theo mã NCC đã chọn, không thể tự sửa"
                    placeholder="Chưa có MST"
                    className="w-1/2 px-2 py-1.5 bg-slate-100 border border-slate-300 rounded-lg text-slate-700 text-xs font-mono cursor-not-allowed disabled:opacity-100 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-600 mb-1">Họ Tên Người Giao Hàng</label>
                <input
                  type="text"
                  value={delivererName}
                  onChange={(e) => setDelivererName(e.target.value)}
                  placeholder="VD: Nguyễn Văn Tài (Tài xế giao hàng)"
                  className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-slate-800 text-xs"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-600 mb-1">Nhập Tại Kho Hàng</label>
                <select
                  value={warehouseName}
                  onChange={(e) => setWarehouseName(e.target.value)}
                  className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg font-bold text-slate-800 text-xs"
                >
                  <option value="Kho chính 3TGE">Kho chính 3TGE</option>
                  <option value="Kho A - Thiết Bị Inverter & Pin Lưu Trữ">Kho A - Inverter & Pin Lưu Trữ</option>
                  <option value="Kho B - Bãi Tấm Pin & Dàn Khung Nhôm">Kho B - Tấm Pin & Dàn Khung</option>
                  <option value="Kho C - Phụ Kiện & Cáp Điện DC">Kho C - Phụ Kiện & Cáp DC</option>
                </select>
              </div>
            </div>

            {/* Địa chỉ NCC, Địa điểm kho & Định khoản kế toán (Mẫu 01-VT) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 pt-1">
              <div className="lg:col-span-5">
                <label className="block font-semibold text-slate-600 mb-1">Địa Chỉ Nhà Cung Cấp</label>
                <input
                  type="text"
                  value={supplierAddress}
                  readOnly
                  disabled
                  title="Địa chỉ tự động lấy theo mã NCC đã chọn, không thể tự sửa"
                  placeholder="Chưa có địa chỉ"
                  className="w-full px-2.5 py-1.5 bg-slate-100 border border-slate-300 rounded-lg text-slate-700 text-xs cursor-not-allowed disabled:opacity-100 focus:outline-none"
                />
              </div>
              <div className="lg:col-span-3">
                <label className="block font-semibold text-slate-600 mb-1">Địa Điểm Kho</label>
                <input
                  type="text"
                  value={warehouseLocation}
                  onChange={(e) => setWarehouseLocation(e.target.value)}
                  placeholder="VD: Kệ A1, Kho vật tư..."
                  className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-slate-800 text-xs"
                />
              </div>
              <div className="lg:col-span-2">
                <label className="block font-semibold text-slate-600 mb-1">Nợ TK</label>
                <input
                  type="text"
                  list="vn-debit-accounts"
                  value={debitAccount}
                  onChange={(e) => setDebitAccount(e.target.value)}
                  placeholder="152, 156"
                  className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg font-mono font-semibold text-slate-800 text-xs"
                />
                <datalist id="vn-debit-accounts">
                  <option value="152" />
                  <option value="153" />
                  <option value="155" />
                  <option value="156" />
                  <option value="152, 156" />
                </datalist>
              </div>
              <div className="lg:col-span-2">
                <label className="block font-semibold text-slate-600 mb-1">Có TK</label>
                <input
                  type="text"
                  list="vn-credit-accounts"
                  value={creditAccount}
                  onChange={(e) => setCreditAccount(e.target.value)}
                  placeholder="331, 111"
                  className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg font-mono font-semibold text-slate-800 text-xs"
                />
                <datalist id="vn-credit-accounts">
                  <option value="331" />
                  <option value="111" />
                  <option value="112" />
                  <option value="141" />
                  <option value="331, 111" />
                </datalist>
              </div>
            </div>

            {/* Trạng thái thanh toán (ảnh hưởng tính tồn kho & quyền sửa phiếu) */}
            <div className="pt-1">
              <label className="block font-bold text-slate-700 mb-1.5">
                Trạng Thái Thanh Toán <span className="text-rose-500">*</span>
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={isLockedPaid}
                  onClick={() => setIsPaid(false)}
                  className={`flex items-start gap-2.5 p-2.5 rounded-lg border text-left transition cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
                    !isPaid
                      ? 'bg-amber-50 border-amber-400 text-amber-950 ring-1 ring-amber-300'
                      : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <Clock className={`w-4 h-4 mt-0.5 shrink-0 ${!isPaid ? 'text-amber-600' : 'text-slate-400'}`} />
                  <div>
                    <div className="font-bold text-xs">Chưa thanh toán</div>
                    <div className="text-[10.5px] opacity-80">
                      Số lượng nhập chưa tính vào tồn kho &bull; Cho phép sửa phiếu
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  disabled={isLockedPaid}
                  onClick={() => setIsPaid(true)}
                  className={`flex items-start gap-2.5 p-2.5 rounded-lg border text-left transition cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
                    isPaid
                      ? 'bg-emerald-50 border-emerald-500 text-emerald-950 ring-1 ring-emerald-300'
                      : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <CheckCircle2 className={`w-4 h-4 mt-0.5 shrink-0 ${isPaid ? 'text-emerald-600' : 'text-slate-400'}`} />
                  <div>
                    <div className="font-bold text-xs">Đã thanh toán</div>
                    <div className="text-[10.5px] opacity-80">
                      Cộng tồn kho, tự động tạo Phiếu chi (Mẫu 02-TT) &bull; Khóa sửa sau khi lưu
                    </div>
                  </div>
                </button>
              </div>

              {isPaid && (
                <div className="mt-2.5 p-2.5 rounded-lg bg-emerald-50/70 border border-emerald-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="text-[11px] text-emerald-900">
                    <span className="font-bold">Hình thức thanh toán (tạo Phiếu chi Mẫu số 02 - TT):</span>{' '}
                    <span className="text-emerald-700">Quỹ tiền sẽ tự động giảm tương ứng khi lưu.</span>
                  </div>
                  <select
                    value={paymentMethod}
                    disabled={isLockedPaid}
                    onChange={(e) => setPaymentMethod(e.target.value as 'Tiền mặt' | 'Chuyển khoản')}
                    className="px-2.5 py-1.5 bg-white border border-emerald-300 rounded-lg text-slate-900 font-semibold text-xs shrink-0 disabled:opacity-60"
                  >
                    <option value="Chuyển khoản">Chuyển khoản (Có TK 112)</option>
                    <option value="Tiền mặt">Tiền mặt (Có TK 111)</option>
                  </select>
                </div>
              )}
            </div>

            {/* Lý do nhập kho */}
            <div className="pt-1">
              <label className="block font-semibold text-slate-600 mb-1">Lý Do Nhập Kho</label>
              <input
                type="text"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="VD: Nhập vật tư phục vụ dự án công trình..."
                className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-slate-800 text-xs"
              />
            </div>

            {/* File PDF Hóa Đơn đính kèm (giống mục khách hàng - chọn nhiều file .pdf) */}
            <div className="pt-1">
              <InvoicePdfManager
                documents={pdfDocuments}
                onChange={setPdfDocuments}
                disabled={isSubmitting}
                onError={setErrorMessage}
                onUploadingChange={setPdfUploading}
              />
            </div>
          </div>

          {/* Section 2: Bảng chi tiết nhiều mặt hàng (chuẩn Mẫu 01 - VT) */}
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden space-y-2.5 p-3 sm:p-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="font-bold text-slate-800 text-xs uppercase flex items-center gap-1.5">
                <Boxes className="w-4 h-4 text-emerald-600" />
                <span>2. Danh Sách Các Mặt Hàng Nhập Kho ({items.length} mặt hàng)</span>
              </div>

              <button
                type="button"
                onClick={handleAddRow}
                className="px-3 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 text-emerald-800 font-bold text-xs flex items-center gap-1.5 self-start sm:self-auto transition cursor-pointer active:scale-95"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Thêm Mặt Hàng Vào Phiếu</span>
              </button>
            </div>

            {sortedInventory.length === 0 && (
              <div className="px-3 py-2 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-[11px] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-start gap-2">
                  <Info className="w-3.5 h-3.5 mt-0.5 shrink-0 text-amber-700" />
                  <span>
                    Danh mục vật tư hàng hóa hiện chưa có mặt hàng nào. Dữ liệu mặt hàng trên phiếu được lấy trực tiếp từ{' '}
                    <strong>Danh mục vật tư hàng hóa</strong>.
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0 pl-5 sm:pl-0">
                  {canCreateCatalogItem && (
                    <button
                      type="button"
                      onClick={() => handleOpenQuickAddItem(items.length > 0 ? 0 : null)}
                      className="px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer transition"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Thêm vào Danh mục VT</span>
                    </button>
                  )}
                  {canViewCatalog && (
                    <button
                      type="button"
                      onClick={handleGoToItemCatalog}
                      className="px-2.5 py-1 rounded-md bg-white hover:bg-amber-100 border border-amber-300 text-amber-900 font-semibold text-[11px] inline-flex items-center gap-1 cursor-pointer transition"
                    >
                      <ExternalLink className="w-3 h-3" />
                      <span>Mở Danh mục Vật tư</span>
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Multi-item Table (Mẫu 01 - VT) */}
            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-100 text-slate-700 font-bold uppercase text-[10px] tracking-wider">
                    <th rowSpan={2} className="py-2 px-1.5 w-8 text-center border-b border-r border-slate-200">
                      STT
                    </th>
                    <th rowSpan={2} className="py-2 px-2 min-w-[260px] border-b border-r border-slate-200">
                      Tên, nhãn hiệu, quy cách, phẩm chất vật tư
                    </th>
                    <th rowSpan={2} className="py-2 px-1.5 w-24 text-center border-b border-r border-slate-200">
                      Mã số
                    </th>
                    <th rowSpan={2} className="py-2 px-1.5 w-18 text-center border-b border-r border-slate-200">
                      ĐVT
                    </th>
                    <th colSpan={2} className="py-1 px-1.5 text-center border-b border-r border-slate-200">
                      Số lượng
                    </th>
                    <th rowSpan={2} className="py-2 px-2 w-28 text-right border-b border-r border-slate-200">
                      Đơn giá (đ)
                    </th>
                    <th rowSpan={2} className="py-2 px-2 w-32 text-right border-b border-r border-slate-200">
                      Thành tiền (đ)
                    </th>
                    <th rowSpan={2} className="py-2 px-2 min-w-[120px] border-b border-r border-slate-200">
                      Ghi chú
                    </th>
                    <th rowSpan={2} className="py-2 px-1 w-9 text-center border-b border-slate-200">
                      Xóa
                    </th>
                  </tr>
                  <tr className="bg-slate-100 text-slate-700 font-bold text-[10px]">
                    <th className="py-1 px-1 w-18 text-center border-b border-r border-slate-200">
                      Chứng từ
                    </th>
                    <th className="py-1 px-1 w-18 text-center border-b border-r border-slate-200">
                      Thực nhập
                    </th>
                  </tr>
                  <tr className="bg-slate-50 text-center italic text-[10px] text-slate-500 border-b border-slate-200">
                    <td className="py-0.5 border-r border-slate-200">A</td>
                    <td className="py-0.5 border-r border-slate-200">B</td>
                    <td className="py-0.5 border-r border-slate-200">C</td>
                    <td className="py-0.5 border-r border-slate-200">D</td>
                    <td className="py-0.5 border-r border-slate-200">1</td>
                    <td className="py-0.5 border-r border-slate-200">2</td>
                    <td className="py-0.5 border-r border-slate-200">3</td>
                    <td className="py-0.5 border-r border-slate-200">4 = 2 × 3</td>
                    <td className="py-0.5 border-r border-slate-200">E</td>
                    <td className="py-0.5"></td>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {items.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="py-6 px-4 text-center text-slate-500">
                        <p className="mb-2">Chưa có mặt hàng nào trong phiếu nhập kho.</p>
                        <button
                          type="button"
                          onClick={handleAddRow}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Thêm Mặt Hàng Đầu Tiên</span>
                        </button>
                      </td>
                    </tr>
                  ) : (
                    items.map((row, idx) => {
                      const isLast = idx === items.length - 1;
                      const qtyDiff = roundQty((Number(row.actualQuantity) || 0) - (Number(row.docQuantity) || 0));
                      const matchedItem = row.itemId ? inventoryById.get(row.itemId) : undefined;

                      return (
                        <tr
                          key={row.key}
                          ref={isLast ? lastRowRef : null}
                          className="hover:bg-slate-50/70 align-top"
                        >
                          {/* A: STT */}
                          <td className="py-2 px-1.5 text-center font-bold text-slate-400 border-r border-slate-100">
                            {idx + 1}
                          </td>

                          {/* B: Tên, nhãn hiệu, quy cách, phẩm chất (100% từ Danh mục vật tư hàng hóa) */}
                          <td className="py-2 px-2 border-r border-slate-100 space-y-1">
                            <select
                              value={matchedItem ? matchedItem.id : ''}
                              onChange={(e) => handleItemSelectChange(idx, e.target.value)}
                              disabled={sortedInventory.length === 0 && !canCreateCatalogItem}
                              title="Chọn vật tư từ Danh mục vật tư hàng hóa"
                              className="w-full px-2 py-1 bg-white border border-slate-200 rounded font-semibold text-slate-900 text-xs focus:outline-emerald-500 disabled:bg-slate-100 disabled:text-slate-500 disabled:cursor-not-allowed"
                              required
                            >
                              {sortedInventory.length === 0 ? (
                                <option value="">
                                  -- Chưa có vật tư trong Danh mục vật tư hàng hóa --
                                </option>
                              ) : (
                                <>
                                  {!matchedItem && (
                                    <option value="">
                                      -- Chọn vật tư từ Danh mục vật tư hàng hóa --
                                    </option>
                                  )}
                                  {sortedInventory.map((inv) => (
                                    <option key={inv.id} value={inv.id}>
                                      [{inv.code}] {inv.name} (Tồn: {formatQty(inv.stockQuantity)} {inv.unit})
                                    </option>
                                  ))}
                                </>
                              )}
                              {canCreateCatalogItem && (
                                <option
                                  value="__ADD_NEW_ITEM__"
                                  className="text-emerald-700 font-bold bg-emerald-50"
                                >
                                  + Thêm mới vào Danh mục vật tư hàng hóa...
                                </option>
                              )}
                            </select>
                            <div className="flex items-center gap-1.5">
                              {matchedItem?.brand && (
                                <span className="text-[10px] text-slate-500 shrink-0">
                                  Hãng: <strong className="text-slate-700">{matchedItem.brand}</strong>
                                </span>
                              )}
                              <input
                                type="text"
                                value={row.specification}
                                onChange={(e) => handleRowChange(idx, 'specification', e.target.value)}
                                disabled={!matchedItem}
                                placeholder={
                                  matchedItem
                                    ? 'Quy cách, model (nếu có)...'
                                    : 'Vui lòng chọn vật tư từ danh mục'
                                }
                                className="w-full px-1.5 py-0.5 bg-slate-50 border border-slate-200 rounded text-[11px] text-slate-700 focus:bg-white focus:outline-emerald-500 disabled:text-slate-400 disabled:cursor-not-allowed"
                              />
                            </div>
                          </td>

                          {/* C: Mã số (tự động lấy từ Danh mục vật tư hàng hóa, khóa sửa) */}
                          <td className="py-2 px-1.5 text-center border-r border-slate-100">
                            <span
                              title="Mã số tự động lấy theo vật tư đã chọn trong danh mục"
                              className="inline-block px-1.5 py-1 bg-slate-100 border border-slate-200 rounded font-mono font-bold text-emerald-800 text-[11px]"
                            >
                              {matchedItem ? matchedItem.code : '—'}
                            </span>
                          </td>

                          {/* D: Đơn vị tính (tự động lấy từ Danh mục vật tư hàng hóa, khóa sửa) */}
                          <td className="py-2 px-1.5 text-center border-r border-slate-100">
                            <span
                              title="Đơn vị tính tự động lấy theo vật tư đã chọn trong danh mục"
                              className="inline-block py-1 font-bold text-slate-700 whitespace-nowrap"
                            >
                              {matchedItem ? matchedItem.unit : '—'}
                            </span>
                          </td>

                          {/* 1: SL Chứng từ */}
                          <td className="py-2 px-1 text-center border-r border-slate-100">
                            <input
                              type="number"
                              min="0"
                              step="any"
                              value={row.docQuantity}
                              onFocus={(e) => e.target.select()}
                              onChange={(e) => {
                                const parsed = e.target.value === '' ? 0 : parseFloat(e.target.value);
                                handleRowChange(
                                  idx,
                                  'docQuantity',
                                  Number.isNaN(parsed) ? 0 : Math.max(0, parsed)
                                );
                              }}
                              className="w-16 px-1 py-1 text-center bg-white border border-slate-200 rounded font-mono text-slate-700 text-xs focus:outline-emerald-500"
                            />
                          </td>

                          {/* 2: SL Thực nhập */}
                          <td className="py-2 px-1 text-center border-r border-slate-100">
                            <input
                              type="number"
                              min="0.01"
                              step="any"
                              value={row.actualQuantity}
                              onFocus={(e) => e.target.select()}
                              onChange={(e) => {
                                const parsed = e.target.value === '' ? 0 : parseFloat(e.target.value);
                                handleRowChange(
                                  idx,
                                  'actualQuantity',
                                  Number.isNaN(parsed) ? 0 : Math.max(0, parsed)
                                );
                              }}
                              className={`w-16 px-1 py-1 text-center bg-white border rounded font-mono font-black text-xs shadow-2xs focus:ring-1 ${
                                qtyDiff !== 0
                                  ? 'border-amber-400 text-amber-800 focus:ring-amber-500'
                                  : 'border-emerald-300 text-emerald-800 focus:ring-emerald-500'
                              }`}
                              required
                            />
                            {qtyDiff !== 0 && (
                              <div
                                className="mt-0.5 text-[9.5px] font-bold text-amber-700 flex items-center justify-center gap-0.5"
                                title="Chênh lệch giữa số lượng thực nhập và số lượng theo chứng từ"
                              >
                                <AlertTriangle className="w-2.5 h-2.5 shrink-0" />
                                <span>{qtyDiff > 0 ? `+${formatQty(qtyDiff)}` : formatQty(qtyDiff)}</span>
                              </div>
                            )}
                          </td>

                          {/* 3: Đơn giá */}
                          <td className="py-2 px-1.5 text-right border-r border-slate-100">
                            <input
                              type="text"
                              inputMode="numeric"
                              placeholder="0"
                              value={formatMoneyInput(row.unitPrice)}
                              onFocus={(e) => e.target.select()}
                              onChange={(e) => {
                                handleRowChange(
                                  idx,
                                  'unitPrice',
                                  parseMoneyInput(e.target.value)
                                );
                              }}
                              className="w-28 px-1.5 py-1 text-right bg-white border border-slate-200 rounded font-mono font-bold text-slate-800 text-xs focus:outline-emerald-500 placeholder:font-normal placeholder:text-slate-400"
                            />
                          </td>

                          {/* 4: Thành tiền */}
                          <td className="py-2 px-2 text-right font-mono font-black text-emerald-800 whitespace-nowrap border-r border-slate-100">
                            <div className="py-1">{row.totalAmount.toLocaleString('vi-VN')} đ</div>
                          </td>

                          {/* E: Ghi chú */}
                          <td className="py-2 px-1.5 border-r border-slate-100">
                            <input
                              type="text"
                              value={row.notes}
                              onChange={(e) => handleRowChange(idx, 'notes', e.target.value)}
                              placeholder="Serial, số lô..."
                              className="w-full px-1.5 py-1 bg-white border border-slate-200 rounded text-slate-700 text-[11px] focus:outline-emerald-500"
                            />
                          </td>

                          {/* Nút xóa */}
                          <td className="py-2 px-1 text-center">
                            <button
                              type="button"
                              onClick={() => handleRemoveRow(idx)}
                              disabled={items.length <= 1}
                              className="p-1 rounded text-rose-500 hover:text-rose-700 hover:bg-rose-50 disabled:opacity-30 disabled:cursor-not-allowed transition cursor-pointer"
                              title={
                                items.length <= 1
                                  ? 'Phiếu nhập kho cần ít nhất 1 mặt hàng'
                                  : 'Xóa mặt hàng này khỏi phiếu'
                              }
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
                {items.length > 0 && (
                  <tfoot>
                    <tr className="bg-slate-100 font-bold text-slate-900 border-t-2 border-slate-300">
                      <td colSpan={4} className="py-2 px-2 text-center uppercase text-[11px] border-r border-slate-200">
                        CỘNG
                      </td>
                      <td className="py-2 px-1 text-center font-mono border-r border-slate-200">
                        {formatQty(totalDocQuantity)}
                      </td>
                      <td className="py-2 px-1 text-center font-mono text-emerald-900 border-r border-slate-200">
                        {formatQty(totalQuantity)}
                      </td>
                      <td className="py-2 px-2 text-center text-slate-400 border-r border-slate-200">
                        x
                      </td>
                      <td className="py-2 px-2 text-right font-mono font-black text-emerald-900 whitespace-nowrap border-r border-slate-200">
                        {subtotalAmount.toLocaleString('vi-VN')} đ
                      </td>
                      <td colSpan={2} className="py-2 px-1"></td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>

            {/* Table bottom button */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={handleAddRow}
                className="text-xs text-emerald-700 font-bold hover:underline flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Thêm mặt hàng khác</span>
              </button>

              <div className="text-right text-xs text-slate-500">
                Tổng cộng <strong>{items.length}</strong> dòng mặt hàng trong phiếu
              </div>
            </div>
          </div>

          {/* Section 3: Tổng kết, Thuế GTGT & Đọc tiền thành chữ */}
          <div className="bg-emerald-50/80 p-4 rounded-xl border border-emerald-200 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
            <div className="space-y-1.5 flex-1">
              <div className="flex flex-wrap items-center gap-3 text-xs text-emerald-950 font-bold">
                <div className="flex items-center gap-1.5">
                  <span className="text-slate-600 font-semibold">Tổng SL chứng từ:</span>
                  <span className="font-mono font-bold text-slate-800 px-2 py-0.5 bg-white rounded-md border border-slate-200">
                    {formatQty(totalDocQuantity)}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span>Tổng SL thực nhập:</span>
                  <span className="font-mono text-sm font-black text-emerald-800 px-2 py-0.5 bg-white rounded-md border border-emerald-300">
                    {formatQty(totalQuantity)}
                  </span>
                </div>
                {totalQuantity !== totalDocQuantity && (
                  <span className="text-[11px] font-semibold text-amber-700 inline-flex items-center gap-1">
                    <AlertTriangle className="w-3 h-3" />
                    Chênh lệch: {totalQuantity > totalDocQuantity ? '+' : ''}
                    {formatQty(totalQuantity - totalDocQuantity)}
                  </span>
                )}
              </div>
              <div className="text-xs text-slate-700">
                <strong>Tổng số tiền (bằng chữ):</strong>{' '}
                <span className="italic text-emerald-900 font-semibold">
                  {numberToWordsVN(totalAmount)}
                </span>
              </div>
              <div className="text-[11px] text-slate-600">
                <strong>Số chứng từ gốc kèm theo:</strong>{' '}
                {pdfDocuments.length > 0
                  ? `${String(pdfDocuments.length).padStart(2, '0')} file hóa đơn PDF`
                  : 'Chưa đính kèm file PDF'}
              </div>
            </div>

            <div className="w-full lg:w-80 space-y-1.5 bg-white/80 border border-emerald-200 rounded-lg p-3 shrink-0">
              <div className="flex items-center justify-between text-xs text-slate-700">
                <span className="font-semibold">Cộng tiền hàng:</span>
                <span className="font-mono font-bold text-slate-900">
                  {subtotalAmount.toLocaleString('vi-VN')} đ
                </span>
              </div>
              <div className="flex items-center justify-between text-xs text-slate-700 gap-2">
                <div className="flex items-center gap-1.5">
                  <span className="font-semibold">Thuế GTGT (VAT):</span>
                  <select
                    value={vatRate}
                    onChange={(e) => setVatRate(Number(e.target.value) || 0)}
                    className="px-1.5 py-0.5 bg-white border border-slate-300 rounded font-mono font-bold text-slate-800 text-[11px]"
                  >
                    <option value={0}>0%</option>
                    <option value={5}>5%</option>
                    <option value={8}>8%</option>
                    <option value={10}>10%</option>
                  </select>
                </div>
                <span className="font-mono font-bold text-slate-900">
                  {vatAmount.toLocaleString('vi-VN')} đ
                </span>
              </div>
              {roundingAdjustment > 0 && (
                <div className="flex items-center justify-between text-[11px] text-amber-700">
                  <span className="font-semibold">Làm tròn số tiền:</span>
                  <span className="font-mono font-bold">+{roundingAdjustment.toLocaleString('vi-VN')} đ</span>
                </div>
              )}
              <div className="pt-1.5 border-t border-emerald-200 flex items-baseline justify-between">
                <span className="text-[11px] text-slate-600 uppercase tracking-wider font-bold">
                  Tổng thanh toán:
                </span>
                <div className="text-xl font-black text-emerald-900 font-mono tracking-tight">
                  {totalAmount.toLocaleString('vi-VN')}{' '}
                  <span className="text-xs font-bold text-emerald-700">VNĐ</span>
                </div>
              </div>
            </div>
          </div>

          {/* Section 4: Người ký & Ghi chú chung (Mẫu 01 - VT) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Thủ Kho</label>
              <input
                type="text"
                value={storekeeperName}
                onChange={(e) => setStorekeeperName(e.target.value)}
                placeholder="Họ tên thủ kho ký nhận"
                className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Kế Toán Trưởng / Giám Đốc
              </label>
              <input
                type="text"
                value={chiefAccountantName}
                onChange={(e) => setChiefAccountantName(e.target.value)}
                placeholder="Họ tên người duyệt"
                className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block font-semibold text-slate-700 mb-1">
                Ghi Chú Chung Của Phiếu Nhập Kho
              </label>
              <input
                type="text"
                value={generalNotes}
                onChange={(e) => setGeneralNotes(e.target.value)}
                placeholder="Điều kiện bảo quản, biên bản chênh lệch, thời gian giao hàng..."
                className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs"
              />
            </div>
          </div>

        </div>

        {/* Modal Footer Actions */}
        <div className="bg-slate-50 px-5 py-3.5 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-3 shrink-0">
          <div className="text-[11px] text-slate-500">
            {isEditMode ? 'Người sửa' : 'Người lập'}: <strong>{currentUser?.fullName || 'Thủ kho'}</strong> &bull;{' '}
            {isPaid ? (
              <span className="text-emerald-700 font-semibold">
                Đã thanh toán: cộng tồn kho, tự động tạo Phiếu chi (Mẫu 02-TT) &amp; khóa chỉnh sửa
              </span>
            ) : (
              <span className="text-amber-700 font-semibold">
                Chưa thanh toán: chưa cộng tồn kho và vẫn cho phép sửa
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 self-end sm:self-auto">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 font-semibold text-xs transition cursor-pointer"
            >
              Hủy
            </button>

            {/* Lưu & In phiếu ngay */}
            <button
              type="button"
              onClick={() => handleSubmit(true)}
              disabled={isSubmitting || pdfUploading || isLockedPaid}
              className="px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-bold text-xs flex items-center gap-1.5 shadow-xs transition cursor-pointer active:scale-95 disabled:opacity-50"
            >
              <Printer className="w-4 h-4" />
              <span>{isSubmitting ? 'Đang lưu...' : isEditMode ? 'Cập Nhật & In Phiếu' : 'Lưu & In Phiếu Ngay'}</span>
            </button>

            {/* Lưu phiếu nhập kho */}
            <button
              type="button"
              onClick={() => handleSubmit(false)}
              disabled={isSubmitting || pdfUploading || isLockedPaid}
              className="px-5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center gap-1.5 shadow-xs transition cursor-pointer active:scale-95 disabled:opacity-50"
            >
              <PackageCheck className="w-4 h-4" />
              <span>
                {isSubmitting
                  ? 'Đang xử lý...'
                  : isEditMode
                  ? 'Lưu Thay Đổi Phiếu'
                  : isPaid
                  ? 'Lưu & Xác Nhận Thanh Toán'
                  : 'Lưu Phiếu Nhập Kho'}
              </span>
            </button>
          </div>
        </div>

      </div>

      {/* Modal thêm mới vật tư trực tiếp vào Danh mục vật tư hàng hóa */}
      {isQuickAddItemOpen && canCreateCatalogItem && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center p-3 bg-slate-900/65 backdrop-blur-xs"
          onClick={() => { if (!isSavingQuickItem) setIsQuickAddItemOpen(false); }}
        >
          <div
            className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden text-slate-800"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 bg-gradient-to-r from-emerald-700 to-teal-800 text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Boxes className="w-4 h-4 text-emerald-200" />
                <div>
                  <h4 className="text-sm font-bold leading-tight">
                    Thêm Mới Vật Tư Hàng Hóa
                  </h4>
                  <p className="text-[10.5px] text-emerald-100">
                    Lưu trực tiếp vào Danh mục vật tư hàng hóa dùng chung
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => { if (!isSavingQuickItem) setIsQuickAddItemOpen(false); }}
                className="p-1 rounded-md text-emerald-200 hover:text-white transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveQuickItem} className="p-4 space-y-3 text-xs">
              {quickItemError && (
                <div className="p-2 rounded bg-rose-50 border border-rose-200 text-rose-700 flex items-center gap-1.5 font-medium">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{quickItemError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Mã vật tư <span className="text-slate-400 font-normal">(Tự động)</span>
                  </label>
                  <input
                    type="text"
                    value={quickItemForm.code}
                    readOnly
                    disabled
                    className="w-full px-2.5 py-1.5 bg-slate-100 border border-slate-300 rounded-lg font-mono font-bold text-emerald-800 cursor-not-allowed disabled:opacity-100"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-bold text-slate-700 mb-1">
                    Tên vật tư hàng hóa <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    autoFocus
                    placeholder="VD: Biến tần Hybrid Deye 10kW"
                    value={quickItemForm.name}
                    onChange={(e) => {
                      setQuickItemForm({ ...quickItemForm, name: e.target.value });
                      if (quickItemError) setQuickItemError('');
                    }}
                    className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg font-semibold focus:outline-emerald-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Nhóm phân loại</label>
                  <select
                    value={quickItemForm.category}
                    onChange={(e) =>
                      setQuickItemForm({ ...quickItemForm, category: e.target.value as ItemCategory })
                    }
                    className="w-full px-2 py-1.5 bg-white border border-slate-300 rounded-lg font-semibold focus:outline-emerald-500"
                  >
                    {ITEM_CATEGORY_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Hãng / Thương hiệu</label>
                  <input
                    type="text"
                    placeholder="VD: DEYE, HUAWEI..."
                    value={quickItemForm.brand}
                    onChange={(e) =>
                      setQuickItemForm({ ...quickItemForm, brand: e.target.value.toUpperCase() })
                    }
                    className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg uppercase font-semibold focus:outline-emerald-500"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Đơn vị tính <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    list="quick-vn-unit-options"
                    placeholder="Bộ, Tấm, Mét..."
                    value={quickItemForm.unit}
                    onChange={(e) => setQuickItemForm({ ...quickItemForm, unit: e.target.value })}
                    className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg focus:outline-emerald-500"
                  />
                  <datalist id="quick-vn-unit-options">
                    {COMMON_UNITS.map((u) => (
                      <option key={u} value={u} />
                    ))}
                  </datalist>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Đơn giá chuẩn (VNĐ)</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    placeholder="0"
                    value={formatMoneyInput(quickItemForm.unitPrice)}
                    onFocus={(e) => e.target.select()}
                    onChange={(e) =>
                      setQuickItemForm({ ...quickItemForm, unitPrice: parseMoneyInput(e.target.value) })
                    }
                    className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg font-mono font-bold focus:outline-emerald-500 placeholder:font-normal placeholder:text-slate-400"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Cảnh báo tối thiểu</label>
                  <input
                    type="number"
                    min={0}
                    value={quickItemForm.minAlertQuantity}
                    onFocus={(e) => e.target.select()}
                    onChange={(e) =>
                      setQuickItemForm({
                        ...quickItemForm,
                        minAlertQuantity: Math.max(0, Number(e.target.value) || 0)
                      })
                    }
                    className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg font-mono focus:outline-emerald-500"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Tồn ban đầu</label>
                  <input
                    type="number"
                    value={0}
                    readOnly
                    disabled
                    title="Tồn kho sẽ tự động cộng theo số lượng thực nhập khi lưu phiếu này"
                    className="w-full px-2.5 py-1.5 bg-slate-100 border border-slate-300 rounded-lg font-mono font-bold text-slate-600 cursor-not-allowed disabled:opacity-100"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Vị trí lưu kho</label>
                  <input
                    type="text"
                    placeholder="VD: Kho A - Kệ 01"
                    value={quickItemForm.location}
                    onChange={(e) => setQuickItemForm({ ...quickItemForm, location: e.target.value })}
                    className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg focus:outline-emerald-500"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Ghi chú & Bảo hành</label>
                  <input
                    type="text"
                    placeholder="Bảo hành, xuất xứ..."
                    value={quickItemForm.notes}
                    onChange={(e) => setQuickItemForm({ ...quickItemForm, notes: e.target.value })}
                    className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg focus:outline-emerald-500"
                  />
                </div>
              </div>

              <p className="text-[10.5px] text-slate-500 italic">
                Lưu ý: Tồn kho khởi tạo là 0 và sẽ tự động cộng đúng số lượng thực nhập sau khi bạn lưu phiếu nhập kho.
              </p>

              <div className="pt-2 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-2">
                {canViewCatalog ? (
                  <button
                    type="button"
                    onClick={handleGoToItemCatalog}
                    className="text-[11px] text-emerald-700 hover:text-emerald-900 font-semibold inline-flex items-center gap-1 hover:underline cursor-pointer"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Mở Danh mục Vật tư</span>
                  </button>
                ) : (
                  <div />
                )}

                <div className="flex items-center gap-2 self-end sm:self-auto">
                  <button
                    type="button"
                    disabled={isSavingQuickItem}
                    onClick={() => setIsQuickAddItemOpen(false)}
                    className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold cursor-pointer transition"
                  >
                    Hủy
                  </button>
                  <button
                    type="submit"
                    disabled={isSavingQuickItem}
                    className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold inline-flex items-center gap-1 cursor-pointer transition disabled:opacity-50"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>{isSavingQuickItem ? 'Đang lưu...' : 'Lưu vào Danh mục VT'}</span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
