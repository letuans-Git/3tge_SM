import React, { useState } from 'react';
import { 
  Wallet, 
  Plus, 
  ArrowUpRight, 
  ArrowDownLeft, 
  FileSpreadsheet, 
  Search, 
  DollarSign, 
  Calendar, 
  Trash2,
  X,
  CreditCard,
  Banknote,
  Printer,
  Lock,
  Landmark,
  Pencil,
  Calculator
} from 'lucide-react';
import { CashTransaction, CashFlowType, CashFlowCategory } from '../types';
import { CashVoucherPrintModal } from './CashVoucherPrintModal';
import { CalculatorModal } from './CalculatorModal';
import { useData } from '../context/DataContext';
import { useAuth } from '../context/AuthContext';
import { exportCashFlowToExcel } from '../utils/exportUtils';
import { 
  formatDateVN,
  toDMY,
  dmyToISO,
  isValidDMY,
  formatDMYInput
} from '../utils/dateUtils';
import { roundVoucherTotalDetail, formatMoneyInput, parseMoneyInput } from '../utils/currencyUtils';
import { SolarLogo } from './SolarLogo';

const THU_CATEGORIES: CashFlowCategory[] = [
  'Thu tiền hợp đồng',
  'Thu phí bảo dưỡng',
  'Thu khác'
];

const CHI_CATEGORIES: CashFlowCategory[] = [
  'Chi nhập thiết bị',
  'Chi lương nhân viên',
  'Chi xăng xe đi lại',
  'Chi bảo hành/sửa chữa',
  'Chi văn phòng & tiếp khách',
  'Chi khác'
];

export const CashFlowView: React.FC = () => {
  const {
    cashTransactions,
    openingCashFund,
    saveOpeningCashFund,
    addCashTransaction,
    deleteCashTransaction,
    customers,
    expenseCategories
  } = useData();
  const { currentUser, hasRole, hasPermission } = useAuth();
  const canView = hasPermission('cashflow_view');
  const canReceipt = hasPermission('cashflow_receipt_create');
  const canPayment = hasPermission('cashflow_payment_create');
  const canDelete = hasPermission('cashflow_delete');
  const canExport = hasPermission('cashflow_excel_export');
  const canManageOpeningFund = hasRole(['admin']) || canReceipt || canPayment;

  const [filterType, setFilterType] = useState<'ALL' | 'THU' | 'CHI'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [fromDateDMY, setFromDateDMY] = useState('');
  const [toDate, setToDate] = useState('');
  const [toDateDMY, setToDateDMY] = useState('');

  // Modal create & print
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [printingTransaction, setPrintingTransaction] = useState<CashTransaction | null>(null);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);
  const showToast = (message: string, type: 'success' | 'error' = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  };
  const [type, setType] = useState<CashFlowType>('THU');
  const [category, setCategory] = useState<string>('Thu tiền hợp đồng');
  const [amount, setAmount] = useState<string>('');
  const [paymentMethod, setPaymentMethod] = useState<'Tiền mặt' | 'Chuyển khoản'>('Chuyển khoản');
  const [payerReceiver, setPayerReceiver] = useState('');
  const [customerRefCode, setCustomerRefCode] = useState('');
  const [notes, setNotes] = useState('');
  const [date, setDate] = useState(new Date().toISOString().split('T')[0]);
  const [dateDMY, setDateDMY] = useState(toDMY(new Date()));

  // Modal Quỹ tiền mặt đầu kỳ
  const [isOpeningModalOpen, setIsOpeningModalOpen] = useState(false);
  const [openingCashOnHand, setOpeningCashOnHand] = useState<string>('');
  const [openingBankBalance, setOpeningBankBalance] = useState<string>('');
  const [calculatorTarget, setCalculatorTarget] = useState<'cash' | 'bank' | 'voucher' | null>(null);
  const [openingDate, setOpeningDate] = useState(new Date().toISOString().split('T')[0]);
  const [openingDateDMY, setOpeningDateDMY] = useState(toDMY(new Date()));
  const [openingNotes, setOpeningNotes] = useState('');
  const [isSavingOpening, setIsSavingOpening] = useState(false);

  const parseOpeningAmount = (val: string): number => parseMoneyInput(val);

  const sanitizeOpeningInput = (val: string): string => formatMoneyInput(val);

  const updateOpeningDate = (val: string, isDmy = false) => {
    if (isDmy) {
      const formatted = formatDMYInput(val);
      setOpeningDateDMY(formatted);
      if (isValidDMY(formatted)) {
        setOpeningDate(dmyToISO(formatted));
      }
    } else {
      setOpeningDate(val);
      setOpeningDateDMY(toDMY(val));
    }
  };

  const handleOpenOpeningModal = () => {
    if (!canManageOpeningFund) return;
    const todayISO = new Date().toISOString().split('T')[0];
    setOpeningCashOnHand(openingCashFund?.cashOnHand ? formatMoneyInput(openingCashFund.cashOnHand) : '');
    setOpeningBankBalance(openingCashFund?.bankBalance ? formatMoneyInput(openingCashFund.bankBalance) : '');
    setCalculatorTarget(null);
    updateOpeningDate(openingCashFund?.effectiveDate || todayISO, false);
    setOpeningNotes(openingCashFund?.notes || 'Số dư quỹ tiền mặt đầu kỳ');
    setIsOpeningModalOpen(true);
  };

  const handleOpeningSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageOpeningFund || isSavingOpening) return;
    if (!isValidDMY(openingDateDMY)) {
      showToast('Ngày chốt số dư đầu kỳ không hợp lệ (định dạng dd/MM/yyyy).', 'error');
      return;
    }
    const isoDate = dmyToISO(openingDateDMY);
    setIsSavingOpening(true);
    try {
      const roundedCash = roundVoucherTotalDetail(parseOpeningAmount(openingCashOnHand)).roundedAmount;
      const roundedBank = roundVoucherTotalDetail(parseOpeningAmount(openingBankBalance)).roundedAmount;
      const res = await saveOpeningCashFund({
        cashOnHand: roundedCash,
        bankBalance: roundedBank,
        effectiveDate: isoDate,
        notes: openingNotes.trim(),
      });
      if (res.success) {
        setIsOpeningModalOpen(false);
        showToast(
          `Đã lưu quỹ đầu kỳ: ${(roundedCash + roundedBank).toLocaleString('vi-VN')} đ (Ngày chốt: ${formatDateVN(isoDate)}).`,
          'success'
        );
      } else {
        showToast(res.error || 'Lỗi khi lưu quỹ đầu kỳ!', 'error');
      }
    } finally {
      setIsSavingOpening(false);
    }
  };

  const updateDate = (val: string, isDmy = false) => {
    if (isDmy) {
      const formatted = formatDMYInput(val);
      setDateDMY(formatted);
      if (isValidDMY(formatted)) {
        setDate(dmyToISO(formatted));
      }
    } else {
      setDate(val);
      setDateDMY(toDMY(val));
    }
  };

  const updateFilterDate = (which: 'from' | 'to', val: string, isDmy = false) => {
    if (!val) {
      if (which === 'from') {
        setFromDate('');
        setFromDateDMY('');
      } else {
        setToDate('');
        setToDateDMY('');
      }
      return;
    }

    if (isDmy) {
      const formatted = formatDMYInput(val);
      const iso = isValidDMY(formatted) ? dmyToISO(formatted) : '';
      if (which === 'from') {
        setFromDateDMY(formatted);
        setFromDate(iso);
      } else {
        setToDateDMY(formatted);
        setToDate(iso);
      }
    } else {
      if (which === 'from') {
        setFromDate(val);
        setFromDateDMY(toDMY(val));
      } else {
        setToDate(val);
        setToDateDMY(toDMY(val));
      }
    }
  };

  const clearDateFilter = () => {
    setFromDate('');
    setFromDateDMY('');
    setToDate('');
    setToDateDMY('');
  };

  const normalizeTxDate = (rawDate?: string): string => {
    if (!rawDate) return '';
    const trimmed = rawDate.trim();
    const ymdMatch = /^(\d{4}-\d{2}-\d{2})/.exec(trimmed);
    if (ymdMatch) return ymdMatch[1];
    return dmyToISO(trimmed);
  };

  const hasDateFilter = Boolean(fromDate || toDate);
  const isInvalidDateRange = Boolean(fromDate && toDate && fromDate > toDate);

  // Statistics (tổng thể sổ quỹ thực tế)
  const openingTotal = Number(openingCashFund?.totalAmount) || 0;
  const totalThu = cashTransactions.filter(t => t.type === 'THU').reduce((s, t) => s + (Number(t.amount) || 0), 0);
  const totalChi = cashTransactions.filter(t => t.type === 'CHI').reduce((s, t) => s + (Number(t.amount) || 0), 0);
  const netFund = openingTotal + totalThu - totalChi;

  const filteredTransactions = cashTransactions.filter(t => {
    if (filterType !== 'ALL' && t.type !== filterType) return false;
    if (hasDateFilter) {
      const txDate = normalizeTxDate(t.date);
      if (fromDate && (!txDate || txDate < fromDate)) return false;
      if (toDate && (!txDate || txDate > toDate)) return false;
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      return (
        t.code.toLowerCase().includes(q) ||
        t.payerReceiver.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q) ||
        (t.notes && t.notes.toLowerCase().includes(q)) ||
        (t.linkedReceiptCode && t.linkedReceiptCode.toLowerCase().includes(q)) ||
        (t.customerRefCode && t.customerRefCode.toLowerCase().includes(q))
      );
    }
    return true;
  });

  const filteredTotalThu = filteredTransactions
    .filter(t => t.type === 'THU')
    .reduce((s, t) => s + (Number(t.amount) || 0), 0);
  const filteredTotalChi = filteredTransactions
    .filter(t => t.type === 'CHI')
    .reduce((s, t) => s + (Number(t.amount) || 0), 0);

  const handleOpenModal = (openType: CashFlowType) => {
    if (openType === 'THU' && !canReceipt) return;
    if (openType === 'CHI' && !canPayment) return;
    setType(openType);
    setCategory(openType === 'THU' ? 'Thu tiền hợp đồng' : 'Chi nhập thiết bị');
    setPayerReceiver('');
    setCustomerRefCode('');
    setNotes('');
    setAmount('');
    const todayISO = new Date().toISOString().split('T')[0];
    updateDate(todayISO, false);
    setIsModalOpen(true);
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (type === 'THU' && !canReceipt) return;
    if (type === 'CHI' && !canPayment) return;
    const numericAmount = parseOpeningAmount(amount);
    if (!payerReceiver.trim() || numericAmount <= 0) {
      showToast('Vui lòng nhập người nộp/nhận và số tiền lớn hơn 0!', 'error');
      return;
    }

    const roundedAmount = roundVoucherTotalDetail(numericAmount).roundedAmount;
    await addCashTransaction({
      type,
      category,
      amount: roundedAmount,
      paymentMethod,
      payerReceiver: payerReceiver.trim(),
      customerRefCode: customerRefCode.trim() || undefined,
      notes: notes.trim(),
      createdBy: currentUser?.fullName || 'Kế toán 3TGE',
      date
    });

    setIsModalOpen(false);
  };

  if (!canView) return null;

  return (
    <div className="space-y-4">
      {toast && (
        <div
          className={`fixed bottom-4 right-4 z-50 px-4 py-2.5 rounded-xl shadow-lg text-xs font-semibold border ${
            toast.type === 'error'
              ? 'bg-rose-50 text-rose-800 border-rose-200'
              : 'bg-emerald-50 text-emerald-800 border-emerald-200'
          }`}
        >
          {toast.message}
        </div>
      )}
      {/* Top Header Card */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3.5">
          <SolarLogo 
            className="w-14 h-14 shrink-0 shadow-sm" 
            allowUpload={hasRole(['admin'])}
          />
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-bold text-slate-800">Quản Lý Thu - Chi & Quỹ Tiền Mặt</h2>
              <span className="text-xs bg-emerald-50 text-emerald-700 font-bold px-2 py-0.5 rounded-full border border-emerald-200">
                Sổ quỹ 3TGE
              </span>
            </div>
            <p className="text-xs text-slate-500">
              Theo dõi dòng tiền thu hợp đồng solar, chi phí thiết bị, công tác phí và bảo dưỡng
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canManageOpeningFund && (
            <button
              type="button"
              onClick={handleOpenOpeningModal}
              className="px-3 py-2 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-800 text-xs font-bold flex items-center gap-1.5 shadow-2xs transition cursor-pointer"
              title="Nhập hoặc cập nhật số dư quỹ tiền mặt & ngân hàng đầu kỳ"
            >
              <Landmark className="w-4 h-4 text-amber-600" />
              {openingCashFund ? 'Sửa Quỹ Đầu Kỳ' : 'Nhập Quỹ Đầu Kỳ'}
            </button>
          )}

          {canExport && (
            <button
              onClick={() => { if (canExport) exportCashFlowToExcel(filteredTransactions, openingCashFund); }}
              className="px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center gap-1.5 shadow-2xs"
            >
              <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
              Xuất Excel
            </button>
          )}

          {canReceipt && (
            <button
              onClick={() => handleOpenModal('THU')}
              className="px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs"
            >
              <ArrowDownLeft className="w-4 h-4" />
              Lập Phiếu Thu (PT)
            </button>
          )}

          {canPayment && (
            <button
              onClick={() => handleOpenModal('CHI')}
              className="px-3 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs"
            >
              <ArrowUpRight className="w-4 h-4" />
              Lập Phiếu Chi (PC)
            </button>
          )}
        </div>
      </div>

      {/* KPI Balance Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {/* Opening Fund */}
        <div className="bg-white p-4 rounded-xl border border-amber-200/80 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500">Quỹ Đầu Kỳ</span>
            <div className="p-2 rounded-lg bg-amber-50 text-amber-600">
              <Landmark className="w-4 h-4" />
            </div>
          </div>
          <div className="text-xl sm:text-2xl font-black text-amber-700 mt-2">
            {openingTotal.toLocaleString('vi-VN')} <span className="text-xs font-normal text-slate-500">đ</span>
          </div>
          <div className="mt-1 flex items-center justify-between gap-2 text-[10.5px] text-slate-500">
            {openingCashFund ? (
              <span className="truncate" title={`Tiền mặt: ${openingCashFund.cashOnHand.toLocaleString('vi-VN')} đ | Ngân hàng: ${openingCashFund.bankBalance.toLocaleString('vi-VN')} đ | Chốt ngày ${formatDateVN(openingCashFund.effectiveDate)}`}>
                TM: {openingCashFund.cashOnHand.toLocaleString('vi-VN')} • NH: {openingCashFund.bankBalance.toLocaleString('vi-VN')}
              </span>
            ) : (
              <span>Chưa thiết lập số dư</span>
            )}
            {canManageOpeningFund && (
              <button
                type="button"
                onClick={handleOpenOpeningModal}
                className="text-amber-700 hover:text-amber-900 font-bold hover:underline shrink-0 cursor-pointer"
              >
                {openingCashFund ? 'Sửa' : 'Nhập'}
              </button>
            )}
          </div>
        </div>

        {/* Total Thu */}
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500">Tổng Thu Nhập</span>
            <div className="p-2 rounded-lg bg-emerald-50 text-emerald-600">
              <ArrowDownLeft className="w-4 h-4" />
            </div>
          </div>
          <div className="text-xl sm:text-2xl font-black text-emerald-700 mt-2">
            +{totalThu.toLocaleString('vi-VN')} <span className="text-xs font-normal text-slate-500">đ</span>
          </div>
          <div className="mt-1 text-[10.5px] text-slate-400">
            {cashTransactions.filter(t => t.type === 'THU').length} phiếu thu trong kỳ
          </div>
        </div>

        {/* Total Chi */}
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500">Tổng Chi Phí</span>
            <div className="p-2 rounded-lg bg-rose-50 text-rose-600">
              <ArrowUpRight className="w-4 h-4" />
            </div>
          </div>
          <div className="text-xl sm:text-2xl font-black text-rose-700 mt-2">
            -{totalChi.toLocaleString('vi-VN')} <span className="text-xs font-normal text-slate-500">đ</span>
          </div>
          <div className="mt-1 text-[10.5px] text-slate-400">
            {cashTransactions.filter(t => t.type === 'CHI').length} phiếu chi trong kỳ
          </div>
        </div>

        {/* Net Fund */}
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500">Tồn Quỹ Thực Tế</span>
            <div className="p-2 rounded-lg bg-blue-50 text-blue-600">
              <Wallet className="w-4 h-4" />
            </div>
          </div>
          <div className={`text-xl sm:text-2xl font-black mt-2 ${netFund >= 0 ? 'text-blue-700' : 'text-rose-700'}`}>
            {netFund.toLocaleString('vi-VN')} <span className="text-xs font-normal text-slate-500">đ</span>
          </div>
          <div className="mt-1 text-[10.5px] text-slate-400">
            Đầu kỳ + Thu &minus; Chi
          </div>
        </div>
      </div>

      {/* Filter and Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden space-y-3 p-3 sm:p-4">
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 w-full sm:w-auto">
            <button
              onClick={() => setFilterType('ALL')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition ${
                filterType === 'ALL' ? 'bg-slate-800 text-white' : 'bg-slate-100 text-slate-600'
              }`}
            >
              Tất cả ({cashTransactions.length})
            </button>
            <button
              onClick={() => setFilterType('THU')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition ${
                filterType === 'THU' ? 'bg-emerald-600 text-white' : 'bg-emerald-50 text-emerald-700'
              }`}
            >
              Phiếu thu
            </button>
            <button
              onClick={() => setFilterType('CHI')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition ${
                filterType === 'CHI' ? 'bg-rose-600 text-white' : 'bg-rose-50 text-rose-700'
              }`}
            >
              Phiếu chi
            </button>
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Tìm mã phiếu, người nộp, lý do..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-3 py-1.5 text-xs bg-slate-50 rounded-lg border border-slate-200"
            />
          </div>
        </div>

        {/* Date range filter bar (Từ ngày - Đến ngày) */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 bg-slate-50/80 border border-slate-200/80 rounded-lg px-3 py-2">
          <div className="flex flex-wrap items-center gap-2">
            {/* Từ ngày */}
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-bold text-slate-600 whitespace-nowrap">Từ ngày:</span>
              <div className="relative">
                <input
                  type="text"
                  placeholder="dd/MM/yyyy"
                  maxLength={10}
                  inputMode="numeric"
                  title="Lọc từ ngày (định dạng dd/MM/yyyy)"
                  value={fromDateDMY}
                  onChange={(e) => updateFilterDate('from', e.target.value, true)}
                  onKeyDown={(e) => {
                    if (
                      !/[\d/]/.test(e.key) &&
                      !['Backspace', 'Delete', 'Tab', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'Enter', 'Escape'].includes(e.key) &&
                      !e.ctrlKey &&
                      !e.metaKey
                    ) {
                      e.preventDefault();
                    }
                  }}
                  className="w-[118px] pl-2.5 pr-7 py-1 text-xs font-mono font-semibold text-black bg-white rounded-md border border-slate-200 placeholder:font-normal placeholder:text-slate-400"
                />
                <div
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-emerald-600 cursor-pointer"
                  title="Chọn từ ngày trên lịch"
                >
                  <Calendar className="w-3.5 h-3.5 pointer-events-none" />
                  <input
                    type="date"
                    tabIndex={-1}
                    aria-label="Chọn từ ngày"
                    value={fromDate}
                    onClick={(e) => {
                      try {
                        if ('showPicker' in e.currentTarget) {
                          e.currentTarget.showPicker();
                        }
                      } catch {
                        // ignore
                      }
                    }}
                    onChange={(e) => updateFilterDate('from', e.target.value, false)}
                    className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                  />
                </div>
              </div>
            </div>

            <span className="text-slate-400 text-xs font-bold">&rarr;</span>

            {/* Đến ngày */}
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-bold text-slate-600 whitespace-nowrap">Đến ngày:</span>
              <div className="relative">
                <input
                  type="text"
                  placeholder="dd/MM/yyyy"
                  maxLength={10}
                  inputMode="numeric"
                  title="Lọc đến ngày (định dạng dd/MM/yyyy)"
                  value={toDateDMY}
                  onChange={(e) => updateFilterDate('to', e.target.value, true)}
                  onKeyDown={(e) => {
                    if (
                      !/[\d/]/.test(e.key) &&
                      !['Backspace', 'Delete', 'Tab', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'Enter', 'Escape'].includes(e.key) &&
                      !e.ctrlKey &&
                      !e.metaKey
                    ) {
                      e.preventDefault();
                    }
                  }}
                  className="w-[118px] pl-2.5 pr-7 py-1 text-xs font-mono font-semibold text-black bg-white rounded-md border border-slate-200 placeholder:font-normal placeholder:text-slate-400"
                />
                <div
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-emerald-600 cursor-pointer"
                  title="Chọn đến ngày trên lịch"
                >
                  <Calendar className="w-3.5 h-3.5 pointer-events-none" />
                  <input
                    type="date"
                    tabIndex={-1}
                    aria-label="Chọn đến ngày"
                    value={toDate}
                    onClick={(e) => {
                      try {
                        if ('showPicker' in e.currentTarget) {
                          e.currentTarget.showPicker();
                        }
                      } catch {
                        // ignore
                      }
                    }}
                    onChange={(e) => updateFilterDate('to', e.target.value, false)}
                    className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                  />
                </div>
              </div>
            </div>

            {(fromDateDMY || toDateDMY) && (
              <button
                type="button"
                onClick={clearDateFilter}
                className="px-2 py-1 text-[11px] font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-md inline-flex items-center gap-1 cursor-pointer transition"
                title="Xóa bộ lọc ngày"
              >
                <X className="w-3 h-3" />
                <span>Xóa lọc ngày</span>
              </button>
            )}
          </div>

          {/* Live summary for current filter */}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
            {isInvalidDateRange ? (
              <span className="font-bold text-rose-700">
                Khoảng ngày chưa hợp lệ (Từ ngày đang lớn hơn Đến ngày)
              </span>
            ) : (hasDateFilter || searchQuery.trim() || filterType !== 'ALL') ? (
              <>
                <span className="text-slate-600">
                  Kết quả: <strong className="text-slate-900">{filteredTransactions.length}</strong> phiếu
                </span>
                <span className="text-emerald-700 font-bold">
                  Thu: +{filteredTotalThu.toLocaleString('vi-VN')} đ
                </span>
                <span className="text-rose-700 font-bold">
                  Chi: -{filteredTotalChi.toLocaleString('vi-VN')} đ
                </span>
                <span className="text-blue-700 font-bold">
                  Chênh lệch: {(filteredTotalThu - filteredTotalChi).toLocaleString('vi-VN')} đ
                </span>
              </>
            ) : (
              <span className="text-slate-400">
                Chọn khoảng thời gian để tra cứu phiếu thu / phiếu chi
              </span>
            )}
          </div>
        </div>

        {/* Transactions Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 text-slate-500 border-b border-slate-200 uppercase font-bold text-[10px]">
                <th className="py-2 px-2.5">Mã Phiếu</th>
                <th className="py-2 px-2.5">Ngày</th>
                <th className="py-2 px-2.5">Loại</th>
                <th className="py-2 px-2.5">Khoản Mục</th>
                <th className="py-2 px-2.5">Đối Tượng Nộp / Nhận</th>
                <th className="py-2 px-2.5">Phương Thức</th>
                <th className="py-2 px-2.5">Số Tiền</th>
                <th className="py-2 px-2.5">Người Lập</th>
                <th className="py-2 px-2.5 text-right">Thao Tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {filteredTransactions.length === 0 && !(filterType === 'ALL' && !searchQuery.trim() && !hasDateFilter && openingCashFund && openingCashFund.totalAmount > 0) ? (
                <tr>
                  <td colSpan={9} className="py-6 text-center text-slate-400">
                    Chưa có giao dịch thu chi phù hợp.
                  </td>
                </tr>
              ) : (
                <>
                {filteredTransactions.map(t => (
                  <tr key={t.id} className="hover:bg-slate-50">
                    <td className="py-1.5 px-2.5 font-mono font-bold text-slate-700 whitespace-nowrap">
                      <div className="flex items-center gap-1.5">
                        <span>{t.code}</span>
                        {t.linkedReceiptCode && (
                          <span
                            className="px-1 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 font-mono font-bold text-[9px]"
                            title={`Tự động sinh từ phiếu nhập kho ${t.linkedReceiptCode}`}
                          >
                            {t.linkedReceiptCode}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-1.5 px-2.5 text-slate-600 font-medium whitespace-nowrap">{formatDateVN(t.date)}</td>
                    <td className="py-1.5 px-2.5 whitespace-nowrap">
                      {t.type === 'THU' ? (
                        <span className="bg-emerald-50 text-emerald-800 font-bold px-1.5 py-0.2 rounded text-[10px] border border-emerald-200">
                          + Thu
                        </span>
                      ) : (
                        <span className="bg-rose-50 text-rose-800 font-bold px-1.5 py-0.2 rounded text-[10px] border border-rose-200">
                          - Chi
                        </span>
                      )}
                    </td>
                    <td className="py-1.5 px-2.5 font-semibold text-slate-800">
                      <div className="leading-tight">{t.category}</div>
                      {t.customerRefCode && (
                        <span className="text-[10px] font-mono text-emerald-700 bg-emerald-50 px-1 rounded leading-tight">
                          {t.customerRefCode}
                        </span>
                      )}
                    </td>
                    <td className="py-1.5 px-2.5 text-slate-800 font-medium">
                      <div className="leading-tight">{t.payerReceiver}</div>
                      {t.notes && <div className="text-[10px] text-slate-400 truncate max-w-[200px] leading-tight">{t.notes}</div>}
                    </td>
                    <td className="py-1.5 px-2.5 text-slate-600 whitespace-nowrap">
                      <span className="inline-flex items-center gap-1 bg-slate-100 px-1.5 py-0.2 rounded text-[10px]">
                        {t.paymentMethod === 'Tiền mặt' ? <Banknote className="w-3 h-3 text-emerald-600" /> : <CreditCard className="w-3 h-3 text-blue-600" />}
                        {t.paymentMethod}
                      </span>
                    </td>
                    <td className="py-1.5 px-2.5 font-black text-xs whitespace-nowrap">
                      <span className={t.type === 'THU' ? 'text-emerald-700' : 'text-rose-700'}>
                        {t.type === 'THU' ? '+' : '-'}{t.amount.toLocaleString('vi-VN')} đ
                      </span>
                    </td>
                    <td className="py-1.5 px-2.5 text-slate-500 text-[11px] whitespace-nowrap">{t.createdBy}</td>
                    <td className="py-1.5 px-2.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setPrintingTransaction(t)}
                          className={`px-2 py-0.5 rounded border font-bold text-[10px] inline-flex items-center gap-1 transition cursor-pointer ${
                            t.type === 'CHI'
                              ? 'bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-200'
                              : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-emerald-200'
                          }`}
                          title={t.type === 'CHI' ? 'Xem & in Phiếu chi (Mẫu số 02 - TT)' : 'Xem & in Phiếu thu (Mẫu số 01 - TT)'}
                        >
                          <Printer className="w-3 h-3" />
                          <span>In</span>
                        </button>
                        {canDelete && (
                          t.linkedReceiptId ? (
                            <button
                              type="button"
                              disabled
                              className="p-1 text-slate-300 bg-slate-50 border border-slate-200 rounded cursor-not-allowed"
                              title={`Phiếu chi tự động từ phiếu nhập kho [${t.linkedReceiptCode || ''}]. Vào Phiếu nhập kho bấm Hủy TT nếu muốn hủy.`}
                            >
                              <Lock className="w-3.5 h-3.5" />
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={async () => {
                                if (canDelete && confirm(`Xóa phiếu ${t.code}?`)) {
                                  const res = await deleteCashTransaction(t.id);
                                  if (!res.success && res.error) {
                                    showToast(res.error, 'error');
                                  } else {
                                    showToast(`Đã xóa phiếu ${t.code}.`, 'success');
                                  }
                                }
                              }}
                              className="p-1 text-slate-400 hover:text-rose-600 rounded cursor-pointer"
                              title={`Xóa phiếu ${t.code}`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
                {filterType === 'ALL' && !searchQuery.trim() && !hasDateFilter && openingCashFund && openingCashFund.totalAmount > 0 && (
                  <tr className="bg-amber-50/70 border-t-2 border-amber-200/80">
                    <td className="py-2 px-2.5 font-mono font-bold text-amber-800 whitespace-nowrap">DK</td>
                    <td className="py-2 px-2.5 text-amber-900 font-medium whitespace-nowrap">{formatDateVN(openingCashFund.effectiveDate)}</td>
                    <td className="py-2 px-2.5 whitespace-nowrap">
                      <span className="bg-amber-100 text-amber-900 font-bold px-1.5 py-0.5 rounded text-[10px] border border-amber-300">
                        Đầu kỳ
                      </span>
                    </td>
                    <td className="py-2 px-2.5 font-bold text-amber-900">Số dư quỹ đầu kỳ</td>
                    <td className="py-2 px-2.5 text-amber-900">
                      <div className="leading-tight font-medium">
                        TM: {openingCashFund.cashOnHand.toLocaleString('vi-VN')} đ &bull; NH: {openingCashFund.bankBalance.toLocaleString('vi-VN')} đ
                      </div>
                      {openingCashFund.notes && (
                        <div className="text-[10px] text-amber-700/80 truncate max-w-[220px] leading-tight">
                          {openingCashFund.notes}
                        </div>
                      )}
                    </td>
                    <td className="py-2 px-2.5 text-amber-800 text-[10px] whitespace-nowrap">TK 111 / 112</td>
                    <td className="py-2 px-2.5 font-black text-xs text-amber-800 whitespace-nowrap">
                      {openingCashFund.totalAmount.toLocaleString('vi-VN')} đ
                    </td>
                    <td className="py-2 px-2.5 text-amber-800 text-[11px] whitespace-nowrap">{openingCashFund.updatedBy}</td>
                    <td className="py-2 px-2.5 text-right whitespace-nowrap">
                      {canManageOpeningFund && (
                        <button
                          type="button"
                          onClick={handleOpenOpeningModal}
                          className="px-2 py-0.5 rounded border border-amber-300 bg-white hover:bg-amber-100 text-amber-800 font-bold text-[10px] inline-flex items-center gap-1 cursor-pointer"
                          title="Chỉnh sửa quỹ tiền mặt đầu kỳ"
                        >
                          <Pencil className="w-3 h-3" />
                          <span>Sửa</span>
                        </button>
                      )}
                    </td>
                  </tr>
                )}
                </>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* CREATE CASH TRANSACTION MODAL */}
      {isModalOpen && (canReceipt || canPayment) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl p-5 space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-black">
                {type === 'THU' ? 'Lập Phiếu Thu Tiền (PT)' : 'Lập Phiếu Chi Tiền (PC)'}
              </h3>
              <button onClick={() => setIsModalOpen(false)} className="text-slate-600 hover:text-black">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleFormSubmit} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-black mb-1">Loại Phiếu</label>
                  <select
                    value={type}
                    onChange={(e) => {
                      const t = e.target.value as CashFlowType;
                      if (t === 'THU' && !canReceipt) return;
                      if (t === 'CHI' && !canPayment) return;
                      setType(t);
                      setCategory(t === 'THU' ? THU_CATEGORIES[0] : CHI_CATEGORIES[0]);
                    }}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-black font-medium"
                  >
                    {canReceipt && <option value="THU">Thu Tiền</option>}
                    {canPayment && <option value="CHI">Chi Tiền</option>}
                  </select>
                </div>

                <div className="relative">
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-bold text-black">
                      Ngày Giao Dịch <span className="text-rose-500">*</span>
                    </label>
                    <span className={`text-[10px] font-mono px-1 rounded ${isValidDMY(dateDMY) ? 'text-emerald-700 bg-emerald-50' : 'text-slate-500 bg-slate-100'}`}>
                      dd/MM/yyyy
                    </span>
                  </div>
                  <input
                    type="text"
                    required
                    placeholder="dd/MM/yyyy"
                    maxLength={10}
                    inputMode="numeric"
                    pattern="^(0[1-9]|[12][0-9]|3[01])\/(0[1-9]|1[0-2])\/\d{4}$"
                    title="Định dạng bắt buộc: ngày/tháng/năm (dd/MM/yyyy)"
                    value={dateDMY}
                    onChange={(e) => updateDate(e.target.value, true)}
                    onKeyDown={(e) => {
                      if (
                        !/[\d/]/.test(e.key) &&
                        !['Backspace', 'Delete', 'Tab', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'Enter', 'Escape'].includes(e.key) &&
                        !e.ctrlKey &&
                        !e.metaKey
                      ) {
                        e.preventDefault();
                      }
                    }}
                    className="w-full pl-3 pr-8 py-2 rounded-lg border border-slate-200 text-black font-semibold font-mono placeholder:font-normal placeholder:text-slate-400"
                  />
                  <div
                    className="absolute right-2 bottom-2 flex items-center justify-center p-1 text-slate-500 hover:text-emerald-600 transition rounded cursor-pointer"
                    title="Chọn ngày giao dịch từ lịch"
                  >
                    <Calendar className="w-4 h-4 pointer-events-none" />
                    <input
                      type="date"
                      tabIndex={-1}
                      aria-label="Chọn ngày giao dịch từ lịch"
                      title="Chọn ngày giao dịch từ lịch"
                      value={isValidDMY(dateDMY) ? dmyToISO(dateDMY) : ''}
                      onClick={(e) => {
                        try {
                          if ('showPicker' in e.currentTarget) {
                            e.currentTarget.showPicker();
                          }
                        } catch {
                          // ignore
                        }
                      }}
                      onChange={(e) => {
                        if (e.target.value) {
                          updateDate(e.target.value, false);
                        }
                      }}
                      className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="block font-bold text-black mb-1">Khoản Mục Thu/Chi</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-black font-medium"
                >
                  {(type === 'THU' 
                    ? THU_CATEGORIES 
                    : (expenseCategories.length > 0 ? expenseCategories.map(c => c.name) : CHI_CATEGORIES)
                  ).map(cat => (
                    <option key={cat} value={cat}>{cat}</option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-black mb-1">Số Tiền (VNĐ)</label>
                  <div className="relative">
                    <input
                      type="text"
                      inputMode="numeric"
                      placeholder="Nhập số tiền..."
                      value={amount}
                      onChange={(e) => setAmount(sanitizeOpeningInput(e.target.value))}
                      className="w-full pl-3 pr-10 py-2 rounded-lg border border-slate-200 font-bold text-black font-mono placeholder:font-normal placeholder:text-slate-400"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setCalculatorTarget('voucher')}
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1.5 rounded-md text-amber-700 bg-amber-50 hover:bg-amber-100 border border-amber-200 transition cursor-pointer"
                      title="Mở máy tính cộng/trừ số tiền"
                    >
                      <Calculator className="w-4 h-4" />
                    </button>
                  </div>
                  {(() => {
                    const numericVal = parseOpeningAmount(amount);
                    if (!numericVal) return null;
                    const detail = roundVoucherTotalDetail(numericVal);
                    return detail.adjustment > 0 ? (
                      <div className="mt-1 text-[10.5px] font-semibold text-amber-700">
                        Tự động làm tròn: {detail.roundedAmount.toLocaleString('vi-VN')} đ (+{detail.adjustment} đ)
                      </div>
                    ) : (
                      <div className="mt-1 text-[10.5px] text-slate-500">
                        {detail.roundedAmount.toLocaleString('vi-VN')} đ
                      </div>
                    );
                  })()}
                </div>

                <div>
                  <label className="block font-bold text-black mb-1">Hình Thức</label>
                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value as any)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-black font-medium"
                  >
                    <option value="Chuyển khoản">Chuyển khoản</option>
                    <option value="Tiền mặt">Tiền mặt</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-bold text-black mb-1">
                  {type === 'THU' ? 'Người Nộp Tiền / Khách Hàng' : 'Người Nhận Tiền / Đối Tác'}
                </label>
                <input
                  type="text"
                  required
                  placeholder="Họ tên hoặc tên công ty..."
                  value={payerReceiver}
                  onChange={(e) => setPayerReceiver(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-black font-medium"
                />
              </div>

              <div>
                <label className="block font-bold text-black mb-1">Liên Kết Khách Hàng (Tùy chọn)</label>
                <select
                  value={customerRefCode}
                  onChange={(e) => setCustomerRefCode(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-black font-medium"
                >
                  <option value="">-- Không liên kết --</option>
                  {customers.map(c => (
                    <option key={c.id} value={c.customerCode}>
                      {c.customerCode} - {c.customerName}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-bold text-black mb-1">Diễn Giải / Ghi Chú</label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Ghi chú đợt thanh toán, biên nhận..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-black font-medium"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-3.5 py-1.5 text-black font-semibold hover:bg-slate-100 rounded-lg"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className={`px-4 py-2 text-white font-bold rounded-lg shadow-xs ${
                    type === 'THU' ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-rose-600 hover:bg-rose-700'
                  }`}
                >
                  Lưu Phiếu
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* OPENING CASH FUND MODAL */}
      {isOpeningModalOpen && canManageOpeningFund && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-slate-900/60 backdrop-blur-xs"
          onClick={() => { if (!isSavingOpening) setIsOpeningModalOpen(false); }}
        >
          <div
            className="bg-white rounded-2xl w-full max-w-md shadow-2xl p-5 space-y-4 text-xs"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center">
                  <Landmark className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-black">
                    Nhập Quỹ Tiền Mặt Đầu Kỳ
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Tồn quỹ thực tế = Quỹ đầu kỳ + Tổng thu &minus; Tổng chi
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={isSavingOpening}
                onClick={() => setIsOpeningModalOpen(false)}
                className="text-slate-600 hover:text-black cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleOpeningSubmit} className="space-y-3">
              <div className="relative">
                <div className="flex items-center justify-between mb-1">
                  <label className="font-bold text-black">
                    Ngày Chốt Số Dư Đầu Kỳ <span className="text-rose-500">*</span>
                  </label>
                  <span className={`text-[10px] font-mono px-1 rounded ${isValidDMY(openingDateDMY) ? 'text-emerald-700 bg-emerald-50' : 'text-slate-500 bg-slate-100'}`}>
                    dd/MM/yyyy
                  </span>
                </div>
                <input
                  type="text"
                  required
                  placeholder="dd/MM/yyyy"
                  maxLength={10}
                  inputMode="numeric"
                  pattern="^(0[1-9]|[12][0-9]|3[01])\/(0[1-9]|1[0-2])\/\d{4}$"
                  title="Định dạng bắt buộc: ngày/tháng/năm (dd/MM/yyyy)"
                  value={openingDateDMY}
                  onChange={(e) => updateOpeningDate(e.target.value, true)}
                  onKeyDown={(e) => {
                    if (
                      !/[\d/]/.test(e.key) &&
                      !['Backspace', 'Delete', 'Tab', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'Enter', 'Escape'].includes(e.key) &&
                      !e.ctrlKey &&
                      !e.metaKey
                    ) {
                      e.preventDefault();
                    }
                  }}
                  className="w-full pl-3 pr-8 py-2 rounded-lg border border-slate-200 text-black font-semibold font-mono"
                />
                <div
                  className="absolute right-2 bottom-2 flex items-center justify-center p-1 text-slate-500 hover:text-amber-600 transition rounded cursor-pointer"
                  title="Chọn ngày chốt số dư đầu kỳ từ lịch"
                >
                  <Calendar className="w-4 h-4 pointer-events-none" />
                  <input
                    type="date"
                    tabIndex={-1}
                    aria-label="Chọn ngày chốt số dư đầu kỳ từ lịch"
                    value={isValidDMY(openingDateDMY) ? dmyToISO(openingDateDMY) : ''}
                    onClick={(e) => {
                      try {
                        if ('showPicker' in e.currentTarget) {
                          e.currentTarget.showPicker();
                        }
                      } catch {
                        // ignore
                      }
                    }}
                    onChange={(e) => {
                      if (e.target.value) {
                        updateOpeningDate(e.target.value, false);
                      }
                    }}
                    className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-black mb-1">
                  Quỹ Tiền Mặt Đầu Kỳ — TK 111 (VNĐ)
                </label>
                <div className="relative">
                  <input
                    type="text"
                    inputMode="numeric"
                    placeholder="Nhập số tiền..."
                    value={openingCashOnHand}
                    onChange={(e) => setOpeningCashOnHand(sanitizeOpeningInput(e.target.value))}
                    className="w-full pl-3 pr-10 py-2 rounded-lg border border-slate-200 font-bold text-black font-mono placeholder:font-normal placeholder:text-slate-400"
                  />
                  <button
                    type="button"
                    onClick={() => setCalculatorTarget('cash')}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1.5 rounded-md text-amber-700 bg-amber-50 hover:bg-amber-100 border border-amber-200 transition cursor-pointer"
                    title="Mở máy tính cộng/trừ số tiền TK 111"
                  >
                    <Calculator className="w-4 h-4" />
                  </button>
                </div>
                {(() => {
                  const val = parseOpeningAmount(openingCashOnHand);
                  if (!val) return null;
                  const detail = roundVoucherTotalDetail(val);
                  return detail.adjustment > 0 ? (
                    <div className="mt-1 text-[10.5px] font-semibold text-amber-700">
                      Tự động làm tròn: {detail.roundedAmount.toLocaleString('vi-VN')} đ (+{detail.adjustment} đ)
                    </div>
                  ) : (
                    <div className="mt-1 text-[10.5px] text-slate-500">
                      {detail.roundedAmount.toLocaleString('vi-VN')} đ
                    </div>
                  );
                })()}
              </div>

              <div>
                <label className="block font-bold text-black mb-1">
                  Tiền Gửi Ngân Hàng Đầu Kỳ — TK 112 (VNĐ)
                </label>
                <div className="relative">
                  <input
                    type="text"
                    inputMode="numeric"
                    placeholder="Nhập số tiền..."
                    value={openingBankBalance}
                    onChange={(e) => setOpeningBankBalance(sanitizeOpeningInput(e.target.value))}
                    className="w-full pl-3 pr-10 py-2 rounded-lg border border-slate-200 font-bold text-black font-mono placeholder:font-normal placeholder:text-slate-400"
                  />
                  <button
                    type="button"
                    onClick={() => setCalculatorTarget('bank')}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1.5 rounded-md text-amber-700 bg-amber-50 hover:bg-amber-100 border border-amber-200 transition cursor-pointer"
                    title="Mở máy tính cộng/trừ số tiền TK 112"
                  >
                    <Calculator className="w-4 h-4" />
                  </button>
                </div>
                {(() => {
                  const val = parseOpeningAmount(openingBankBalance);
                  if (!val) return null;
                  const detail = roundVoucherTotalDetail(val);
                  return detail.adjustment > 0 ? (
                    <div className="mt-1 text-[10.5px] font-semibold text-amber-700">
                      Tự động làm tròn: {detail.roundedAmount.toLocaleString('vi-VN')} đ (+{detail.adjustment} đ)
                    </div>
                  ) : (
                    <div className="mt-1 text-[10.5px] text-slate-500">
                      {detail.roundedAmount.toLocaleString('vi-VN')} đ
                    </div>
                  );
                })()}
              </div>

              {(() => {
                const previewCash = roundVoucherTotalDetail(parseOpeningAmount(openingCashOnHand)).roundedAmount;
                const previewBank = roundVoucherTotalDetail(parseOpeningAmount(openingBankBalance)).roundedAmount;
                const previewTotal = previewCash + previewBank;
                const previewNetFund = previewTotal + totalThu - totalChi;
                return (
                  <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 space-y-1">
                    <div className="flex justify-between text-[11.5px]">
                      <span className="text-amber-900 font-medium">Tổng quỹ đầu kỳ:</span>
                      <span className="font-mono font-black text-amber-800">
                        {previewTotal.toLocaleString('vi-VN')} đ
                      </span>
                    </div>
                    <div className="flex justify-between text-[11.5px] border-t border-amber-200/80 pt-1">
                      <span className="text-slate-700 font-medium">Tồn quỹ thực tế sau khi lưu:</span>
                      <span className={`font-mono font-black ${previewNetFund >= 0 ? 'text-blue-700' : 'text-rose-700'}`}>
                        {previewNetFund.toLocaleString('vi-VN')} đ
                      </span>
                    </div>
                  </div>
                );
              })()}

              <div>
                <label className="block font-bold text-black mb-1">Ghi Chú / Diễn Giải</label>
                <textarea
                  rows={2}
                  value={openingNotes}
                  onChange={(e) => setOpeningNotes(e.target.value)}
                  placeholder="VD: Chốt số dư quỹ tiền mặt đầu năm 2026..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-black font-medium"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  disabled={isSavingOpening}
                  onClick={() => setIsOpeningModalOpen(false)}
                  className="px-3.5 py-1.5 text-black font-semibold hover:bg-slate-100 rounded-lg cursor-pointer disabled:opacity-50"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={isSavingOpening}
                  className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white font-bold rounded-lg shadow-xs cursor-pointer disabled:opacity-50"
                >
                  {isSavingOpening ? 'Đang lưu...' : 'Lưu Quỹ Đầu Kỳ'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <CalculatorModal
        isOpen={calculatorTarget !== null}
        title={
          calculatorTarget === 'cash'
            ? 'Máy tính — Quỹ Tiền Mặt (TK 111)'
            : calculatorTarget === 'bank'
              ? 'Máy tính — Tiền Gửi Ngân Hàng (TK 112)'
              : type === 'THU'
                ? 'Máy tính — Số Tiền Phiếu Thu (VNĐ)'
                : 'Máy tính — Số Tiền Phiếu Chi (VNĐ)'
        }
        initialValue={
          calculatorTarget === 'cash'
            ? parseOpeningAmount(openingCashOnHand)
            : calculatorTarget === 'bank'
              ? parseOpeningAmount(openingBankBalance)
              : calculatorTarget === 'voucher'
                ? parseOpeningAmount(amount)
                : undefined
        }
        onApply={(value) => {
          const formatted = value > 0 ? formatMoneyInput(Math.round(value)) : '';
          if (calculatorTarget === 'cash') {
            setOpeningCashOnHand(formatted);
          } else if (calculatorTarget === 'bank') {
            setOpeningBankBalance(formatted);
          } else if (calculatorTarget === 'voucher') {
            setAmount(formatted);
          }
        }}
        onClose={() => setCalculatorTarget(null)}
      />

      <CashVoucherPrintModal
        transaction={printingTransaction}
        isOpen={Boolean(printingTransaction)}
        onClose={() => setPrintingTransaction(null)}
      />
    </div>
  );
};
