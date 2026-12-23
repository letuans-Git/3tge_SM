import React, { useState, useEffect, useMemo } from 'react';
import {
  X,
  Plus,
  Trash2,
  Printer,
  ArrowUpRight,
  AlertTriangle,
  AlertCircle,
  CheckCircle2,
  Clock,
  Lock,
  Info
} from 'lucide-react';
import {
  GoodsIssueNote,
  GoodsIssueItem,
  InventoryItem,
  isGoodsIssueApproved
} from '../types';
import { useData } from '../context/DataContext';
import { useAuth } from '../context/AuthContext';
import { numberToWordsVN } from '../utils/numberToWordsVN';
import { roundVoucherTotalDetail, formatMoneyInput, parseMoneyInput } from '../utils/currencyUtils';

interface GoodsIssueModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaved?: (issue: GoodsIssueNote, isEdit: boolean) => void;
  onSavedAndPrint?: (issue: GoodsIssueNote) => void;
  preselectedItem?: InventoryItem | null;
  editingIssue?: GoodsIssueNote | null;
}

interface FormIssueItem {
  key: string;
  itemId: string;
  specification: string;
  reqQuantity: number;
  actualQuantity: number;
  unitPrice: number;
  totalAmount: number;
  notes: string;
}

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

const createRow = (item?: InventoryItem | null): FormIssueItem => {
  const price = item ? Math.max(0, Number(item.unitPrice) || 0) : 0;
  const available = item ? Math.max(0, Number(item.stockQuantity) || 0) : 0;
  const defaultQty = item ? (available >= 1 ? 1 : available) : 1;
  return {
    key: `iss_row_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    itemId: item?.id || '',
    specification: '',
    reqQuantity: defaultQty,
    actualQuantity: defaultQty,
    unitPrice: price,
    totalAmount: Math.round(price * defaultQty),
    notes: ''
  };
};

export const GoodsIssueModal: React.FC<GoodsIssueModalProps> = ({
  isOpen,
  onClose,
  onSaved,
  onSavedAndPrint,
  preselectedItem,
  editingIssue
}) => {
  const {
    inventory,
    customers,
    generateNextIssueCode,
    recordGoodsIssue,
    updateGoodsIssue
  } = useData();
  const { currentUser, hasPermission } = useAuth();
  const canExport = hasPermission('inventory_export');

  const isEditMode = Boolean(editingIssue);
  const isLockedApproved = Boolean(editingIssue && isGoodsIssueApproved(editingIssue));

  const sortedInventory = useMemo(
    () => [...inventory].sort((a, b) => (a.code || '').localeCompare(b.code || '')),
    [inventory]
  );

  const inventoryById = useMemo(() => {
    const map = new Map<string, InventoryItem>();
    inventory.forEach((it) => map.set(it.id, it));
    return map;
  }, [inventory]);

  // Form meta state
  const [issueCode, setIssueCode] = useState('');
  const [date, setDate] = useState(getTodayLocalISO);
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [receiverName, setReceiverName] = useState('');
  const [receiverAddress, setReceiverAddress] = useState('');
  const [reason, setReason] = useState('Xuất kho thiết bị thi công lắp đặt / bảo dưỡng');
  const [warehouseName, setWarehouseName] = useState('Kho chính 3TGE');
  const [warehouseLocation, setWarehouseLocation] = useState('Hải Phòng');
  const [debitAccount, setDebitAccount] = useState('632');
  const [creditAccount, setCreditAccount] = useState('156');
  const [attachedDocs, setAttachedDocs] = useState('');
  const [vatRate, setVatRate] = useState<number>(0);
  const [storekeeperName, setStorekeeperName] = useState('');
  const [chiefAccountantName, setChiefAccountantName] = useState('');
  const [directorName, setDirectorName] = useState('');
  const [notes, setNotes] = useState('');
  const [isApproved, setIsApproved] = useState(false);

  const [items, setItems] = useState<FormIssueItem[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const selectedCustomer = useMemo(
    () => customers.find((c) => c.id === selectedCustomerId) || null,
    [customers, selectedCustomerId]
  );

  // Initialize form whenever opened
  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg('');

    if (editingIssue) {
      setIssueCode(editingIssue.issueCode);
      setDate(editingIssue.date || getTodayLocalISO());
      setSelectedCustomerId(editingIssue.customerId || '');
      setReceiverName(editingIssue.receiverName || '');
      setReceiverAddress(editingIssue.receiverAddress || '');
      setReason(editingIssue.reason || '');
      setWarehouseName(editingIssue.warehouseName || 'Kho chính 3TGE');
      setWarehouseLocation(editingIssue.warehouseLocation || 'Hải Phòng');
      setDebitAccount(editingIssue.debitAccount || '632');
      setCreditAccount(editingIssue.creditAccount || '156');
      setAttachedDocs(editingIssue.attachedDocs || '');
      setVatRate(Number(editingIssue.vatRate) || 0);
      setStorekeeperName(editingIssue.storekeeperName || '');
      setChiefAccountantName(editingIssue.chiefAccountantName || '');
      setDirectorName(editingIssue.directorName || '');
      setNotes(editingIssue.notes || '');
      setIsApproved(isGoodsIssueApproved(editingIssue));
      setItems(
        (editingIssue.items || []).map((it, idx) => ({
          key: `edit_${it.itemId || 'row'}_${idx}_${Date.now()}`,
          itemId: it.itemId || '',
          specification: it.specification || '',
          reqQuantity: Number(it.reqQuantity ?? it.actualQuantity) || 0,
          actualQuantity: Number(it.actualQuantity) || 0,
          unitPrice: Number(it.unitPrice) || 0,
          totalAmount: Number(it.totalAmount) || 0,
          notes: it.notes || ''
        }))
      );
    } else {
      setIssueCode(generateNextIssueCode());
      setDate(getTodayLocalISO());
      setSelectedCustomerId('');
      setReceiverName('');
      setReceiverAddress('');
      setReason('Xuất kho thiết bị thi công lắp đặt / bảo dưỡng');
      setWarehouseName('Kho chính 3TGE');
      setWarehouseLocation('Hải Phòng');
      setDebitAccount('632');
      setCreditAccount('156');
      setAttachedDocs('');
      setVatRate(0);
      setStorekeeperName(currentUser?.fullName || '');
      setChiefAccountantName('');
      setDirectorName('');
      setNotes('');
      setIsApproved(false);
      setItems([createRow(preselectedItem || null)]);
    }
  }, [isOpen, editingIssue, preselectedItem]);

  // Aggregate requested quantity per itemId across ALL rows to strictly catch duplicates exceeding stock
  const totalRequestedByItemId = useMemo(() => {
    const map = new Map<string, number>();
    for (const row of items) {
      if (!row.itemId) continue;
      const cur = map.get(row.itemId) || 0;
      map.set(row.itemId, roundQty(cur + (Number(row.actualQuantity) || 0)));
    }
    return map;
  }, [items]);

  // Stock violation diagnostics
  const stockViolations = useMemo(() => {
    const issues: string[] = [];
    for (const [itemId, totalReq] of totalRequestedByItemId.entries()) {
      const inv = inventoryById.get(itemId);
      if (!inv) continue;
      const available = Number(inv.stockQuantity) || 0;
      if (totalReq > available + 0.0001) {
        issues.push(
          `[${inv.code}] ${inv.name}: xuất ${formatQty(totalReq)} ${inv.unit} > tồn kho ${formatQty(available)} ${inv.unit}`
        );
      }
    }
    return issues;
  }, [totalRequestedByItemId, inventoryById]);

  const subtotalAmount = useMemo(
    () => items.reduce((sum, it) => sum + (Number(it.totalAmount) || 0), 0),
    [items]
  );
  const vatAmount = useMemo(
    () => Math.round((subtotalAmount * (Number(vatRate) || 0)) / 100),
    [subtotalAmount, vatRate]
  );
  const totalDetail = useMemo(
    () => roundVoucherTotalDetail(subtotalAmount + vatAmount),
    [subtotalAmount, vatAmount]
  );
  const totalQuantity = useMemo(
    () => roundQty(items.reduce((sum, it) => sum + (Number(it.actualQuantity) || 0), 0)),
    [items]
  );

  if (!isOpen) return null;

  const handleSelectCustomer = (custId: string) => {
    setSelectedCustomerId(custId);
    const cust = customers.find((c) => c.id === custId);
    if (cust) {
      setReceiverName(cust.customerName || '');
      setReceiverAddress(cust.address || '');
      setReason(`Xuất kho lắp đặt công trình ${cust.customerCode} - ${cust.customerName}`);
    } else {
      setReceiverName('');
      setReceiverAddress('');
      setReason('Xuất kho thiết bị thi công lắp đặt / bảo dưỡng');
    }
  };

  const handleSelectRowItem = (key: string, nextItemId: string) => {
    const inv = inventoryById.get(nextItemId);
    setItems((prev) =>
      prev.map((row) => {
        if (row.key !== key) return row;
        if (!inv) {
          return { ...row, itemId: '', unitPrice: 0, totalAmount: 0 };
        }
        const avail = Math.max(0, Number(inv.stockQuantity) || 0);
        const nextQty = avail >= 1 ? 1 : avail;
        const nextPrice = Math.max(0, Number(inv.unitPrice) || 0);
        return {
          ...row,
          itemId: inv.id,
          reqQuantity: nextQty,
          actualQuantity: nextQty,
          unitPrice: nextPrice,
          totalAmount: Math.round(nextQty * nextPrice)
        };
      })
    );
  };

  const handleRowChange = (
    key: string,
    field: 'specification' | 'reqQuantity' | 'actualQuantity' | 'unitPrice' | 'notes',
    value: string | number
  ) => {
    setItems((prev) =>
      prev.map((row) => {
        if (row.key !== key) return row;
        const next = { ...row, [field]: value } as FormIssueItem;
        if (field === 'actualQuantity' || field === 'unitPrice') {
          const q = Number(next.actualQuantity) || 0;
          const p = Number(next.unitPrice) || 0;
          next.totalAmount = Math.round(q * p);
        }
        return next;
      })
    );
  };

  const handleAddRow = () => {
    setItems((prev) => [...prev, createRow()]);
  };

  const handleRemoveRow = (key: string) => {
    setItems((prev) => (prev.length > 1 ? prev.filter((r) => r.key !== key) : prev));
  };

  const handleSubmit = async (printAfter: boolean) => {
    if (!canExport || isLockedApproved || isSubmitting) return;
    setErrorMsg('');

    if (!receiverName.trim()) {
      setErrorMsg('Vui lòng nhập họ và tên người nhận hàng!');
      return;
    }

    const validRows = items.filter((r) => r.itemId);
    if (validRows.length === 0) {
      setErrorMsg('Vui lòng chọn ít nhất 1 vật tư cần xuất kho!');
      return;
    }

    // Validate each row > 0 and <= stock
    for (let i = 0; i < validRows.length; i++) {
      const r = validRows[i];
      const inv = inventoryById.get(r.itemId);
      if (!inv) {
        setErrorMsg(`Dòng ${i + 1}: Vật tư không tồn tại trong danh mục!`);
        return;
      }
      const qty = roundQty(Number(r.actualQuantity) || 0);
      if (qty <= 0) {
        setErrorMsg(`Dòng ${i + 1} ([${inv.code}] ${inv.name}): Số lượng thực xuất phải lớn hơn 0!`);
        return;
      }
    }

    if (stockViolations.length > 0) {
      setErrorMsg(
        `Không thể lưu phiếu vì số lượng xuất vượt quá tồn kho hiện tại:\n${stockViolations.join('; ')}`
      );
      return;
    }

    const payloadItems: GoodsIssueItem[] = validRows.map((r) => {
      const inv = inventoryById.get(r.itemId)!;
      const actualQuantity = roundQty(Number(r.actualQuantity) || 0);
      const reqQuantity = roundQty(Number(r.reqQuantity) || actualQuantity);
      const unitPrice = Math.max(0, Number(r.unitPrice) || 0);
      return {
        itemId: inv.id,
        itemCode: inv.code,
        itemName: inv.name,
        category: inv.category,
        brand: inv.brand,
        specification: r.specification.trim() || undefined,
        unit: inv.unit,
        reqQuantity,
        actualQuantity,
        unitPrice,
        totalAmount: Math.round(actualQuantity * unitPrice),
        notes: r.notes.trim() || undefined
      };
    });

    setIsSubmitting(true);
    try {
      const commonPayload = {
        date,
        receiverName: receiverName.trim(),
        receiverAddress: receiverAddress.trim() || undefined,
        customerId: selectedCustomer?.id || undefined,
        customerCode: selectedCustomer?.customerCode || undefined,
        customerName: selectedCustomer?.customerName || undefined,
        reason: reason.trim() || undefined,
        warehouseName: warehouseName.trim() || 'Kho chính 3TGE',
        warehouseLocation: warehouseLocation.trim() || undefined,
        debitAccount: debitAccount.trim() || '632',
        creditAccount: creditAccount.trim() || '156',
        attachedDocs: attachedDocs.trim() || undefined,
        items: payloadItems,
        totalQuantity,
        subtotalAmount,
        vatRate: Number(vatRate) || 0,
        vatAmount,
        totalAmount: totalDetail.roundedAmount,
        storekeeperName: storekeeperName.trim() || undefined,
        chiefAccountantName: chiefAccountantName.trim() || undefined,
        directorName: directorName.trim() || undefined,
        notes: notes.trim() || undefined,
        isApproved
      };

      let saved: GoodsIssueNote;
      if (isEditMode && editingIssue) {
        saved = await updateGoodsIssue(editingIssue.id, commonPayload);
        onSaved?.(saved, true);
      } else {
        saved = await recordGoodsIssue({
          ...commonPayload,
          customIssueCode: issueCode.trim() || undefined,
          createdBy: currentUser?.fullName || 'Thủ kho 3TGE'
        });
        onSaved?.(saved, false);
      }

      onClose();
      if (printAfter) {
        onSavedAndPrint?.(saved);
      }
    } catch (e: any) {
      setErrorMsg(e?.message || 'Lỗi khi lưu phiếu xuất kho. Vui lòng thử lại.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-900/65 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-6xl my-auto overflow-hidden flex flex-col max-h-[95vh]">
        {/* Header */}
        <div className="bg-gradient-to-r from-orange-600 to-amber-600 text-white px-5 py-3 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center">
              <ArrowUpRight className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-black text-sm sm:text-base tracking-tight">
                {isEditMode ? `Chỉnh Sửa Phiếu Xuất Kho [${editingIssue?.issueCode}]` : 'Lập Phiếu Xuất Kho (Mẫu số 02 - VT)'}
              </h3>
              <p className="text-[11px] text-orange-100">
                Ban hành theo Thông tư 200/2014/TT-BTC của Bộ Tài chính &bull; Chỉ cho phép xuất ≤ số lượng tồn kho
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-white/20 text-white transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 overflow-y-auto space-y-4 text-xs flex-1">
          {isLockedApproved && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 flex items-center gap-2 font-semibold">
              <Lock className="w-4 h-4 shrink-0 text-emerald-700" />
              <span>
                Phiếu xuất kho này đã được phê chuẩn và trừ tồn kho nên đã khóa chỉnh sửa. Hãy hủy phê chuẩn nếu cần thay đổi.
              </span>
            </div>
          )}

          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 flex items-start gap-2 font-semibold whitespace-pre-line">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Meta section */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3 bg-slate-50 border border-slate-200 rounded-xl p-3.5">
            <div>
              <label className="block font-bold text-slate-700 mb-1">Mã phiếu xuất (PX)</label>
              <input
                type="text"
                value={issueCode}
                onChange={(e) => setIssueCode(e.target.value.toUpperCase())}
                disabled={isEditMode || isLockedApproved}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white font-mono font-bold text-orange-700 disabled:bg-slate-100"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">Ngày xuất kho</label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                disabled={isLockedApproved}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block font-bold text-slate-700 mb-1">Chọn Khách hàng / Công trình (tùy chọn)</label>
              <select
                value={selectedCustomerId}
                onChange={(e) => handleSelectCustomer(e.target.value)}
                disabled={isLockedApproved}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold"
              >
                <option value="">-- Xuất nội bộ / không gắn hồ sơ khách hàng --</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    [{c.customerCode}] {c.customerName} {c.phoneNumber ? `- ${c.phoneNumber}` : ''}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">
                Họ và tên người nhận hàng <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                placeholder="VD: Nguyễn Văn A (Đội kỹ thuật)"
                value={receiverName}
                onChange={(e) => setReceiverName(e.target.value)}
                disabled={isLockedApproved}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block font-bold text-slate-700 mb-1">Địa chỉ (bộ phận nhận)</label>
              <input
                type="text"
                placeholder="Phòng kỹ thuật / Địa chỉ công trình..."
                value={receiverAddress}
                onChange={(e) => setReceiverAddress(e.target.value)}
                disabled={isLockedApproved}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">Xuất tại kho (ngăn lô)</label>
              <input
                type="text"
                value={warehouseName}
                onChange={(e) => setWarehouseName(e.target.value)}
                disabled={isLockedApproved}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block font-bold text-slate-700 mb-1">Lý do xuất kho</label>
              <input
                type="text"
                placeholder="Xuất thi công lắp đặt, bảo hành, sửa chữa..."
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                disabled={isLockedApproved}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">Địa điểm kho</label>
              <input
                type="text"
                value={warehouseLocation}
                onChange={(e) => setWarehouseLocation(e.target.value)}
                disabled={isLockedApproved}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Nợ TK</label>
                <input
                  type="text"
                  value={debitAccount}
                  onChange={(e) => setDebitAccount(e.target.value)}
                  disabled={isLockedApproved}
                  className="w-full px-2 py-1.5 rounded-lg border border-slate-300 bg-white font-mono text-center"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Có TK</label>
                <input
                  type="text"
                  value={creditAccount}
                  onChange={(e) => setCreditAccount(e.target.value)}
                  disabled={isLockedApproved}
                  className="w-full px-2 py-1.5 rounded-lg border border-slate-300 bg-white font-mono text-center"
                />
              </div>
            </div>
          </div>

          {/* Live Stock Violation Warning */}
          {stockViolations.length > 0 && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-300 text-rose-800 space-y-1">
              <div className="font-bold flex items-center gap-1.5">
                <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
                <span>Cảnh báo vượt tồn kho (không thể lưu/phê chuẩn):</span>
              </div>
              <ul className="list-disc pl-5 text-[11px] space-y-0.5">
                {stockViolations.map((msg, i) => (
                  <li key={i} className="font-semibold">{msg}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Items Table */}
          <div className="border border-slate-200 rounded-xl overflow-hidden">
            <div className="bg-slate-100 px-3 py-2 flex items-center justify-between border-b border-slate-200">
              <div className="font-bold text-slate-800 flex items-center gap-1.5">
                <span>Danh sách vật tư, thiết bị xuất kho ({items.length} dòng)</span>
              </div>
              {!isLockedApproved && (
                <button
                  type="button"
                  onClick={handleAddRow}
                  className="px-2.5 py-1 rounded-lg bg-orange-600 hover:bg-orange-700 text-white font-bold text-[11px] flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Thêm dòng</span>
                </button>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold text-[10.5px] uppercase">
                    <th className="py-2 px-2 w-8 text-center">STT</th>
                    <th className="py-2 px-2 min-w-[260px]">Vật tư / Thiết bị (Tồn kho hiện tại)</th>
                    <th className="py-2 px-2 w-24 text-center">Tồn kho</th>
                    <th className="py-2 px-2 w-20 text-center">SL Yêu cầu</th>
                    <th className="py-2 px-2 w-24 text-center">SL Thực xuất</th>
                    <th className="py-2 px-2 w-28 text-right">Đơn giá (đ)</th>
                    <th className="py-2 px-2 w-28 text-right">Thành tiền (đ)</th>
                    <th className="py-2 px-2 min-w-[130px]">Ghi chú</th>
                    <th className="py-2 px-2 w-10 text-center">Xóa</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {items.map((row, idx) => {
                    const inv = row.itemId ? inventoryById.get(row.itemId) : undefined;
                    const available = inv ? Number(inv.stockQuantity) || 0 : 0;
                    const totalReqForItem = row.itemId
                      ? totalRequestedByItemId.get(row.itemId) || 0
                      : 0;
                    const exceedsStock = Boolean(inv && totalReqForItem > available + 0.0001);
                    const isZeroOrOut = Boolean(inv && available <= 0);

                    return (
                      <tr
                        key={row.key}
                        className={exceedsStock || isZeroOrOut ? 'bg-rose-50/60' : 'hover:bg-slate-50/50'}
                      >
                        <td className="py-1.5 px-2 text-center text-slate-400 font-semibold">
                          {idx + 1}
                        </td>
                        <td className="py-1.5 px-2">
                          <select
                            value={row.itemId}
                            onChange={(e) => handleSelectRowItem(row.key, e.target.value)}
                            disabled={isLockedApproved}
                            className="w-full px-2 py-1 rounded border border-slate-300 bg-white font-semibold text-slate-900 text-[11.5px]"
                          >
                            <option value="">-- Chọn vật tư trong kho --</option>
                            {sortedInventory.map((it) => (
                              <option key={it.id} value={it.id}>
                                [{it.code}] {it.name} (Tồn: {formatQty(Number(it.stockQuantity) || 0)} {it.unit})
                              </option>
                            ))}
                          </select>
                          {inv && (
                            <input
                              type="text"
                              placeholder="Quy cách / số serial..."
                              value={row.specification}
                              onChange={(e) => handleRowChange(row.key, 'specification', e.target.value)}
                              disabled={isLockedApproved}
                              className="mt-1 w-full px-2 py-0.5 rounded border border-slate-200 bg-white text-[10.5px] text-slate-600"
                            />
                          )}
                        </td>

                        <td className="py-1.5 px-2 text-center whitespace-nowrap">
                          {inv ? (
                            <span
                              className={`inline-block px-2 py-0.5 rounded font-mono font-bold text-[11px] border ${
                                available <= 0
                                  ? 'bg-rose-100 text-rose-700 border-rose-300'
                                  : exceedsStock
                                    ? 'bg-amber-100 text-amber-800 border-amber-300'
                                    : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              }`}
                            >
                              {formatQty(available)} {inv.unit}
                            </span>
                          ) : (
                            <span className="text-slate-300">—</span>
                          )}
                        </td>

                        <td className="py-1.5 px-2">
                          <input
                            type="number"
                            min={0}
                            step="any"
                            value={row.reqQuantity === 0 ? '' : row.reqQuantity}
                            placeholder="0"
                            onChange={(e) =>
                              handleRowChange(
                                row.key,
                                'reqQuantity',
                                e.target.value === '' ? 0 : Math.max(0, Number(e.target.value))
                              )
                            }
                            disabled={isLockedApproved || !inv}
                            className="w-full px-2 py-1 rounded border border-slate-300 bg-white font-mono text-center"
                          />
                        </td>

                        <td className="py-1.5 px-2">
                          <input
                            type="number"
                            min={0}
                            max={inv ? available : undefined}
                            step="any"
                            value={row.actualQuantity === 0 ? '' : row.actualQuantity}
                            placeholder="0"
                            onChange={(e) =>
                              handleRowChange(
                                row.key,
                                'actualQuantity',
                                e.target.value === '' ? 0 : Math.max(0, Number(e.target.value))
                              )
                            }
                            disabled={isLockedApproved || !inv}
                            className={`w-full px-2 py-1 rounded border font-mono font-bold text-center ${
                              exceedsStock
                                ? 'border-rose-500 bg-rose-50 text-rose-700 ring-1 ring-rose-400'
                                : 'border-slate-300 bg-white text-slate-900'
                            }`}
                          />
                          {exceedsStock && (
                            <div className="text-[10px] font-bold text-rose-600 text-center mt-0.5">
                              Vượt tồn kho!
                            </div>
                          )}
                        </td>

                        <td className="py-1.5 px-2">
                          <input
                            type="text"
                            inputMode="numeric"
                            value={formatMoneyInput(row.unitPrice)}
                            placeholder="0"
                            onFocus={(e) => e.target.select()}
                            onChange={(e) =>
                              handleRowChange(
                                row.key,
                                'unitPrice',
                                parseMoneyInput(e.target.value)
                              )
                            }
                            disabled={isLockedApproved || !inv}
                            className="w-full px-2 py-1 rounded border border-slate-300 bg-white font-mono text-right placeholder:text-slate-400"
                          />
                        </td>

                        <td className="py-1.5 px-2 text-right font-mono font-bold text-slate-900 whitespace-nowrap">
                          {(Number(row.totalAmount) || 0).toLocaleString('vi-VN')}
                        </td>

                        <td className="py-1.5 px-2">
                          <input
                            type="text"
                            placeholder="Ghi chú..."
                            value={row.notes}
                            onChange={(e) => handleRowChange(row.key, 'notes', e.target.value)}
                            disabled={isLockedApproved}
                            className="w-full px-2 py-1 rounded border border-slate-200 bg-white text-[11px]"
                          />
                        </td>

                        <td className="py-1.5 px-2 text-center">
                          {!isLockedApproved && (
                            <button
                              type="button"
                              onClick={() => handleRemoveRow(row.key)}
                              disabled={items.length <= 1}
                              className="p-1 rounded text-rose-500 hover:bg-rose-50 disabled:text-slate-300 cursor-pointer disabled:cursor-not-allowed"
                              title="Xóa dòng"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Totals, Signatures & Approval Status */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
            {/* Signatures & Extra Info */}
            <div className="lg:col-span-2 grid grid-cols-1 sm:grid-cols-3 gap-2.5 bg-slate-50 border border-slate-200 rounded-xl p-3">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Thủ kho</label>
                <input
                  type="text"
                  value={storekeeperName}
                  onChange={(e) => setStorekeeperName(e.target.value)}
                  disabled={isLockedApproved}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Kế toán trưởng</label>
                <input
                  type="text"
                  value={chiefAccountantName}
                  onChange={(e) => setChiefAccountantName(e.target.value)}
                  disabled={isLockedApproved}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Giám đốc (Người phê chuẩn)</label>
                <input
                  type="text"
                  value={directorName}
                  onChange={(e) => setDirectorName(e.target.value)}
                  disabled={isLockedApproved}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-bold text-slate-700 mb-1">Số chứng từ gốc kèm theo</label>
                <input
                  type="text"
                  placeholder="VD: 01 Lệnh điều động / Hợp đồng số..."
                  value={attachedDocs}
                  onChange={(e) => setAttachedDocs(e.target.value)}
                  disabled={isLockedApproved}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Thuế GTGT (%)</label>
                <select
                  value={vatRate}
                  onChange={(e) => setVatRate(Number(e.target.value) || 0)}
                  disabled={isLockedApproved}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold"
                >
                  <option value={0}>0% (Không thuế)</option>
                  <option value={5}>5%</option>
                  <option value={8}>8%</option>
                  <option value={10}>10%</option>
                </select>
              </div>
              <div className="sm:col-span-3">
                <label className="block font-bold text-slate-700 mb-1">Ghi chú thêm</label>
                <input
                  type="text"
                  placeholder="Ghi chú nội bộ, số xe giao nhận..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  disabled={isLockedApproved}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"
                />
              </div>
            </div>

            {/* Summary & Approval Toggle */}
            <div className="bg-orange-50/70 border border-orange-200 rounded-xl p-3 space-y-2 flex flex-col justify-between">
              <div className="space-y-1 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-600">Tổng SL thực xuất:</span>
                  <span className="font-mono font-bold text-slate-900">{formatQty(totalQuantity)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Cộng tiền hàng:</span>
                  <span className="font-mono font-bold text-slate-900">{subtotalAmount.toLocaleString('vi-VN')} đ</span>
                </div>
                {vatRate > 0 && (
                  <div className="flex justify-between">
                    <span className="text-slate-600">Thuế GTGT ({vatRate}%):</span>
                    <span className="font-mono font-semibold text-slate-800">{vatAmount.toLocaleString('vi-VN')} đ</span>
                  </div>
                )}
                {totalDetail.adjustment > 0 && (
                  <div className="flex justify-between text-emerald-700 italic">
                    <span>Làm tròn (4–10 đ):</span>
                    <span className="font-mono font-semibold">+{totalDetail.adjustment.toLocaleString('vi-VN')} đ</span>
                  </div>
                )}
                <div className="flex justify-between pt-1.5 border-t border-orange-200 text-sm">
                  <span className="font-bold text-slate-900">Tổng cộng:</span>
                  <span className="font-mono font-black text-orange-700">
                    {totalDetail.roundedAmount.toLocaleString('vi-VN')} đ
                  </span>
                </div>
                <div className="text-[10.5px] italic text-slate-600">
                  Bằng chữ: <strong>{numberToWordsVN(totalDetail.roundedAmount)}</strong>
                </div>
              </div>

              {!isLockedApproved && (
                <div className="pt-2 border-t border-orange-200 space-y-1.5">
                  <label className="font-bold text-slate-800 block">Trạng thái phê chuẩn phiếu:</label>
                  <div className="grid grid-cols-1 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setIsApproved(false)}
                      className={`px-2.5 py-1.5 rounded-lg border text-left flex items-center gap-2 transition cursor-pointer ${
                        !isApproved
                          ? 'bg-amber-100 border-amber-400 text-amber-900 font-bold'
                          : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      <Clock className="w-3.5 h-3.5 shrink-0" />
                      <span className="text-[11px]">Chờ phê chuẩn (chưa trừ kho, sửa được)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsApproved(true)}
                      className={`px-2.5 py-1.5 rounded-lg border text-left flex items-center gap-2 transition cursor-pointer ${
                        isApproved
                          ? 'bg-emerald-100 border-emerald-500 text-emerald-900 font-bold'
                          : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      <span className="text-[11px]">Phê chuẩn ngay (trừ tồn kho & khóa sửa)</span>
                    </button>
                  </div>
                </div>
              )}

              <div className="text-[10px] text-slate-500 flex items-start gap-1">
                <Info className="w-3.5 h-3.5 shrink-0 mt-0.5 text-orange-600" />
                <span>Số lượng tồn kho chỉ bị trừ sau khi phiếu xuất kho được phê chuẩn.</span>
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="bg-slate-50 px-5 py-3 border-t border-slate-200 flex flex-wrap items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 font-semibold text-xs cursor-pointer disabled:opacity-50"
          >
            Hủy
          </button>
          {!isLockedApproved && (
            <>
              <button
                type="button"
                onClick={() => handleSubmit(false)}
                disabled={isSubmitting || stockViolations.length > 0}
                className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-900 text-white font-bold text-xs shadow-xs transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isSubmitting ? 'Đang lưu...' : isApproved ? 'Lưu & Phê Chuẩn' : 'Lưu Phiếu Chờ Duyệt'}
              </button>
              <button
                type="button"
                onClick={() => handleSubmit(true)}
                disabled={isSubmitting || stockViolations.length > 0}
                className="px-4 py-2 rounded-lg bg-orange-600 hover:bg-orange-700 text-white font-bold text-xs flex items-center gap-1.5 shadow-xs transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Printer className="w-4 h-4" />
                <span>{isSubmitting ? 'Đang lưu...' : 'Lưu & In Phiếu Xuất'}</span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
