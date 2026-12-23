import React, { useState, useMemo } from 'react';
import { 
  Boxes, 
  Plus, 
  ArrowDownLeft, 
  ArrowUpRight, 
  AlertTriangle, 
  Search, 
  FileSpreadsheet, 
  PackageCheck, 
  CheckCircle, 
  X, 
  History,
  Printer,
  FileText,
  Trash2,
  Building2,
  Calendar,
  CheckCircle2,
  Receipt,
  ShieldAlert,
  HelpCircle,
  Check,
  AlertCircle,
  Clock,
  Lock,
  Pencil,
  Wallet,
  RotateCcw
} from 'lucide-react';
import { InventoryItem, InventoryTransaction, ItemCategory, GoodsReceiptNote, GoodsIssueNote, CustomerPdfDocument, CashTransaction, isGoodsReceiptPaid, isGoodsIssueApproved } from '../types';
import { useData } from '../context/DataContext';
import { useAuth } from '../context/AuthContext';
import { exportInventoryToExcel } from '../utils/exportUtils';
import { formatDateVN } from '../utils/dateUtils';
import { getReceiptCancelBlockReason } from '../utils/inventoryGuards';
import { GoodsReceiptModal } from './GoodsReceiptModal';
import { GoodsReceiptPrintModal } from './GoodsReceiptPrintModal';
import { GoodsIssueModal } from './GoodsIssueModal';
import { GoodsIssuePrintModal } from './GoodsIssuePrintModal';
import { CashVoucherPrintModal } from './CashVoucherPrintModal';
import { InvoicePdfManager } from './InvoicePdfManager';

export const InventoryView: React.FC = () => {
  const { 
    inventory, 
    inventoryTransactions, 
    goodsReceipts,
    markGoodsReceiptPaid,
    cancelGoodsReceiptPayment,
    updateGoodsReceiptPdfs,
    deleteGoodsReceipt,
    goodsIssues,
    approveGoodsIssue,
    cancelGoodsIssueApproval,
    deleteGoodsIssue,
    deleteInventoryItem,
    checkInventoryItemUsage,
    purgeTestInventoryAndReceipts,
    customers,
    suppliers,
    cashTransactions
  } = useData();
  const { currentUser, hasPermission } = useAuth();
  const canViewInventory = hasPermission('inventory_view');
  const canImport = hasPermission('inventory_import');
  const canExport = hasPermission('inventory_export');
  const canExcel = hasPermission('inventory_excel_export');
  const canManageItem = hasPermission('catalog_item_manage');
  const canViewPdf = hasPermission('customer_pdf_view');

  // Active tab: 'stock' (Tồn kho) | 'receipts' (Phiếu nhập kho) | 'issues' (Phiếu xuất kho) | 'history' (Lịch sử giao dịch)
  const [activeTab, setActiveTab] = useState<'stock' | 'receipts' | 'issues' | 'history'>('stock');
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [receiptSearchQuery, setReceiptSearchQuery] = useState('');
  const [receiptPaymentFilter, setReceiptPaymentFilter] = useState<'ALL' | 'UNPAID' | 'PAID'>('ALL');
  const [issueSearchQuery, setIssueSearchQuery] = useState('');
  const [issueApprovalFilter, setIssueApprovalFilter] = useState<'ALL' | 'PENDING' | 'APPROVED'>('ALL');

  // Toast Notification
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);
  const showToast = (message: string, type: 'success' | 'error' = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  };


  // --- GOODS RECEIPT MODALS (MULTI-ITEM & PRINTING) ---
  const [isGoodsReceiptModalOpen, setIsGoodsReceiptModalOpen] = useState(false);
  const [preselectedItemForReceipt, setPreselectedItemForReceipt] = useState<InventoryItem | null>(null);
  const [editingReceipt, setEditingReceipt] = useState<GoodsReceiptNote | null>(null);

  const [isPrintModalOpen, setIsPrintModalOpen] = useState(false);
  const [selectedReceiptForPrint, setSelectedReceiptForPrint] = useState<GoodsReceiptNote | null>(null);

  const [deletingReceipt, setDeletingReceipt] = useState<GoodsReceiptNote | null>(null);
  const [payingReceipt, setPayingReceipt] = useState<GoodsReceiptNote | null>(null);
  const [payingPaymentMethod, setPayingPaymentMethod] = useState<'Tiền mặt' | 'Chuyển khoản'>('Chuyển khoản');
  const [isPayingReceipt, setIsPayingReceipt] = useState(false);
  const [unpayingReceipt, setUnpayingReceipt] = useState<GoodsReceiptNote | null>(null);
  const [isUnpayingReceipt, setIsUnpayingReceipt] = useState(false);
  const [printingCashVoucher, setPrintingCashVoucher] = useState<CashTransaction | null>(null);

  // --- QUẢN LÝ FILE PDF HÓA ĐƠN CỦA PHIẾU NHẬP KHO ĐÃ LƯU ---
  const [managingPdfReceiptId, setManagingPdfReceiptId] = useState<string | null>(null);
  const [draftReceiptPdfs, setDraftReceiptPdfs] = useState<CustomerPdfDocument[]>([]);
  const [receiptPdfUploading, setReceiptPdfUploading] = useState(false);
  const [isSavingReceiptPdfs, setIsSavingReceiptPdfs] = useState(false);
  const [receiptPdfError, setReceiptPdfError] = useState('');

  const managingPdfReceipt = useMemo(
    () => goodsReceipts.find(r => r.id === managingPdfReceiptId) || null,
    [goodsReceipts, managingPdfReceiptId]
  );

  const handleOpenReceiptPdfModal = (rc: GoodsReceiptNote) => {
    if (!canViewPdf) return;
    setManagingPdfReceiptId(rc.id);
    setDraftReceiptPdfs(rc.pdfDocuments || []);
    setReceiptPdfError('');
  };

  const handleSaveReceiptPdfs = async () => {
    if (!managingPdfReceipt || !canImport || !canViewPdf) return;
    try {
      setIsSavingReceiptPdfs(true);
      setReceiptPdfError('');
      await updateGoodsReceiptPdfs(managingPdfReceipt.id, draftReceiptPdfs);
      setManagingPdfReceiptId(null);
      showToast(`Đã cập nhật ${draftReceiptPdfs.length} file PDF hóa đơn cho phiếu ${managingPdfReceipt.receiptCode}!`);
    } catch (err: any) {
      setReceiptPdfError(err?.message || 'Lỗi khi lưu danh sách hóa đơn PDF!');
    } finally {
      setIsSavingReceiptPdfs(false);
    }
  };

  // --- XÓA VẬT TƯ TỒN KHO ---
  const [deletingItemTarget, setDeletingItemTarget] = useState<{
    item: InventoryItem;
    usage: { isUsed: boolean; reasons: string[]; details: string[] };
  } | null>(null);

  // --- GOODS ISSUE MODALS (MẪU SỐ 02 - VT / TT 200/2014/TT-BTC) ---
  const [isGoodsIssueModalOpen, setIsGoodsIssueModalOpen] = useState(false);
  const [preselectedItemForIssue, setPreselectedItemForIssue] = useState<InventoryItem | null>(null);
  const [editingIssue, setEditingIssue] = useState<GoodsIssueNote | null>(null);
  const [selectedIssueForPrint, setSelectedIssueForPrint] = useState<GoodsIssueNote | null>(null);
  const [isIssuePrintModalOpen, setIsIssuePrintModalOpen] = useState(false);
  const [approvingIssue, setApprovingIssue] = useState<GoodsIssueNote | null>(null);
  const [isApprovingIssue, setIsApprovingIssue] = useState(false);
  const [unapprovingIssue, setUnapprovingIssue] = useState<GoodsIssueNote | null>(null);
  const [isUnapprovingIssue, setIsUnapprovingIssue] = useState(false);
  const [deletingIssue, setDeletingIssue] = useState<GoodsIssueNote | null>(null);

  // Stock calculations
  const totalStockValue = inventory.reduce((s, i) => s + (i.stockQuantity * i.unitPrice), 0);
  const lowStockCount = inventory.filter(i => i.stockQuantity <= i.minAlertQuantity).length;
  const totalReceiptsAmount = goodsReceipts.reduce((s, r) => s + (r.totalAmount || 0), 0);

  // Filter items in stock tab
  const filteredItems = inventory.filter(item => {
    if (categoryFilter !== 'ALL' && item.category !== categoryFilter) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      return (
        item.name.toLowerCase().includes(q) ||
        item.code.toLowerCase().includes(q) ||
        item.brand.toLowerCase().includes(q) ||
        (item.location && item.location.toLowerCase().includes(q))
      );
    }
    return true;
  });

  // Filter goods receipts in receipts tab
  const filteredReceipts = useMemo(() => {
    return goodsReceipts.filter(rc => {
      const paid = isGoodsReceiptPaid(rc);
      if (receiptPaymentFilter === 'PAID' && !paid) return false;
      if (receiptPaymentFilter === 'UNPAID' && paid) return false;
      if (!receiptSearchQuery.trim()) return true;
      const q = receiptSearchQuery.toLowerCase().trim();
      return (
        rc.receiptCode.toLowerCase().includes(q) ||
        rc.supplierName.toLowerCase().includes(q) ||
        (rc.delivererName && rc.delivererName.toLowerCase().includes(q)) ||
        (rc.warehouseName && rc.warehouseName.toLowerCase().includes(q)) ||
        rc.items.some(it => it.itemName.toLowerCase().includes(q) || it.itemCode.toLowerCase().includes(q))
      );
    });
  }, [goodsReceipts, receiptSearchQuery, receiptPaymentFilter]);

  const unpaidReceiptsCount = useMemo(
    () => goodsReceipts.filter(rc => !isGoodsReceiptPaid(rc)).length,
    [goodsReceipts]
  );

  // Filter goods issues in issues tab
  const filteredIssues = useMemo(() => {
    return goodsIssues.filter(iss => {
      const approved = isGoodsIssueApproved(iss);
      if (issueApprovalFilter === 'APPROVED' && !approved) return false;
      if (issueApprovalFilter === 'PENDING' && approved) return false;
      if (!issueSearchQuery.trim()) return true;
      const q = issueSearchQuery.toLowerCase().trim();
      return (
        iss.issueCode.toLowerCase().includes(q) ||
        (iss.receiverName && iss.receiverName.toLowerCase().includes(q)) ||
        (iss.customerName && iss.customerName.toLowerCase().includes(q)) ||
        (iss.customerCode && iss.customerCode.toLowerCase().includes(q)) ||
        (iss.warehouseName && iss.warehouseName.toLowerCase().includes(q)) ||
        iss.items.some(it => it.itemName.toLowerCase().includes(q) || it.itemCode.toLowerCase().includes(q))
      );
    });
  }, [goodsIssues, issueSearchQuery, issueApprovalFilter]);

  const pendingIssuesCount = useMemo(
    () => goodsIssues.filter(iss => !isGoodsIssueApproved(iss)).length,
    [goodsIssues]
  );

  // Open multi-item Goods Receipt modal (create mode)
  const handleOpenGoodsReceipt = (item?: InventoryItem) => {
    if (!canImport) return;
    setEditingReceipt(null);
    setPreselectedItemForReceipt(item || null);
    setIsGoodsReceiptModalOpen(true);
  };

  // Open Goods Receipt modal in Edit mode (strictly blocked for paid receipts)
  const handleOpenEditReceipt = (receipt: GoodsReceiptNote) => {
    if (!canImport) return;
    if (isGoodsReceiptPaid(receipt) || receipt.stockApplied === true) {
      showToast('Phiếu nhập kho đã thanh toán nên không thể chỉnh sửa!', 'error');
      return;
    }
    setPreselectedItemForReceipt(null);
    setEditingReceipt(receipt);
    setIsGoodsReceiptModalOpen(true);
  };

  // Execute mark receipt as paid (applies stock, creates Phiếu chi Mẫu 02-TT & locks editing)
  const handleConfirmPayReceipt = async () => {
    if (!canImport || !payingReceipt || isPayingReceipt) return;
    setIsPayingReceipt(true);
    try {
      const res = await markGoodsReceiptPaid(payingReceipt.id, payingPaymentMethod);
      if (res.success) {
        const deductedAmount = res.paymentVoucherAmount ?? payingReceipt.totalAmount;
        showToast(
          `Đã thanh toán phiếu [${payingReceipt.receiptCode}]! Đã cộng tồn kho${res.paymentVoucherCode ? `, tự động tạo phiếu chi [${res.paymentVoucherCode}] (đã trừ quỹ tiền -${deductedAmount.toLocaleString('vi-VN')} đ)` : ` (đã trừ quỹ tiền -${deductedAmount.toLocaleString('vi-VN')} đ)`} và khóa chỉnh sửa.`,
          'success'
        );
        setPayingReceipt(null);
      } else {
        showToast(res.error || 'Lỗi khi xác nhận thanh toán phiếu nhập kho', 'error');
      }
    } finally {
      setIsPayingReceipt(false);
    }
  };

  // Open CashVoucherPrintModal for the Phiếu chi linked to a paid goods receipt
  const handleOpenLinkedCashVoucher = (rc: GoodsReceiptNote) => {
    const deterministicId = `cash_rc_${rc.id}`;
    const found =
      cashTransactions.find((t) => rc.paymentVoucherId && t.id === rc.paymentVoucherId) ||
      cashTransactions.find((t) => t.id === deterministicId) ||
      cashTransactions.find((t) => t.linkedReceiptId === rc.id) ||
      (rc.paymentVoucherCode
        ? cashTransactions.find((t) => t.code === rc.paymentVoucherCode)
        : undefined) ||
      cashTransactions.find(
        (t) =>
          t.type === 'CHI' &&
          t.source === 'GOODS_RECEIPT' &&
          Boolean(rc.receiptCode) &&
          t.linkedReceiptCode === rc.receiptCode
      );
    if (found) {
      setPrintingCashVoucher(found);
    } else {
      showToast('Không tìm thấy phiếu chi tương ứng trong sổ quỹ tiền mặt.', 'error');
    }
  };

  // Open Print Modal for a specific receipt
  const handleOpenPrintReceipt = (receipt: GoodsReceiptNote) => {
    setSelectedReceiptForPrint(receipt);
    setIsPrintModalOpen(true);
  };

  // Callback when a receipt is created or updated
  const handleReceiptSaved = (receipt: GoodsReceiptNote, isEdit: boolean) => {
    const paid = isGoodsReceiptPaid(receipt);
    const voucherNote = receipt.paymentVoucherCode
      ? `, đã tạo phiếu chi [${receipt.paymentVoucherCode}]`
      : '';
    if (isEdit) {
      showToast(
        paid
          ? `Đã cập nhật và xác nhận thanh toán phiếu [${receipt.receiptCode}] (đã cộng tồn kho${voucherNote} & khóa sửa).`
          : `Đã cập nhật phiếu nhập kho [${receipt.receiptCode}] (chưa thanh toán - chưa cộng tồn kho).`,
        'success'
      );
    } else {
      showToast(
        paid
          ? `Đã lập & thanh toán phiếu [${receipt.receiptCode}] (đã cộng tồn kho${voucherNote} & khóa sửa).`
          : `Đã lưu phiếu [${receipt.receiptCode}] ở trạng thái Chưa thanh toán (chưa cộng tồn kho, vẫn sửa được).`,
        'success'
      );
    }
  };

  // Callback when a receipt is saved and user chose to print immediately
  const handleReceiptSavedAndPrint = (receipt: GoodsReceiptNote) => {
    const paid = isGoodsReceiptPaid(receipt);
    const voucherNote = receipt.paymentVoucherCode
      ? `, đã tạo phiếu chi [${receipt.paymentVoucherCode}] (-${(Number(receipt.totalAmount) || 0).toLocaleString('vi-VN')} đ)`
      : '';
    showToast(
      paid
        ? `Đã lưu & thanh toán phiếu [${receipt.receiptCode}] (đã cộng tồn kho${voucherNote})!`
        : `Đã lưu phiếu [${receipt.receiptCode}] (chưa thanh toán - chưa cộng tồn kho)!`,
      'success'
    );
    setSelectedReceiptForPrint(receipt);
    setIsPrintModalOpen(true);
  };

  // Execute cancel receipt payment (reverts stock, deletes linked Phiếu chi, restores cash fund & unlocks edit/delete)
  const handleConfirmUnpayReceipt = async () => {
    if (!canImport || !unpayingReceipt || isUnpayingReceipt) return;
    setIsUnpayingReceipt(true);
    try {
      const res = await cancelGoodsReceiptPayment(unpayingReceipt.id);
      if (res.success) {
        const voucherCode = res.deletedVoucherCode || unpayingReceipt.paymentVoucherCode;
        const restoredText =
          res.restoredAmount && res.restoredAmount > 0
            ? ` và cộng lại quỹ tiền +${res.restoredAmount.toLocaleString('vi-VN')} đ`
            : '';
        showToast(
          `Đã hủy thanh toán phiếu [${unpayingReceipt.receiptCode}]! Tồn kho đã được trừ lại${voucherCode ? `, đã xóa phiếu chi [${voucherCode}]${restoredText}` : restoredText}, phiếu đã mở khóa sửa/xóa.`,
          'success'
        );
        setUnpayingReceipt(null);
      } else {
        showToast(res.error || 'Lỗi khi hủy thanh toán phiếu nhập kho', 'error');
      }
    } finally {
      setIsUnpayingReceipt(false);
    }
  };

  // Execute delete goods receipt (strictly blocked for paid receipts)
  const handleConfirmDeleteReceipt = async () => {
    if (!canImport || !deletingReceipt) return;
    if (isGoodsReceiptPaid(deletingReceipt) || deletingReceipt.stockApplied === true) {
      showToast('Phiếu nhập kho đã thanh toán nên không thể xóa! Vui lòng hủy thanh toán trước.', 'error');
      setDeletingReceipt(null);
      return;
    }
    const res = await deleteGoodsReceipt(deletingReceipt.id);
    if (res.success) {
      showToast(
        `Đã xóa phiếu chưa thanh toán [${deletingReceipt.receiptCode}] (không ảnh hưởng tồn kho).`,
        'success'
      );
    } else {
      showToast(res.error || 'Lỗi khi xóa phiếu nhập kho', 'error');
    }
    setDeletingReceipt(null);
  };

  // --- DELETE INVENTORY ITEM HANDLERS ---
  const handlePromptDeleteItem = (item: InventoryItem) => {
    if (!canManageItem) return;
    const usage = checkInventoryItemUsage(item);
    setDeletingItemTarget({
      item,
      usage
    });
  };

  const handleConfirmDeleteItem = async () => {
    if (!canManageItem || !deletingItemTarget) return;

    if (deletingItemTarget.usage.isUsed) {
      showToast('Không thể xóa vật tư đã phát sinh giao dịch hoặc đang có tồn kho!', 'error');
      setDeletingItemTarget(null);
      return;
    }

    const res = await deleteInventoryItem(deletingItemTarget.item.id);
    if (res.success) {
      showToast(`Đã xóa thành công vật tư [${deletingItemTarget.item.code}] ${deletingItemTarget.item.name} khỏi hệ thống`, 'success');
    } else {
      showToast(res.error || 'Lỗi khi xóa vật tư', 'error');
    }
    setDeletingItemTarget(null);
  };

  const handleForceDeleteItem = async () => {
    if (!canManageItem || !deletingItemTarget) return;
    const res = await deleteInventoryItem(deletingItemTarget.item.id, true);
    if (res.success) {
      showToast(`Đã xóa vật tư [${deletingItemTarget.item.code}] ${deletingItemTarget.item.name}`, 'success');
    } else {
      showToast(res.error || 'Lỗi khi xóa vật tư', 'error');
    }
    setDeletingItemTarget(null);
  };


  // --- GOODS ISSUE HANDLERS (MẪU SỐ 02 - VT) ---
  const handleOpenExportStock = (item?: InventoryItem) => {
    if (!canExport) return;
    setEditingIssue(null);
    setPreselectedItemForIssue(item || null);
    setIsGoodsIssueModalOpen(true);
  };

  const handleOpenEditIssue = (issue: GoodsIssueNote) => {
    if (!canExport) return;
    if (isGoodsIssueApproved(issue)) {
      showToast('Phiếu xuất kho đã phê chuẩn nên không thể chỉnh sửa!', 'error');
      return;
    }
    setPreselectedItemForIssue(null);
    setEditingIssue(issue);
    setIsGoodsIssueModalOpen(true);
  };

  const handleOpenPrintIssue = (issue: GoodsIssueNote) => {
    setSelectedIssueForPrint(issue);
    setIsIssuePrintModalOpen(true);
  };

  const handleIssueSaved = (issue: GoodsIssueNote, isEdit: boolean) => {
    const approved = isGoodsIssueApproved(issue);
    if (isEdit) {
      showToast(
        approved
          ? `Đã cập nhật và phê chuẩn phiếu xuất kho [${issue.issueCode}] (đã trừ tồn kho ${issue.totalQuantity} sản phẩm & khóa sửa).`
          : `Đã cập nhật phiếu xuất kho [${issue.issueCode}] (chờ phê chuẩn - chưa trừ tồn kho).`,
        'success'
      );
    } else {
      showToast(
        approved
          ? `Đã lập & phê chuẩn phiếu xuất kho [${issue.issueCode}] (đã trừ tồn kho ${issue.totalQuantity} sản phẩm & khóa sửa).`
          : `Đã lưu phiếu xuất kho [${issue.issueCode}] ở trạng thái Chờ phê chuẩn (chưa trừ tồn kho, vẫn sửa được).`,
        'success'
      );
    }
    setActiveTab('issues');
  };

  const handleIssueSavedAndPrint = (issue: GoodsIssueNote) => {
    setSelectedIssueForPrint(issue);
    setIsIssuePrintModalOpen(true);
  };

  const handleConfirmApproveIssue = async () => {
    if (!canExport || !approvingIssue || isApprovingIssue) return;
    setIsApprovingIssue(true);
    try {
      const res = await approveGoodsIssue(approvingIssue.id);
      if (res.success) {
        showToast(
          `Đã phê chuẩn phiếu xuất kho [${approvingIssue.issueCode}]! Đã trừ tồn kho ${approvingIssue.totalQuantity} sản phẩm và khóa chỉnh sửa.`,
          'success'
        );
        setApprovingIssue(null);
      } else {
        showToast(res.error || 'Không thể phê chuẩn phiếu xuất kho', 'error');
      }
    } finally {
      setIsApprovingIssue(false);
    }
  };

  const handleConfirmUnapproveIssue = async () => {
    if (!canExport || !unapprovingIssue || isUnapprovingIssue) return;
    setIsUnapprovingIssue(true);
    try {
      const res = await cancelGoodsIssueApproval(unapprovingIssue.id);
      if (res.success) {
        showToast(
          `Đã hủy phê chuẩn phiếu xuất kho [${unapprovingIssue.issueCode}]! Tồn kho đã được cộng lại ${unapprovingIssue.totalQuantity} sản phẩm và phiếu đã mở khóa sửa/xóa.`,
          'success'
        );
        setUnapprovingIssue(null);
      } else {
        showToast(res.error || 'Lỗi khi hủy phê chuẩn phiếu xuất kho', 'error');
      }
    } finally {
      setIsUnapprovingIssue(false);
    }
  };

  const handleConfirmDeleteIssue = async () => {
    if (!canExport || !deletingIssue) return;
    if (isGoodsIssueApproved(deletingIssue)) {
      showToast('Phiếu xuất kho đã phê chuẩn nên không thể xóa! Vui lòng hủy phê chuẩn trước.', 'error');
      setDeletingIssue(null);
      return;
    }
    const res = await deleteGoodsIssue(deletingIssue.id);
    if (res.success) {
      showToast(
        `Đã xóa phiếu xuất kho chờ phê chuẩn [${deletingIssue.issueCode}] (không ảnh hưởng tồn kho).`,
        'success'
      );
    } else {
      showToast(res.error || 'Lỗi khi xóa phiếu xuất kho', 'error');
    }
    setDeletingIssue(null);
  };

  if (!canViewInventory) return null;

  return (
    <div className="space-y-2">
      {/* Toast Alert */}
      {toast && (
        <div 
          className={`fixed bottom-5 right-5 z-50 px-4 py-3 rounded-xl shadow-lg border flex items-center gap-2.5 transition-all animate-bounce ${
            toast.type === 'success' 
              ? 'bg-emerald-600 text-white border-emerald-500' 
              : 'bg-rose-600 text-white border-rose-500'
          }`}
        >
          {toast.type === 'success' ? <CheckCircle2 className="w-5 h-5 shrink-0" /> : <AlertTriangle className="w-5 h-5 shrink-0" />}
          <span className="text-xs sm:text-sm font-semibold">{toast.message}</span>
          <button onClick={() => setToast(null)} className="ml-2 hover:opacity-80">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Top Header Card (Ultra-compact) */}
      <div className="bg-white py-1.5 px-3 rounded-lg border border-slate-200 shadow-2xs flex flex-wrap sm:flex-nowrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-bold text-slate-800 tracking-tight whitespace-nowrap">Quản Lý Xuất - Nhập - Tồn Kho</h2>
          <span className="hidden md:inline-block text-[11px] bg-emerald-50 text-emerald-700 font-semibold px-1.5 py-0.5 rounded border border-emerald-200">
            Vật tư Solar & Thiết bị
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {canExcel && (
            <button
              type="button"
              onClick={() => { if (canExcel) exportInventoryToExcel(filteredItems); }}
              className="px-2.5 py-1 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center gap-1 shadow-2xs cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
              <span>Xuất Excel</span>
            </button>
          )}

          {/* Button: Lập Phiếu Nhập Kho (Hỗ trợ nhập nhiều mặt hàng + in phiếu) */}
          {canImport && (
            <button
              type="button"
              onClick={() => handleOpenGoodsReceipt()}
              className="px-2.5 py-1 rounded-md bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold flex items-center gap-1 shadow-xs transition cursor-pointer active:scale-95"
              title="Lập phiếu nhập kho nhiều mặt hàng và in phiếu"
            >
              <PackageCheck className="w-3.5 h-3.5" />
              <span>Nhập kho (PN)</span>
            </button>
          )}

          {/* Button: Xuất Kho (PX) - Lập Phiếu Xuất Kho Mẫu số 02 - VT (TT 200/2014/TT-BTC) */}
          {canExport && (
            <button
              type="button"
              onClick={() => handleOpenExportStock()}
              className="px-2.5 py-1 rounded-md bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold flex items-center gap-1 shadow-xs transition cursor-pointer active:scale-95"
              title="Lập phiếu xuất kho theo Mẫu số 02 - VT (TT 200/2014/TT-BTC) — chỉ trừ tồn kho sau khi phê chuẩn và chỉ cho phép xuất ≤ tồn kho"
            >
              <ArrowUpRight className="w-3.5 h-3.5" />
              <span>Xuất Kho (PX)</span>
            </button>
          )}
        </div>
      </div>

      {/* Summary KPI Badges (4 cards - Ultra-compact single row / slim height) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
        <div className="bg-white py-1 px-2.5 rounded-lg border border-slate-200 shadow-2xs flex items-center justify-between">
          <div className="min-w-0">
            <span className="text-[10px] text-slate-500 font-semibold uppercase block truncate">Giá Trị Tồn Kho</span>
            <div className="text-sm font-bold text-slate-900 leading-tight truncate">
              {totalStockValue.toLocaleString('vi-VN')} <span className="text-[10px] font-normal text-slate-500">đ</span>
            </div>
          </div>
          <span className="text-[10px] text-slate-400 font-medium whitespace-nowrap bg-slate-50 px-1.5 py-0.5 rounded border border-slate-100 shrink-0 ml-1">
            {inventory.length} mục
          </span>
        </div>

        <div className="bg-white py-1 px-2.5 rounded-lg border border-slate-200 shadow-2xs flex items-center justify-between">
          <div className="min-w-0">
            <span className="text-[10px] text-slate-500 font-semibold uppercase block truncate">Cần Nhập Thêm</span>
            <div className="text-sm font-bold text-amber-600 leading-tight flex items-center gap-1 truncate">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
              <span>{lowStockCount}</span>
              <span className="text-[10px] font-normal text-slate-500">vật tư thiếu</span>
            </div>
          </div>
          <span className="text-[10px] text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded font-bold border border-amber-200 shrink-0 ml-1">
            Cảnh báo
          </span>
        </div>

        {/* Goods Receipts KPI Card */}
        <div 
          onClick={() => setActiveTab('receipts')}
          className="bg-white py-1 px-2.5 rounded-lg border border-slate-200 shadow-2xs hover:border-emerald-500 transition cursor-pointer group flex items-center justify-between"
        >
          <div className="min-w-0">
            <span className="text-[10px] text-slate-500 font-semibold uppercase block truncate group-hover:text-emerald-700">Phiếu Nhập (PN)</span>
            <div className="text-sm font-bold text-emerald-800 leading-tight flex items-center gap-1 truncate">
              <Receipt className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span>{goodsReceipts.length}</span>
              <span className="text-[10px] font-normal text-slate-500">phiếu lập</span>
            </div>
          </div>
          <span className="text-[10px] text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded font-bold border border-emerald-200 group-hover:bg-emerald-100 shrink-0 ml-1">
            In &bull; Xem
          </span>
        </div>

        <div
          onClick={() => setActiveTab('issues')}
          className="bg-white py-1 px-2.5 rounded-lg border border-slate-200 shadow-2xs hover:border-orange-500 transition cursor-pointer group flex items-center justify-between"
        >
          <div className="min-w-0">
            <span className="text-[10px] text-slate-500 font-semibold uppercase block truncate group-hover:text-orange-700">Phiếu Xuất (PX)</span>
            <div className="text-sm font-bold text-orange-700 leading-tight flex items-center gap-1 truncate">
              <ArrowUpRight className="w-3.5 h-3.5 text-orange-600 shrink-0" />
              <span>{goodsIssues.length}</span>
              <span className="text-[10px] font-normal text-slate-500">
                {pendingIssuesCount > 0 ? `(${pendingIssuesCount} chờ duyệt)` : 'phiếu lập'}
              </span>
            </div>
          </div>
          <span className="text-[10px] text-orange-700 bg-orange-50 px-1.5 py-0.5 rounded font-bold border border-orange-200 group-hover:bg-orange-100 shrink-0 ml-1">
            In &bull; Duyệt
          </span>
        </div>
      </div>

      {/* Switcher Tab (4 Tabs) */}
      <div className="flex items-center gap-2 border-b border-slate-200 text-xs font-bold overflow-x-auto">
        <button
          type="button"
          onClick={() => setActiveTab('stock')}
          className={`pb-1.5 px-2.5 border-b-2 flex items-center gap-1.5 transition whitespace-nowrap cursor-pointer ${
            activeTab === 'stock' ? 'border-emerald-600 text-emerald-700 font-extrabold' : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Boxes className="w-4 h-4" />
          <span>1. Bảng Tồn Kho Vật Tư ({filteredItems.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('receipts')}
          className={`pb-1.5 px-2.5 border-b-2 flex items-center gap-1.5 transition whitespace-nowrap cursor-pointer ${
            activeTab === 'receipts' ? 'border-emerald-600 text-emerald-700 font-extrabold' : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Receipt className="w-4 h-4 text-emerald-600" />
          <span>2. Phiếu Nhập Kho (PN)</span>
          <span className="px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
            {goodsReceipts.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('issues')}
          className={`pb-1.5 px-2.5 border-b-2 flex items-center gap-1.5 transition whitespace-nowrap cursor-pointer ${
            activeTab === 'issues' ? 'border-orange-600 text-orange-700 font-extrabold' : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <ArrowUpRight className="w-4 h-4 text-orange-600" />
          <span>3. Phiếu Xuất Kho (PX)</span>
          <span className="px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-orange-100 text-orange-800">
            {goodsIssues.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('history')}
          className={`pb-1.5 px-2.5 border-b-2 flex items-center gap-1.5 transition whitespace-nowrap cursor-pointer ${
            activeTab === 'history' ? 'border-emerald-600 text-emerald-700 font-extrabold' : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <History className="w-4 h-4" />
          <span>4. Lịch Sử Giao Dịch ({inventoryTransactions.length})</span>
        </button>
      </div>

      {/* ========================================================================= */}
      {/* TAB 1: STOCK VIEW (BẢNG TỒN KHO) */}
      {/* ========================================================================= */}
      {activeTab === 'stock' && (
        <div className="space-y-2">
          {/* Filters */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <div className="relative sm:col-span-2">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2" />
              <input
                type="text"
                placeholder="Tìm mã vật tư, tên thiết bị, hãng, vị trí kho..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-3 py-1.5 text-xs bg-white rounded-lg border border-slate-200 focus:outline-emerald-500"
              />
            </div>
            <div>
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="w-full px-3 py-1.5 text-xs bg-white rounded-lg border border-slate-200 font-semibold text-slate-700 focus:outline-emerald-500"
              >
                <option value="ALL">Tất cả danh mục vật tư</option>
                <option value="INVERTER">Biến tần (Inverter)</option>
                <option value="BATTERY">Pin lưu trữ (Battery)</option>
                <option value="PANEL">Tấm pin PV (Solar Panel)</option>
                <option value="CABLE">Dây cáp DC & AC</option>
                <option value="ACCESSORY">Phụ kiện & Khung</option>
              </select>
            </div>
          </div>

          {/* Table: Compact density */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 text-slate-600 border-b border-slate-200 uppercase font-bold text-[9.5px] tracking-wider">
                    <th className="py-1.5 px-2 w-8 text-center">STT</th>
                    <th className="py-1.5 px-2">Mã VT</th>
                    <th className="py-1.5 px-2 min-w-[200px]">Tên Vật Tư Thiết Bị</th>
                    <th className="py-1.5 px-2">Danh Mục & Hãng</th>
                    <th className="py-1.5 px-2 text-center">ĐVT</th>
                    <th className="py-1.5 px-2 text-center">Số Lượng Tồn</th>
                    <th className="py-1.5 px-2 text-center">Tối Thiểu</th>
                    <th className="py-1.5 px-2 text-right">Đơn Giá Tiêu Chuẩn</th>
                    <th className="py-1.5 px-2 text-right">Tổng Giá Trị</th>
                    <th className="py-1.5 px-2 text-center w-28">Thao Tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-700">
                  {filteredItems.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="py-12 text-center text-slate-400">
                        <Boxes className="w-10 h-10 mx-auto text-slate-300 mb-2 stroke-1" />
                        <p className="font-semibold text-slate-600 text-xs">Kho hàng chưa có dữ liệu tồn kho</p>
                        <p className="text-[11px] text-slate-400 mt-0.5">Toàn bộ dữ liệu mẫu đã được làm sạch. Bấm nút <b>"Nhập kho (PN)"</b> ở góc trên để lập phiếu nhập kho thực tế.</p>
                      </td>
                    </tr>
                  ) : (
                    filteredItems.map((item, idx) => {
                      const isLow = item.stockQuantity <= item.minAlertQuantity;
                      return (
                      <tr key={item.id} className="hover:bg-slate-50/70 transition border-b border-slate-100">
                        <td className="py-[3px] px-2 text-center text-slate-400 font-medium text-[10px]">
                          {idx + 1}
                        </td>
                        <td className="py-[3px] px-2 font-mono font-bold text-emerald-700 whitespace-nowrap text-[10.5px]">
                          {item.code}
                        </td>
                        <td className="py-[3px] px-2">
                          <div className="font-bold text-slate-900 leading-tight text-[11px] truncate max-w-[260px]" title={item.name}>
                            {item.name}
                          </div>
                          {item.location && (
                            <div className="text-[9px] text-slate-400 leading-none mt-0.5">{item.location}</div>
                          )}
                        </td>
                        <td className="py-[3px] px-2 whitespace-nowrap">
                          <span className="bg-slate-100 text-slate-700 px-1.5 py-0.2 rounded text-[9.5px] font-bold leading-tight">
                            {item.category} &bull; {item.brand}
                          </span>
                        </td>
                        <td className="py-[3px] px-2 text-center text-slate-600 whitespace-nowrap font-medium text-[10.5px]">
                          {item.unit}
                        </td>
                        <td className="py-[3px] px-2 text-center whitespace-nowrap">
                          <span className={`font-mono font-black text-[11px] px-1.5 py-0.2 rounded ${
                            isLow ? 'bg-rose-100 text-rose-700' : 'bg-emerald-50 text-emerald-800'
                          }`}>
                            {item.stockQuantity}
                          </span>
                        </td>
                        <td className="py-[3px] px-2 text-center text-slate-400 font-mono text-[10px] whitespace-nowrap">
                          {item.minAlertQuantity}
                        </td>
                        <td className="py-[3px] px-2 text-right font-mono font-bold text-slate-800 text-[10.5px] whitespace-nowrap">
                          {item.unitPrice.toLocaleString('vi-VN')} đ
                        </td>
                        <td className="py-[3px] px-2 text-right font-mono font-black text-emerald-800 text-[10.5px] whitespace-nowrap">
                          {(item.stockQuantity * item.unitPrice).toLocaleString('vi-VN')} đ
                        </td>
                        <td className="py-[3px] px-2 text-center whitespace-nowrap">
                          <div className="flex items-center justify-center gap-1">
                            {/* Nút Nhập thêm: Mở modal Nhập kho đa mặt hàng với mặt hàng này */}
                            {canImport && (
                              <button
                                type="button"
                                onClick={() => handleOpenGoodsReceipt(item)}
                                title="Tạo phiếu nhập kho cho vật tư này (có thể thêm các mặt hàng khác)"
                                className="p-1 text-teal-700 bg-teal-50 hover:bg-teal-100 rounded transition cursor-pointer"
                              >
                                <ArrowDownLeft className="w-3.5 h-3.5" />
                              </button>
                            )}

                            {/* Nút Xuất kho */}
                            {canExport && (
                              <button
                                type="button"
                                onClick={() => handleOpenExportStock(item)}
                                title="Xuất kho thiết bị"
                                className="p-1 text-orange-700 bg-orange-50 hover:bg-orange-100 rounded transition cursor-pointer"
                              >
                                <ArrowUpRight className="w-3.5 h-3.5" />
                              </button>
                            )}

                            {/* Nút Xóa vật tư tồn kho */}
                            {canManageItem && (
                              <button
                                type="button"
                                onClick={() => handlePromptDeleteItem(item)}
                                title="Xóa vật tư này khỏi kho (Chỉ được xóa khi chưa từng phát sinh giao dịch và số lượng tồn bằng 0)"
                                className="p-1 text-rose-600 hover:text-rose-800 hover:bg-rose-50 rounded transition cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 2: GOODS RECEIPTS (PHIẾU NHẬP KHO ĐA MẶT HÀNG & IN BIỂU MẪU) */}
      {/* ========================================================================= */}
      {activeTab === 'receipts' && (
        <div className="space-y-3">
          {/* Top toolbar */}
          <div className="bg-white p-3 rounded-xl border border-slate-200 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 flex-1">
              <div className="relative w-full sm:w-80">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  placeholder="Tìm mã phiếu PN, tên nhà cung cấp, vật tư..."
                  value={receiptSearchQuery}
                  onChange={(e) => setReceiptSearchQuery(e.target.value)}
                  className="w-full pl-9 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-emerald-500"
                />
                {receiptSearchQuery && (
                  <button
                    onClick={() => setReceiptSearchQuery('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <select
                value={receiptPaymentFilter}
                onChange={(e) => setReceiptPaymentFilter(e.target.value as 'ALL' | 'UNPAID' | 'PAID')}
                className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg font-semibold text-slate-700 focus:outline-emerald-500"
              >
                <option value="ALL">Tất cả trạng thái ({goodsReceipts.length})</option>
                <option value="UNPAID">Chưa thanh toán ({unpaidReceiptsCount})</option>
                <option value="PAID">Đã thanh toán ({goodsReceipts.length - unpaidReceiptsCount})</option>
              </select>
            </div>

            <div className="flex items-center gap-2.5 self-end lg:self-auto">
              <span className="text-xs text-slate-500 font-semibold hidden md:inline">
                Tổng cộng: <strong className="text-emerald-800">{totalReceiptsAmount.toLocaleString('vi-VN')} VNĐ</strong> ({filteredReceipts.length} phiếu)
                {unpaidReceiptsCount > 0 && (
                  <span className="ml-1.5 text-amber-700 font-bold">
                    &bull; {unpaidReceiptsCount} chưa thanh toán
                  </span>
                )}
              </span>

              {canImport && (
                <button
                  type="button"
                  onClick={() => handleOpenGoodsReceipt()}
                  className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center gap-1.5 shadow-xs transition cursor-pointer active:scale-95"
                >
                  <Plus className="w-4 h-4" />
                  <span>+ Lập Phiếu Nhập Kho Mới</span>
                </button>
              )}
            </div>
          </div>

          {/* Receipts Table: Compact density */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 text-slate-600 border-b border-slate-200 uppercase font-bold text-[9.5px] tracking-wider">
                    <th className="py-2 px-2 w-8 text-center">STT</th>
                    <th className="py-2 px-2 w-24">Mã Phiếu</th>
                    <th className="py-2 px-2 w-24">Ngày Nhập</th>
                    <th className="py-2 px-2 min-w-[150px]">Nhà Cung Cấp</th>
                    <th className="py-2 px-2 min-w-[230px]">Chi Tiết Mặt Hàng Trong Phiếu</th>
                    <th className="py-2 px-2 text-center w-16">Tổng SL</th>
                    <th className="py-2 px-2 text-right w-28">Tổng Tiền Phiếu</th>
                    <th className="py-2 px-2 text-center w-32">Trạng Thái</th>
                    <th className="py-2 px-2 w-24">Người Lập</th>
                    <th className="py-2 px-2 text-center w-52">Thao Tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-700">
                  {filteredReceipts.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="py-12 text-center text-slate-400">
                        <Receipt className="w-9 h-9 mx-auto text-slate-300 mb-2 stroke-1" />
                        <p className="font-semibold text-slate-600 text-xs">
                          {goodsReceipts.length === 0 ? 'Chưa có phiếu nhập kho nào' : 'Không tìm thấy phiếu nhập kho phù hợp'}
                        </p>
                        <p className="text-[11px] text-slate-400 mt-1">
                          {goodsReceipts.length === 0
                            ? 'Bấm "Lập Phiếu Nhập Kho Mới" để tạo phiếu nhập nhiều mặt hàng và in phiếu'
                            : 'Thử thay đổi từ khóa tìm kiếm hoặc bộ lọc trạng thái thanh toán'}
                        </p>
                      </td>
                    </tr>
                  ) : (
                    filteredReceipts.map((rc, idx) => {
                      const paid = isGoodsReceiptPaid(rc);
                      const cancelCheck = paid
                        ? getReceiptCancelBlockReason(rc, inventory, goodsIssues, inventoryTransactions)
                        : { blocked: false };
                      return (
                        <tr key={rc.id} className="hover:bg-slate-50/80 transition border-b border-slate-100">
                          <td className="py-[3px] px-2 text-center text-slate-400 font-medium text-[10px]">
                            {idx + 1}
                          </td>

                          {/* Mã phiếu */}
                          <td className="py-[3px] px-2 whitespace-nowrap">
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleOpenPrintReceipt(rc)}
                                className="font-mono font-bold text-emerald-700 hover:text-emerald-900 hover:underline cursor-pointer flex items-center gap-1"
                                title="Bấm để xem và in phiếu này"
                              >
                                <FileText className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                                <span>{rc.receiptCode}</span>
                              </button>
                              {canViewPdf && rc.pdfDocuments && rc.pdfDocuments.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() => handleOpenReceiptPdfModal(rc)}
                                  className="px-1 py-0.5 rounded bg-indigo-50 text-indigo-700 font-bold text-[8.5px] border border-indigo-200 cursor-pointer hover:bg-indigo-100 transition"
                                  title={`Đã lưu ${rc.pdfDocuments.length} tệp PDF hóa đơn — Bấm để xem/quản lý`}
                                >
                                  {rc.pdfDocuments.length} PDF
                                </button>
                              )}
                              {paid && rc.paymentVoucherCode && (
                                <button
                                  type="button"
                                  onClick={() => handleOpenLinkedCashVoucher(rc)}
                                  className="px-1 py-0.5 rounded bg-rose-50 text-rose-700 font-mono font-bold text-[8.5px] border border-rose-200 cursor-pointer hover:bg-rose-100 transition"
                                  title={`Xem & in Phiếu chi ${rc.paymentVoucherCode} (Mẫu số 02 - TT)`}
                                >
                                  {rc.paymentVoucherCode}
                                </button>
                              )}
                            </div>
                          </td>

                          {/* Ngày nhập */}
                          <td className="py-[3px] px-2 whitespace-nowrap font-medium text-slate-800 text-[10.5px]">
                            {formatDateVN(rc.date)}
                          </td>

                          {/* Nhà cung cấp */}
                          <td className="py-[3px] px-2">
                            <div className="font-bold text-slate-900 leading-tight text-[11px] truncate max-w-[170px]" title={rc.supplierName}>
                              {rc.supplierName}
                            </div>
                          </td>

                          {/* Danh sách mặt hàng */}
                          <td className="py-[3px] px-2">
                            <div className="flex flex-wrap gap-1 leading-tight max-w-md">
                              {rc.items.map((it, itIdx) => (
                                <span 
                                  key={it.itemId || itIdx}
                                  className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded bg-slate-100 text-slate-800 border border-slate-200 text-[9.5px] font-medium"
                                  title={`Đơn giá: ${it.unitPrice.toLocaleString('vi-VN')} đ | Thành tiền: ${it.totalAmount.toLocaleString('vi-VN')} đ`}
                                >
                                  <strong className="font-mono text-emerald-800 font-bold">{it.actualQuantity}x</strong>
                                  <span className="truncate max-w-[140px]">{it.itemName}</span>
                                </span>
                              ))}
                            </div>
                          </td>

                          {/* Tổng SL */}
                          <td className="py-[3px] px-2 text-center whitespace-nowrap">
                            <span
                              className={`font-mono font-black text-[11px] px-1.5 py-0.2 rounded border ${
                                paid
                                  ? 'text-slate-900 bg-slate-50 border-slate-200'
                                  : 'text-amber-800 bg-amber-50 border-amber-200'
                              }`}
                              title={paid ? 'Đã cộng vào tồn kho' : 'Chưa thanh toán nên chưa tính vào tồn kho'}
                            >
                              {rc.totalQuantity}
                            </span>
                          </td>

                          {/* Tổng tiền phiếu */}
                          <td className="py-[3px] px-2 text-right font-mono font-black text-emerald-800 text-[11px] whitespace-nowrap">
                            {rc.totalAmount.toLocaleString('vi-VN')} đ
                          </td>

                          {/* Trạng thái thanh toán */}
                          <td className="py-[3px] px-2 text-center whitespace-nowrap">
                            {paid ? (
                              <span
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 font-bold text-[10px]"
                                title={rc.paidAt ? `Đã thanh toán${rc.paidBy ? ` bởi ${rc.paidBy}` : ''} • Đã cộng tồn kho & khóa sửa` : 'Đã thanh toán • Đã cộng tồn kho & khóa sửa'}
                              >
                                <CheckCircle2 className="w-3 h-3 shrink-0" />
                                <span>Đã thanh toán</span>
                              </span>
                            ) : (
                              <span
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-300 font-bold text-[10px]"
                                title="Chưa thanh toán: số lượng nhập chưa tính vào tồn kho và vẫn cho phép sửa phiếu"
                              >
                                <Clock className="w-3 h-3 shrink-0" />
                                <span>Chưa thanh toán</span>
                              </span>
                            )}
                          </td>

                          {/* Người lập */}
                          <td className="py-[3px] px-2 text-slate-600 text-[10.5px] truncate max-w-[105px]" title={rc.createdBy}>
                            {rc.createdBy}
                          </td>

                          {/* Thao tác: Thanh toán/Hủy TT + Sửa + HĐ PDF + In phiếu + Xóa */}
                          <td className="py-[3px] px-2 text-center whitespace-nowrap">
                            <div className="flex items-center justify-center gap-1">
                              {/* Nút Thanh toán / Hủy thanh toán */}
                              {canImport && (
                                paid ? (
                                  cancelCheck.blocked ? (
                                    <button
                                      type="button"
                                      disabled
                                      className="px-2 py-0.5 rounded bg-slate-100 text-slate-400 border border-slate-200 font-bold text-[10px] flex items-center gap-1 cursor-not-allowed"
                                      title={cancelCheck.reason || 'Không thể hủy thanh toán vì số lượng đã được xuất kho'}
                                    >
                                      <Lock className="w-3 h-3" />
                                      <span>Hủy TT</span>
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => setUnpayingReceipt(rc)}
                                      className="px-2 py-0.5 rounded bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-300 font-bold text-[10px] flex items-center gap-1 transition cursor-pointer shadow-2xs"
                                      title="Hủy thanh toán phiếu này (trừ lại tồn kho, xóa Phiếu chi, cộng lại đúng số tiền vào quỹ tồn thực tế và mở khóa sửa/xóa)"
                                    >
                                      <RotateCcw className="w-3 h-3" />
                                      <span>Hủy TT</span>
                                    </button>
                                  )
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setPayingPaymentMethod(rc.paymentMethod === 'Tiền mặt' ? 'Tiền mặt' : 'Chuyển khoản');
                                      setPayingReceipt(rc);
                                    }}
                                    className="px-2 py-0.5 rounded bg-amber-500 hover:bg-amber-600 text-white font-bold text-[10px] flex items-center gap-1 transition cursor-pointer shadow-2xs"
                                    title="Xác nhận đã thanh toán phiếu này (cộng tồn kho, tự động tạo Phiếu chi, trừ đúng số tiền khỏi quỹ tồn thực tế & khóa sửa/xóa)"
                                  >
                                    <Wallet className="w-3 h-3" />
                                    <span>Thanh toán</span>
                                  </button>
                                )
                              )}

                              {/* Nút Sửa phiếu (khóa khi đã thanh toán) */}
                              {canImport && (
                                paid ? (
                                  <button
                                    type="button"
                                    disabled
                                    className="p-1 rounded text-slate-300 bg-slate-50 border border-slate-200 cursor-not-allowed"
                                    title="Phiếu đã thanh toán nên không thể chỉnh sửa. Hãy hủy thanh toán trước nếu cần sửa."
                                  >
                                    <Lock className="w-3.5 h-3.5" />
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => handleOpenEditReceipt(rc)}
                                    className="p-1 rounded text-blue-600 hover:text-blue-800 hover:bg-blue-50 border border-blue-200 transition cursor-pointer"
                                    title="Sửa phiếu nhập kho này (chỉ sửa được khi chưa thanh toán)"
                                  >
                                    <Pencil className="w-3.5 h-3.5" />
                                  </button>
                                )
                              )}

                              {/* Nút Quản lý / Xem file PDF hóa đơn */}
                              {canViewPdf && (canImport || (rc.pdfDocuments && rc.pdfDocuments.length > 0)) && (
                                <button
                                  type="button"
                                  onClick={() => handleOpenReceiptPdfModal(rc)}
                                  className="px-2 py-0.5 rounded bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 font-bold text-[10px] flex items-center gap-1 transition cursor-pointer shadow-2xs"
                                  title={canImport ? 'Xem, thêm hoặc xóa file PDF hóa đơn của phiếu này' : 'Xem file PDF hóa đơn đính kèm'}
                                >
                                  <FileText className="w-3 h-3" />
                                  <span>HĐ PDF</span>
                                </button>
                              )}

                              {/* Nút In phiếu */}
                              <button
                                type="button"
                                onClick={() => handleOpenPrintReceipt(rc)}
                                className="px-2 py-0.5 rounded bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-300 font-bold text-[10px] flex items-center gap-1 transition cursor-pointer shadow-2xs"
                                title="In phiếu nhập kho theo mẫu chuẩn Bộ Tài chính"
                              >
                                <Printer className="w-3 h-3" />
                                <span>In</span>
                              </button>

                              {/* Nút Xóa phiếu (khóa khi đã thanh toán) */}
                              {canImport && (
                                paid ? (
                                  <button
                                    type="button"
                                    disabled
                                    className="p-1 rounded text-slate-300 bg-slate-50 border border-slate-200 cursor-not-allowed"
                                    title="Phiếu đã thanh toán nên không thể xóa. Hãy hủy thanh toán trước nếu cần xóa."
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => { if (canImport) setDeletingReceipt(rc); }}
                                    className="p-1 rounded text-rose-500 hover:text-rose-700 hover:bg-rose-50 transition cursor-pointer"
                                    title="Xóa phiếu chưa thanh toán này (không ảnh hưởng số lượng tồn kho)"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 3: GOODS ISSUES (PHIẾU XUẤT KHO MẪU SỐ 02 - VT / TT 200/2014/TT-BTC) */}
      {/* ========================================================================= */}
      {activeTab === 'issues' && (
        <div className="space-y-3">
          {/* Top toolbar */}
          <div className="bg-white p-3 rounded-xl border border-slate-200 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 flex-1">
              <div className="relative w-full sm:w-80">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  placeholder="Tìm mã phiếu PX, người nhận, khách hàng, vật tư..."
                  value={issueSearchQuery}
                  onChange={(e) => setIssueSearchQuery(e.target.value)}
                  className="w-full pl-9 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-orange-500"
                />
                {issueSearchQuery && (
                  <button
                    type="button"
                    onClick={() => setIssueSearchQuery('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <select
                value={issueApprovalFilter}
                onChange={(e) => setIssueApprovalFilter(e.target.value as 'ALL' | 'PENDING' | 'APPROVED')}
                className="px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg font-semibold text-slate-700 focus:outline-orange-500"
              >
                <option value="ALL">Tất cả trạng thái ({goodsIssues.length})</option>
                <option value="PENDING">Chờ phê chuẩn ({pendingIssuesCount})</option>
                <option value="APPROVED">Đã phê chuẩn ({goodsIssues.length - pendingIssuesCount})</option>
              </select>
            </div>

            {canExport && (
              <button
                type="button"
                onClick={() => handleOpenExportStock()}
                className="px-3 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-700 text-white font-bold text-xs flex items-center gap-1.5 shadow-xs transition cursor-pointer shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>Lập Phiếu Xuất Kho (PX)</span>
              </button>
            )}
          </div>

          {/* Issues table */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 text-slate-600 border-b border-slate-200 uppercase font-bold text-[9.5px] tracking-wider">
                    <th className="py-2 px-2 w-8 text-center">STT</th>
                    <th className="py-2 px-2">Mã Phiếu (PX)</th>
                    <th className="py-2 px-2">Ngày Xuất</th>
                    <th className="py-2 px-2 min-w-[160px]">Người Nhận / Khách Hàng</th>
                    <th className="py-2 px-2">Kho Xuất</th>
                    <th className="py-2 px-2 min-w-[200px]">Thiết Bị Xuất Kho</th>
                    <th className="py-2 px-2 text-center">Tổng SL</th>
                    <th className="py-2 px-2 text-right">Tổng Tiền</th>
                    <th className="py-2 px-2 text-center">Trạng Thái</th>
                    <th className="py-2 px-2">Người Lập</th>
                    <th className="py-2 px-2 text-center min-w-[165px]">Thao Tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-700">
                  {filteredIssues.length === 0 ? (
                    <tr>
                      <td colSpan={11} className="py-10 text-center text-slate-400">
                        Chưa có phiếu xuất kho nào phù hợp. Nhấn <strong>Xuất Kho (PX)</strong> để lập phiếu theo Mẫu số 02 - VT.
                      </td>
                    </tr>
                  ) : (
                    filteredIssues.map((iss, idx) => {
                      const approved = isGoodsIssueApproved(iss);
                      return (
                        <tr key={iss.id} className="hover:bg-slate-50/70 border-b border-slate-100">
                          <td className="py-[4px] px-2 text-center text-slate-400 font-medium text-[10px]">
                            {idx + 1}
                          </td>
                          <td className="py-[4px] px-2 font-mono font-bold text-orange-700 text-[11px] whitespace-nowrap">
                            {iss.issueCode}
                          </td>
                          <td className="py-[4px] px-2 text-slate-600 font-medium text-[10.5px] whitespace-nowrap">
                            {formatDateVN(iss.date)}
                          </td>
                          <td className="py-[4px] px-2">
                            <div className="font-bold text-slate-900 text-[11px] leading-tight">
                              {iss.receiverName}
                            </div>
                            {iss.customerName && (
                              <div className="text-[10px] text-slate-500 truncate max-w-[190px]">
                                {iss.customerCode ? `[${iss.customerCode}] ` : ''}{iss.customerName}
                              </div>
                            )}
                          </td>
                          <td className="py-[4px] px-2 text-[10.5px] text-slate-600 whitespace-nowrap">
                            {iss.warehouseName || 'Kho chính 3TGE'}
                          </td>
                          <td className="py-[4px] px-2">
                            <div className="flex flex-wrap gap-1">
                              {iss.items.map((it, itIdx) => (
                                <span
                                  key={`${it.itemId || 'row'}_${itIdx}`}
                                  className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded bg-slate-100 text-slate-800 border border-slate-200 text-[9.5px] font-medium"
                                  title={`Đơn giá: ${(Number(it.unitPrice) || 0).toLocaleString('vi-VN')} đ | Thành tiền: ${(Number(it.totalAmount) || 0).toLocaleString('vi-VN')} đ`}
                                >
                                  <strong className="font-mono text-orange-700 font-bold">{it.actualQuantity}x</strong>
                                  <span className="truncate max-w-[140px]">{it.itemName}</span>
                                </span>
                              ))}
                            </div>
                          </td>
                          <td className="py-[4px] px-2 text-center whitespace-nowrap">
                            <span
                              className={`font-mono font-black text-[11px] px-1.5 py-0.2 rounded border ${
                                approved
                                  ? 'text-slate-900 bg-slate-50 border-slate-200'
                                  : 'text-amber-800 bg-amber-50 border-amber-200'
                              }`}
                              title={approved ? 'Đã trừ vào tồn kho thực tế' : 'Chờ phê chuẩn nên chưa trừ tồn kho'}
                            >
                              {iss.totalQuantity}
                            </span>
                          </td>
                          <td className="py-[4px] px-2 text-right font-mono font-black text-orange-700 text-[11px] whitespace-nowrap">
                            {(Number(iss.totalAmount) || 0).toLocaleString('vi-VN')} đ
                          </td>
                          <td className="py-[4px] px-2 text-center whitespace-nowrap">
                            {approved ? (
                              <span
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 font-bold text-[10px]"
                                title={iss.approvedAt ? `Đã phê chuẩn${iss.approvedBy ? ` bởi ${iss.approvedBy}` : ''} • Đã trừ tồn kho & khóa sửa` : 'Đã phê chuẩn • Đã trừ tồn kho & khóa sửa'}
                              >
                                <CheckCircle2 className="w-3 h-3 shrink-0" />
                                <span>Đã phê chuẩn</span>
                              </span>
                            ) : (
                              <span
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-300 font-bold text-[10px]"
                                title="Chờ phê chuẩn: số lượng tồn kho chưa bị trừ và vẫn cho phép sửa/xóa"
                              >
                                <Clock className="w-3 h-3 shrink-0" />
                                <span>Chờ phê chuẩn</span>
                              </span>
                            )}
                          </td>
                          <td className="py-[4px] px-2 text-slate-600 text-[10.5px] truncate max-w-[105px]" title={iss.createdBy}>
                            {iss.createdBy}
                          </td>
                          <td className="py-[4px] px-2 text-center whitespace-nowrap">
                            <div className="flex items-center justify-center gap-1">
                              {/* Phê chuẩn / Hủy phê chuẩn */}
                              {canExport && (
                                approved ? (
                                  <button
                                    type="button"
                                    onClick={() => setUnapprovingIssue(iss)}
                                    className="px-2 py-0.5 rounded bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-300 font-bold text-[10px] flex items-center gap-1 transition cursor-pointer shadow-2xs"
                                    title="Hủy phê chuẩn phiếu này (cộng lại tồn kho và mở khóa để sửa hoặc xóa)"
                                  >
                                    <RotateCcw className="w-3 h-3" />
                                    <span>Hủy PC</span>
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setApprovingIssue(iss)}
                                    className="px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[10px] flex items-center gap-1 transition cursor-pointer shadow-2xs"
                                    title="Phê chuẩn phiếu xuất kho này (kiểm tra tồn kho, trừ đúng số lượng & khóa sửa/xóa)"
                                  >
                                    <CheckCircle2 className="w-3 h-3" />
                                    <span>Phê chuẩn</span>
                                  </button>
                                )
                              )}

                              {/* Sửa phiếu (khóa khi đã phê chuẩn) */}
                              {canExport && (
                                approved ? (
                                  <button
                                    type="button"
                                    disabled
                                    className="p-1 rounded text-slate-300 bg-slate-50 border border-slate-200 cursor-not-allowed"
                                    title="Phiếu đã phê chuẩn nên không thể chỉnh sửa."
                                  >
                                    <Lock className="w-3.5 h-3.5" />
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => handleOpenEditIssue(iss)}
                                    className="p-1 rounded text-amber-700 hover:bg-amber-50 transition cursor-pointer"
                                    title="Sửa phiếu xuất kho chờ phê chuẩn"
                                  >
                                    <Pencil className="w-3.5 h-3.5" />
                                  </button>
                                )
                              )}

                              {/* In phiếu (Mẫu số 02 - VT) */}
                              <button
                                type="button"
                                onClick={() => handleOpenPrintIssue(iss)}
                                className="p-1 rounded text-slate-600 hover:text-orange-700 hover:bg-orange-50 transition cursor-pointer"
                                title="Xem trước & In phiếu xuất kho (Mẫu số 02 - VT)"
                              >
                                <Printer className="w-3.5 h-3.5" />
                              </button>

                              {/* Xóa phiếu (khóa khi đã phê chuẩn) */}
                              {canExport && (
                                approved ? (
                                  <button
                                    type="button"
                                    disabled
                                    className="p-1 rounded text-slate-300 bg-slate-50 border border-slate-200 cursor-not-allowed"
                                    title="Phiếu đã phê chuẩn nên không thể xóa."
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setDeletingIssue(iss)}
                                    className="p-1 rounded text-rose-500 hover:text-rose-700 hover:bg-rose-50 transition cursor-pointer"
                                    title="Xóa phiếu chờ phê chuẩn này (không ảnh hưởng tồn kho)"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 4: TRANSACTIONS HISTORY (LỊCH SỬ GIAO DỊCH CHI TIẾT) */}
      {/* ========================================================================= */}
      {activeTab === 'history' && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 text-slate-600 border-b border-slate-200 uppercase font-bold text-[9.5px] tracking-wider">
                  <th className="py-2 px-2.5 w-8 text-center">STT</th>
                  <th className="py-2 px-2.5">Mã Giao Dịch</th>
                  <th className="py-2 px-2.5">Ngày</th>
                  <th className="py-2 px-2.5">Loại Phiếu</th>
                  <th className="py-2 px-2.5 min-w-[200px]">Vật Tư Thiết Bị</th>
                  <th className="py-2 px-2.5 text-center">Số Lượng</th>
                  <th className="py-2 px-2.5 text-right">Đơn Giá</th>
                  <th className="py-2 px-2.5 text-right">Thành Tiền</th>
                  <th className="py-2 px-2.5">Đối Tác / Khách Hàng</th>
                  <th className="py-2 px-2.5">Người Lập</th>
                  <th className="py-2 px-2.5 text-center w-16">In Phiếu</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {inventoryTransactions.length === 0 ? (
                  <tr>
                    <td colSpan={11} className="py-8 text-center text-slate-400">
                      Chưa có giao dịch xuất nhập nào được ghi nhận.
                    </td>
                  </tr>
                ) : (
                  inventoryTransactions.map((t, idx) => {
                    const matchedReceipt = goodsReceipts.find(
                      r => r.id === t.receiptId || r.receiptCode === t.transactionCode || r.receiptCode === t.receiptCode
                    );

                    return (
                      <tr key={t.id} className="hover:bg-slate-50/70 border-b border-slate-100">
                        <td className="py-[3px] px-2.5 text-center text-slate-400 font-medium text-[10px]">
                          {idx + 1}
                        </td>
                        <td className="py-[3px] px-2.5 font-mono font-bold text-slate-800 text-[10.5px]">
                          {t.transactionCode}
                        </td>
                        <td className="py-[3px] px-2.5 text-slate-600 font-medium text-[10.5px]">
                          {formatDateVN(t.date)}
                        </td>
                        <td className="py-[3px] px-2.5 whitespace-nowrap">
                          {t.type === 'IN' ? (
                            <span className="bg-teal-50 text-teal-800 font-bold px-1.5 py-0.2 rounded text-[9.5px] border border-teal-200">
                              ↓ Nhập kho
                            </span>
                          ) : (
                            <span className="bg-orange-50 text-orange-800 font-bold px-1.5 py-0.2 rounded text-[9.5px] border border-orange-200">
                              ↑ Xuất kho
                            </span>
                          )}
                        </td>
                        <td className="py-[3px] px-2.5 font-medium text-slate-900">
                          <div className="font-bold text-[11px] leading-tight">{t.itemName}</div>
                          <span className="text-[9.5px] text-slate-400 font-mono">[{t.itemCode}]</span>
                        </td>
                        <td className="py-[3px] px-2.5 text-center font-mono font-bold text-slate-800">
                          {t.quantity}
                        </td>
                        <td className="py-[3px] px-2.5 text-right font-mono text-slate-700">
                          {t.unitPrice.toLocaleString('vi-VN')} đ
                        </td>
                        <td className="py-[3px] px-2.5 text-right font-mono font-bold text-emerald-800">
                          {t.totalAmount.toLocaleString('vi-VN')} đ
                        </td>
                        <td className="py-[3px] px-2.5 text-slate-600 truncate max-w-[140px]" title={t.customerRef || t.supplierRef}>
                          {t.customerRef || t.supplierRef || 'Nội bộ'}
                        </td>
                        <td className="py-[3px] px-2.5 text-slate-500 text-[10.5px]">{t.createdBy}</td>
                        <td className="py-[3px] px-2.5 text-center whitespace-nowrap">
                          {t.type === 'IN' ? (
                            <button
                              type="button"
                              onClick={() => {
                                if (matchedReceipt) {
                                  handleOpenPrintReceipt(matchedReceipt);
                                } else {
                                  // Synthetic receipt from single transaction
                                  const synthetic: GoodsReceiptNote = {
                                    id: t.id,
                                    receiptCode: t.transactionCode,
                                    date: t.date,
                                    supplierName: t.supplierRef || 'Nhà Cung Cấp Thiết Bị Solar',
                                    delivererName: t.delivererName || 'Đại diện giao hàng',
                                    warehouseName: t.warehouseName || 'Kho chính 3TGE',
                                    items: [
                                      {
                                        itemId: t.itemId,
                                        itemCode: t.itemCode,
                                        itemName: t.itemName,
                                        unit: 'Bộ',
                                        docQuantity: t.quantity,
                                        actualQuantity: t.quantity,
                                        unitPrice: t.unitPrice,
                                        totalAmount: t.totalAmount,
                                        notes: t.notes
                                      }
                                    ],
                                    totalQuantity: t.quantity,
                                    totalAmount: t.totalAmount,
                                    notes: t.notes,
                                    createdBy: t.createdBy,
                                    createdAt: new Date().toISOString()
                                  };
                                  handleOpenPrintReceipt(synthetic);
                                }
                              }}
                              className="p-1 rounded text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 transition cursor-pointer"
                              title="In phiếu nhập kho này"
                            >
                              <Printer className="w-3.5 h-3.5" />
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                const matchedIssue = goodsIssues.find(
                                  iss =>
                                    iss.id === t.issueId ||
                                    iss.issueCode === t.transactionCode ||
                                    iss.issueCode === t.issueCode
                                );
                                if (matchedIssue) {
                                  handleOpenPrintIssue(matchedIssue);
                                } else {
                                  const inv = inventory.find(i => i.id === t.itemId);
                                  const syntheticIssue: GoodsIssueNote = {
                                    id: t.id,
                                    issueCode: t.transactionCode,
                                    date: t.date,
                                    receiverName: t.delivererName || t.customerRef || 'Người nhận hàng',
                                    customerName: t.customerRef,
                                    warehouseName: t.warehouseName || 'Kho chính 3TGE',
                                    items: [
                                      {
                                        itemId: t.itemId,
                                        itemCode: t.itemCode,
                                        itemName: t.itemName,
                                        unit: inv?.unit || 'Bộ',
                                        reqQuantity: t.quantity,
                                        actualQuantity: t.quantity,
                                        unitPrice: t.unitPrice,
                                        totalAmount: t.totalAmount,
                                        notes: t.notes
                                      }
                                    ],
                                    totalQuantity: t.quantity,
                                    totalAmount: t.totalAmount,
                                    notes: t.notes,
                                    isApproved: true,
                                    stockDeducted: true,
                                    createdBy: t.createdBy,
                                    createdAt: new Date().toISOString()
                                  };
                                  handleOpenPrintIssue(syntheticIssue);
                                }
                              }}
                              className="p-1 rounded text-slate-500 hover:text-orange-700 hover:bg-orange-50 transition cursor-pointer"
                              title="In phiếu xuất kho này (Mẫu số 02 - VT)"
                            >
                              <Printer className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 1: LẬP PHIẾU NHẬP KHO ĐA MẶT HÀNG (MULTI-ITEM GOODS RECEIPT) */}
      {/* ========================================================================= */}
      <GoodsReceiptModal
        isOpen={isGoodsReceiptModalOpen && canImport}
        onClose={() => {
          setIsGoodsReceiptModalOpen(false);
          setEditingReceipt(null);
        }}
        onSaved={handleReceiptSaved}
        onSavedAndPrint={handleReceiptSavedAndPrint}
        preselectedItem={preselectedItemForReceipt}
        editingReceipt={editingReceipt}
      />

      {/* ========================================================================= */}
      {/* MODAL 2: IN PHIẾU NHẬP KHO (PRINT PREVIEW VOUCHER MODAL) */}
      {/* ========================================================================= */}
      <GoodsReceiptPrintModal
        isOpen={isPrintModalOpen}
        onClose={() => setIsPrintModalOpen(false)}
        receipt={selectedReceiptForPrint}
      />

      <CashVoucherPrintModal
        isOpen={Boolean(printingCashVoucher)}
        onClose={() => setPrintingCashVoucher(null)}
        transaction={printingCashVoucher}
      />

      {/* ========================================================================= */}
      {/* MODAL 2B: QUẢN LÝ FILE PDF HÓA ĐƠN CỦA PHIẾU NHẬP KHO                     */}
      {/* ========================================================================= */}
      {managingPdfReceipt && canViewPdf && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-slate-900/65 backdrop-blur-xs"
          onClick={() => { if (!isSavingReceiptPdfs) setManagingPdfReceiptId(null); }}
        >
          <div
            className="bg-white rounded-2xl w-full max-w-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[90vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-indigo-700 text-white px-4 py-3 flex items-center justify-between shrink-0">
              <div className="min-w-0">
                <h3 className="text-sm font-extrabold flex items-center gap-2 truncate">
                  <FileText className="w-4 h-4 text-indigo-200 shrink-0" />
                  <span>Hóa Đơn PDF — Phiếu {managingPdfReceipt.receiptCode}</span>
                </h3>
                <p className="text-[11px] text-indigo-100 truncate mt-0.5">
                  NCC: {managingPdfReceipt.supplierName} &bull; Ngày nhập: {formatDateVN(managingPdfReceipt.date)}
                </p>
              </div>
              <button
                type="button"
                disabled={isSavingReceiptPdfs}
                onClick={() => setManagingPdfReceiptId(null)}
                className="p-1.5 rounded-lg text-white/80 hover:text-white hover:bg-white/10 transition"
                title="Đóng"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto space-y-3 text-xs">
              {receiptPdfError && (
                <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 flex items-center gap-2 font-medium">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{receiptPdfError}</span>
                </div>
              )}

              <InvoicePdfManager
                ownerId={managingPdfReceipt.id}
                documents={draftReceiptPdfs}
                onChange={setDraftReceiptPdfs}
                readOnly={!canImport}
                disabled={isSavingReceiptPdfs}
                onError={setReceiptPdfError}
                onUploadingChange={setReceiptPdfUploading}
              />
            </div>

            <div className="bg-slate-50 px-4 py-2.5 border-t border-slate-200 flex items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                disabled={isSavingReceiptPdfs}
                onClick={() => setManagingPdfReceiptId(null)}
                className="px-3.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 font-semibold text-xs transition cursor-pointer"
              >
                {canImport ? 'Hủy Bỏ' : 'Đóng'}
              </button>
              {canImport && (
                <button
                  type="button"
                  disabled={isSavingReceiptPdfs || receiptPdfUploading}
                  onClick={handleSaveReceiptPdfs}
                  className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center gap-1.5 shadow-2xs transition cursor-pointer disabled:opacity-50"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>{isSavingReceiptPdfs ? 'Đang lưu...' : 'Lưu Thay Đổi'}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 2C: XÁC NHẬN ĐÃ THANH TOÁN PHIẾU NHẬP KHO */}
      {/* ========================================================================= */}
      {payingReceipt && canImport && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-slate-900/60 backdrop-blur-xs"
          onClick={() => { if (!isPayingReceipt) setPayingReceipt(null); }}
        >
          <div
            className="bg-white rounded-2xl w-full max-w-md shadow-2xl p-5 space-y-4 text-xs"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                <Wallet className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">Xác Nhận Đã Thanh Toán</h3>
                <p className="text-slate-500 mt-0.5">
                  Phiếu sẽ được cộng vào tồn kho ngay và <strong>khóa sửa/xóa</strong> sau khi xác nhận.
                </p>
              </div>
            </div>

            <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-1.5">
              <div className="flex justify-between">
                <span className="text-slate-500">Mã phiếu:</span>
                <span className="font-mono font-bold text-emerald-700">{payingReceipt.receiptCode}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Nhà cung cấp:</span>
                <span className="font-semibold text-slate-800">{payingReceipt.supplierName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Tổng số lượng cộng kho:</span>
                <span className="font-bold text-slate-900">{payingReceipt.items.length} mặt hàng ({payingReceipt.totalQuantity} sp)</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Tổng tiền phiếu:</span>
                <span className="font-mono font-bold text-emerald-800">{payingReceipt.totalAmount.toLocaleString('vi-VN')} đ</span>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block font-bold text-slate-700 text-[11px]">
                Hình thức thanh toán (Tự động tạo Phiếu chi Mẫu số 02 - TT):
              </label>
              <select
                value={payingPaymentMethod}
                disabled={isPayingReceipt}
                onChange={(e) => setPayingPaymentMethod(e.target.value as 'Tiền mặt' | 'Chuyển khoản')}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white font-semibold text-slate-900 text-xs disabled:opacity-50"
              >
                <option value="Chuyển khoản">Chuyển khoản (Nợ 331 / Có 112)</option>
                <option value="Tiền mặt">Tiền mặt (Nợ 331 / Có 111)</option>
              </select>
            </div>

            <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-[11px] flex items-start gap-2">
              <Lock className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
              <span>
                Lưu ý: Khi xác nhận <strong>Đã thanh toán</strong>, hệ thống sẽ tự động tạo <strong>01 Phiếu chi (Mẫu số 02 - TT)</strong> làm giảm quỹ tiền <strong>{payingReceipt.totalAmount.toLocaleString('vi-VN')} đ</strong> và khóa sửa/xóa phiếu nhập. Nếu cần thay đổi, bạn có thể bấm <strong>Hủy TT</strong>.
              </span>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={isPayingReceipt}
                onClick={() => setPayingReceipt(null)}
                className="px-4 py-2 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 font-semibold cursor-pointer disabled:opacity-50"
              >
                Hủy bỏ
              </button>
              <button
                type="button"
                disabled={isPayingReceipt}
                onClick={handleConfirmPayReceipt}
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>{isPayingReceipt ? 'Đang xử lý...' : 'Xác Nhận Đã Thanh Toán'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 2D: XÁC NHẬN HỦY THANH TOÁN PHIẾU NHẬP KHO */}
      {/* ========================================================================= */}
      {unpayingReceipt && canImport && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-slate-900/60 backdrop-blur-xs"
          onClick={() => { if (!isUnpayingReceipt) setUnpayingReceipt(null); }}
        >
          <div
            className="bg-white rounded-2xl w-full max-w-md shadow-2xl p-5 space-y-4 text-xs"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
                <RotateCcw className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">Xác Nhận Hủy Thanh Toán</h3>
                <p className="text-slate-500 mt-0.5">
                  Phiếu sẽ quay về <strong>Chưa thanh toán</strong> và trừ lại số lượng tồn kho đã cộng.
                </p>
              </div>
            </div>

            <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-1.5">
              <div className="flex justify-between">
                <span className="text-slate-500">Mã phiếu:</span>
                <span className="font-mono font-bold text-rose-700">{unpayingReceipt.receiptCode}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Nhà cung cấp:</span>
                <span className="font-semibold text-slate-800">{unpayingReceipt.supplierName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Tổng số lượng trừ kho:</span>
                <span className="font-bold text-slate-900">{unpayingReceipt.items.length} mặt hàng ({unpayingReceipt.totalQuantity} sp)</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Tổng tiền phiếu:</span>
                <span className="font-mono font-bold text-emerald-800">{unpayingReceipt.totalAmount.toLocaleString('vi-VN')} đ</span>
              </div>
            </div>

            <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-[11px] flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
              <span>
                Sau khi hủy thanh toán, lịch sử nhập kho tương ứng sẽ được gỡ bỏ
                {unpayingReceipt.paymentVoucherCode ? (
                  <>
                    , phiếu chi <strong className="font-mono">{unpayingReceipt.paymentVoucherCode}</strong> sẽ bị xóa và quỹ tiền sẽ được hoàn lại <strong>{unpayingReceipt.totalAmount.toLocaleString('vi-VN')} đ</strong>
                  </>
                ) : null}
                , và phiếu sẽ <strong>cho phép sửa hoặc xóa</strong>. Nếu hàng trong kho đã xuất bớt không đủ số lượng để hoàn lại, hệ thống sẽ từ chối hủy thanh toán.
              </span>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={isUnpayingReceipt}
                onClick={() => setUnpayingReceipt(null)}
                className="px-4 py-2 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 font-semibold cursor-pointer disabled:opacity-50"
              >
                Đóng
              </button>
              <button
                type="button"
                disabled={isUnpayingReceipt}
                onClick={handleConfirmUnpayReceipt}
                className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <RotateCcw className="w-4 h-4" />
                <span>{isUnpayingReceipt ? 'Đang xử lý...' : 'Xác Nhận Hủy Thanh Toán'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 3: XÁC NHẬN XÓA PHIẾU NHẬP KHO */}
      {/* ========================================================================= */}
      {deletingReceipt && canImport && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl p-5 space-y-4 text-xs">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">Xác Nhận Xóa Phiếu Nhập Kho</h3>
                <p className="text-slate-500 mt-0.5">
                  Phiếu này chưa thanh toán (chưa cộng tồn kho) nên xóa sẽ không ảnh hưởng đến số lượng tồn kho.
                </p>
              </div>
            </div>

            <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-1.5">
              <div className="flex justify-between">
                <span className="text-slate-500">Mã phiếu:</span>
                <span className="font-mono font-bold text-rose-700">{deletingReceipt.receiptCode}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Trạng thái:</span>
                <span className={`font-bold ${isGoodsReceiptPaid(deletingReceipt) ? 'text-emerald-700' : 'text-amber-700'}`}>
                  {isGoodsReceiptPaid(deletingReceipt) ? 'Đã thanh toán' : 'Chưa thanh toán'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Nhà cung cấp:</span>
                <span className="font-semibold text-slate-800">{deletingReceipt.supplierName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Số lượng mặt hàng:</span>
                <span className="font-bold text-slate-900">{deletingReceipt.items.length} mặt hàng ({deletingReceipt.totalQuantity} sp)</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Tổng tiền phiếu:</span>
                <span className="font-mono font-bold text-emerald-800">{deletingReceipt.totalAmount.toLocaleString('vi-VN')} đ</span>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeletingReceipt(null)}
                className="px-4 py-2 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 font-semibold"
              >
                Hủy bỏ
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteReceipt}
                className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold"
              >
                Xác Nhận Xóa
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 3B: XÁC NHẬN / RÀNG BUỘC KHI XÓA VẬT TƯ TỒN KHO */}
      {/* ========================================================================= */}
      {deletingItemTarget && canManageItem && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-lg overflow-hidden my-6">
            {deletingItemTarget.usage.isUsed ? (
              // CASE A: VẬT TƯ ĐANG CÓ TỒN HOẶC ĐÃ PHÁT SINH GIAO DỊCH => CHẶN XÓA
              <div className="p-6">
                <div className="w-14 h-14 rounded-2xl bg-rose-100 text-rose-600 flex items-center justify-center mx-auto mb-4 border border-rose-200 shadow-xs">
                  <ShieldAlert className="w-8 h-8" />
                </div>

                <div className="text-center mb-5">
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-rose-100 text-rose-800 border border-rose-300">
                    Ràng buộc toàn vẹn tồn kho
                  </span>
                  <h3 className="text-base sm:text-lg font-black text-slate-900 mt-2">
                    Không Thể Xóa Vật Tư Này
                  </h3>
                  <p className="text-xs text-slate-500 mt-1">
                    Vật tư <strong className="text-slate-800 font-mono font-bold">[{deletingItemTarget.item.code}] {deletingItemTarget.item.name}</strong> đã phát sinh tác vụ nghiệp vụ hoặc đang còn số lượng tồn và <strong className="text-rose-600">không thể xóa</strong> để bảo đảm số liệu kế toán kho.
                  </p>
                </div>

                <div className="bg-rose-50/70 border border-rose-200 rounded-xl p-3.5 space-y-2.5 mb-5 text-xs text-rose-900">
                  <div className="font-bold flex items-center gap-1.5 text-rose-800">
                    <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                    <span>Lý do không thể xóa:</span>
                  </div>
                  <ul className="list-disc pl-5 space-y-1.5 text-[11px] text-rose-800 font-medium">
                    {deletingItemTarget.usage.reasons.map((reason, idx) => (
                      <li key={idx} className="font-semibold">{reason}</li>
                    ))}
                  </ul>

                  {deletingItemTarget.usage.details.length > 0 && (
                    <div className="pt-2 border-t border-rose-200/60 text-[10px] text-rose-700/90 font-mono space-y-1">
                      {deletingItemTarget.usage.details.map((detail, idx) => (
                        <div key={idx} className="truncate">&bull; {detail}</div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-[11px] text-slate-600 mb-5 flex items-start gap-2">
                  <HelpCircle className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                  <p>
                    <strong>Gợi ý:</strong> Nếu muốn xuất hết hàng tồn, vui lòng bấm nút <strong>Xuất kho (PX)</strong>. Danh mục chỉ cho phép xóa những mã vật tư mới tạo nhầm chưa từng phát sinh bất kỳ giao dịch nào và có số lượng tồn bằng 0.
                  </p>
                </div>

                <div className="flex items-center justify-end gap-2.5">
                  <button
                    type="button"
                    onClick={() => setDeletingItemTarget(null)}
                    className="px-4 py-2 border border-slate-300 rounded-lg text-xs font-bold text-slate-700 hover:bg-slate-50 transition cursor-pointer"
                  >
                    Đóng
                  </button>
                  <button
                    type="button"
                    onClick={handleForceDeleteItem}
                    className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-bold shadow-xs transition cursor-pointer"
                  >
                    Vẫn Xóa Vật Tư Này
                  </button>
                </div>
              </div>
            ) : (
              // CASE B: CHƯA PHÁT SINH TÁC VỤ & TỒN BẰNG 0 => CHO PHÉP XÓA
              <div className="p-6">
                <div className="w-14 h-14 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto mb-4 border border-emerald-200 shadow-xs">
                  <CheckCircle className="w-8 h-8" />
                </div>

                <div className="text-center mb-5">
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-emerald-100 text-emerald-800 border border-emerald-300">
                    Đủ điều kiện xóa an toàn
                  </span>
                  <h3 className="text-base sm:text-lg font-black text-slate-900 mt-2">
                    Xác Nhận Xóa Vật Tư Khỏi Kho
                  </h3>
                  <p className="text-xs text-slate-500 mt-1">
                    Vật tư này hoàn toàn chưa phát sinh bất kỳ giao dịch nhập/xuất kho nào và số lượng tồn hiện tại là 0.
                  </p>
                </div>

                <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl mb-5 space-y-2 text-xs">
                  <div className="flex justify-between">
                    <span className="text-slate-500">Mã vật tư:</span>
                    <span className="font-mono font-bold text-slate-800">{deletingItemTarget.item.code}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Tên vật tư:</span>
                    <span className="font-bold text-slate-900">{deletingItemTarget.item.name}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Danh mục:</span>
                    <span className="font-semibold text-slate-700">{deletingItemTarget.item.category} ({deletingItemTarget.item.brand})</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Số lượng tồn:</span>
                    <span className="font-mono font-bold text-slate-800">0 {deletingItemTarget.item.unit}</span>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2.5">
                  <button
                    type="button"
                    onClick={() => setDeletingItemTarget(null)}
                    className="px-4 py-2 border border-slate-300 rounded-lg text-xs font-bold text-slate-700 hover:bg-slate-50 transition cursor-pointer"
                  >
                    Hủy Bỏ
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmDeleteItem}
                    className="px-5 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-bold shadow-xs transition cursor-pointer"
                  >
                    Xác Nhận Xóa Vĩnh Viễn
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 4: LẬP / SỬA PHIẾU XUẤT KHO (MẪU SỐ 02 - VT / TT 200/2014/TT-BTC)    */}
      {/* ========================================================================= */}
      <GoodsIssueModal
        isOpen={isGoodsIssueModalOpen && canExport}
        onClose={() => {
          setIsGoodsIssueModalOpen(false);
          setEditingIssue(null);
        }}
        onSaved={handleIssueSaved}
        onSavedAndPrint={handleIssueSavedAndPrint}
        preselectedItem={preselectedItemForIssue}
        editingIssue={editingIssue}
      />

      <GoodsIssuePrintModal
        isOpen={isIssuePrintModalOpen}
        onClose={() => setIsIssuePrintModalOpen(false)}
        issue={selectedIssueForPrint}
      />

      {/* MODAL 4B: XÁC NHẬN PHÊ CHUẨN PHIẾU XUẤT KHO */}
      {approvingIssue && canExport && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-slate-900/60 backdrop-blur-xs"
          onClick={() => { if (!isApprovingIssue) setApprovingIssue(null); }}
        >
          <div
            className="bg-white rounded-2xl w-full max-w-md shadow-2xl p-5 space-y-4 text-xs"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">Xác Nhận Phê Chuẩn Phiếu Xuất Kho</h3>
                <p className="text-slate-500 mt-0.5">
                  Hệ thống sẽ kiểm tra tồn kho thực tế và trừ đúng số lượng trong phiếu sau khi phê chuẩn.
                </p>
              </div>
            </div>

            <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-1.5">
              <div className="flex justify-between">
                <span className="text-slate-500">Mã phiếu:</span>
                <span className="font-mono font-bold text-orange-700">{approvingIssue.issueCode}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Người nhận hàng:</span>
                <span className="font-semibold text-slate-800">{approvingIssue.receiverName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Tổng số lượng xuất:</span>
                <span className="font-bold text-slate-900">{approvingIssue.items.length} mặt hàng ({approvingIssue.totalQuantity} sp)</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Tổng giá trị phiếu:</span>
                <span className="font-mono font-bold text-orange-700">{(Number(approvingIssue.totalAmount) || 0).toLocaleString('vi-VN')} đ</span>
              </div>
            </div>

            <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-[11px] flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
              <span>
                Sau khi phê chuẩn, phiếu sẽ được <strong>khóa sửa/xóa</strong> và số lượng thiết bị trong kho sẽ bị trừ ngay. Nếu bất kỳ mặt hàng nào vượt quá tồn kho hiện tại, hệ thống sẽ từ chối phê chuẩn.
              </span>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={isApprovingIssue}
                onClick={() => setApprovingIssue(null)}
                className="px-4 py-2 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 font-semibold cursor-pointer disabled:opacity-50"
              >
                Đóng
              </button>
              <button
                type="button"
                disabled={isApprovingIssue}
                onClick={handleConfirmApproveIssue}
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>{isApprovingIssue ? 'Đang phê chuẩn...' : 'Phê Chuẩn & Trừ Tồn Kho'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 4C: XÁC NHẬN HỦY PHÊ CHUẨN PHIẾU XUẤT KHO */}
      {unapprovingIssue && canExport && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-slate-900/60 backdrop-blur-xs"
          onClick={() => { if (!isUnapprovingIssue) setUnapprovingIssue(null); }}
        >
          <div
            className="bg-white rounded-2xl w-full max-w-md shadow-2xl p-5 space-y-4 text-xs"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
                <RotateCcw className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">Xác Nhận Hủy Phê Chuẩn</h3>
                <p className="text-slate-500 mt-0.5">
                  Phiếu sẽ quay về <strong>Chờ phê chuẩn</strong> và cộng lại đúng số lượng đã trừ vào tồn kho.
                </p>
              </div>
            </div>

            <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-1.5">
              <div className="flex justify-between">
                <span className="text-slate-500">Mã phiếu:</span>
                <span className="font-mono font-bold text-rose-700">{unapprovingIssue.issueCode}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Người nhận:</span>
                <span className="font-semibold text-slate-800">{unapprovingIssue.receiverName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Số lượng cộng lại kho:</span>
                <span className="font-bold text-slate-900">{unapprovingIssue.items.length} mặt hàng ({unapprovingIssue.totalQuantity} sp)</span>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={isUnapprovingIssue}
                onClick={() => setUnapprovingIssue(null)}
                className="px-4 py-2 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 font-semibold cursor-pointer disabled:opacity-50"
              >
                Đóng
              </button>
              <button
                type="button"
                disabled={isUnapprovingIssue}
                onClick={handleConfirmUnapproveIssue}
                className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <RotateCcw className="w-4 h-4" />
                <span>{isUnapprovingIssue ? 'Đang xử lý...' : 'Xác Nhận Hủy Phê Chuẩn'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 4D: XÁC NHẬN XÓA PHIẾU XUẤT KHO CHỜ PHÊ CHUẨN */}
      {deletingIssue && canExport && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-slate-900/60 backdrop-blur-xs"
          onClick={() => setDeletingIssue(null)}
        >
          <div
            className="bg-white rounded-2xl w-full max-w-md shadow-2xl p-5 space-y-4 text-xs"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">Xác Nhận Xóa Phiếu Xuất Kho</h3>
                <p className="text-slate-500 mt-0.5">
                  Phiếu chờ phê chuẩn (chưa trừ tồn kho) nên xóa sẽ không ảnh hưởng đến tồn kho thực tế.
                </p>
              </div>
            </div>

            <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-1.5">
              <div className="flex justify-between">
                <span className="text-slate-500">Mã phiếu:</span>
                <span className="font-mono font-bold text-rose-700">{deletingIssue.issueCode}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Người nhận:</span>
                <span className="font-semibold text-slate-800">{deletingIssue.receiverName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Tổng số lượng:</span>
                <span className="font-bold text-slate-900">{deletingIssue.items.length} mặt hàng ({deletingIssue.totalQuantity} sp)</span>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeletingIssue(null)}
                className="px-4 py-2 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 font-semibold cursor-pointer"
              >
                Hủy bỏ
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteIssue}
                className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold cursor-pointer"
              >
                Xác Nhận Xóa
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
