import React from 'react';
import { Printer, X, FileText, ArrowUpRight, ArrowDownLeft } from 'lucide-react';
import { CashTransaction } from '../types';
import { COMPANY_INFO } from '../constants/companyInfo';
import { numberToWordsVN } from '../utils/numberToWordsVN';
import { roundVoucherTotal } from '../utils/currencyUtils';

interface CashVoucherPrintModalProps {
  transaction: CashTransaction | null;
  isOpen: boolean;
  onClose: () => void;
}

export const CashVoucherPrintModal: React.FC<CashVoucherPrintModalProps> = ({
  transaction,
  isOpen,
  onClose,
}) => {
  if (!isOpen || !transaction) return null;

  const isChi = transaction.type === 'CHI';
  const formNumber = isChi ? 'Mẫu số 02 - TT' : 'Mẫu số 01 - TT';
  const voucherTitle = isChi ? 'PHIẾU CHI' : 'PHIẾU THU';
  const personLabel = isChi ? 'Họ và tên người nhận tiền' : 'Họ và tên người nộp tiền';
  const reasonLabel = isChi ? 'Lý do chi' : 'Lý do nộp';
  const partySignTitle = isChi ? 'Người nhận tiền' : 'Người nộp tiền';

  const dateParts = (transaction.date || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  const fallbackDate = new Date();
  const day = dateParts ? dateParts[3] : String(fallbackDate.getDate()).padStart(2, '0');
  const month = dateParts ? dateParts[2] : String(fallbackDate.getMonth() + 1).padStart(2, '0');
  const year = dateParts ? dateParts[1] : String(fallbackDate.getFullYear());

  const roundedAmount = roundVoucherTotal(Number(transaction.amount) || 0);
  const amountInWords = numberToWordsVN(roundedAmount);

  const defaultDebit = isChi
    ? transaction.linkedReceiptCode
      ? '331'
      : '642'
    : transaction.paymentMethod === 'Tiền mặt'
      ? '111'
      : '112';
  const defaultCredit = isChi
    ? transaction.paymentMethod === 'Tiền mặt'
      ? '111'
      : '112'
    : '131';

  const debitAccount = transaction.debitAccount || defaultDebit;
  const creditAccount = transaction.creditAccount || defaultCredit;
  const bookNumber = transaction.bookNumber || '01';
  const reasonText =
    transaction.reason ||
    transaction.notes ||
    (isChi
      ? transaction.linkedReceiptCode
        ? `Thanh toán tiền nhập kho theo phiếu ${transaction.linkedReceiptCode}`
        : transaction.category
      : transaction.category);
  const attachedDocsText =
    transaction.attachedDocs ||
    (transaction.linkedReceiptCode
      ? `01 Phiếu nhập kho số ${transaction.linkedReceiptCode}`
      : '.........................................................');

  const handlePrint = () => {
    window.print();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-900/75 backdrop-blur-xs overflow-y-auto print:p-0 print:bg-white print:static print:inset-auto"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl shadow-2xl border border-slate-300 w-full max-w-4xl my-auto overflow-hidden flex flex-col max-h-[95vh] print:max-h-none print:border-none print:shadow-none print:rounded-none"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Control Bar (hidden on print) */}
        <div className="bg-slate-800 text-white px-5 py-3.5 flex items-center justify-between shrink-0 print:hidden">
          <div className="flex items-center gap-2.5">
            <div
              className={`w-8 h-8 rounded-lg flex items-center justify-center ${
                isChi ? 'bg-rose-500/20 text-rose-300' : 'bg-emerald-500/20 text-emerald-300'
              }`}
            >
              {isChi ? <ArrowUpRight className="w-4 h-4" /> : <ArrowDownLeft className="w-4 h-4" />}
            </div>
            <div>
              <h3 className="font-bold text-sm text-white">
                Xem Trước & In {isChi ? 'Phiếu Chi' : 'Phiếu Thu'} ({formNumber})
              </h3>
              <p className="text-[11px] text-slate-400">
                Mã phiếu:{' '}
                <span className={`font-mono font-bold ${isChi ? 'text-rose-300' : 'text-emerald-300'}`}>
                  {transaction.code}
                </span>
                {transaction.linkedReceiptCode && (
                  <>
                    {' '}
                    &bull; Liên kết phiếu nhập:{' '}
                    <span className="font-mono font-bold text-amber-300">
                      {transaction.linkedReceiptCode}
                    </span>
                  </>
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handlePrint}
              type="button"
              className={`px-4 py-2 rounded-lg text-white font-bold text-xs flex items-center gap-2 shadow-md transition cursor-pointer active:scale-95 ${
                isChi ? 'bg-rose-600 hover:bg-rose-500' : 'bg-emerald-600 hover:bg-emerald-500'
              }`}
            >
              <Printer className="w-4 h-4" />
              <span>{isChi ? 'In Phiếu Chi' : 'In Phiếu Thu'}</span>
            </button>
            <button
              onClick={onClose}
              type="button"
              className="p-2 text-slate-400 hover:text-white rounded-lg hover:bg-slate-700 transition cursor-pointer"
              title="Đóng cửa sổ"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Printable A4 Paper Area */}
        <div className="p-6 sm:p-10 overflow-y-auto bg-slate-100 flex-1 print:p-0 print:bg-white print:overflow-visible">
          <div
            id="printable-cash-voucher"
            style={{ fontFamily: 'Tahoma, "DejaVu Sans", Geneva, Verdana, sans-serif' }}
            className="bg-white mx-auto p-8 sm:p-12 max-w-[210mm] min-h-[148mm] shadow-lg border border-slate-200 text-slate-900 text-[12.5px] leading-relaxed print:shadow-none print:border-none print:p-10 print:max-w-none print:text-black"
          >
            {/* Header: Company Info + Ministry of Finance Form Standard */}
            <div className="flex justify-between items-start gap-4">
              <div className="space-y-0.5 text-[11.5px] max-w-[60%]">
                <div className="font-bold uppercase text-[13px] tracking-wide text-slate-900">
                  {COMPANY_INFO.name}
                </div>
                <div className="text-slate-700">
                  <strong>Địa chỉ:</strong> {COMPANY_INFO.address}
                </div>
                <div className="text-slate-700">
                  <strong>Điện thoại:</strong> {COMPANY_INFO.phone} &bull; <strong>MST:</strong>{' '}
                  {COMPANY_INFO.taxCode}
                </div>
              </div>

              <div className="text-center text-[11px] space-y-0.5 min-w-[205px]">
                <div className="font-bold text-[12px] text-slate-900">{formNumber}</div>
                <div className="text-[10.5px] text-slate-700 italic leading-snug">
                  (Ban hành theo Thông tư số 200/2014/TT-BTC
                  <br />
                  ngày 22/12/2014 của Bộ Tài chính)
                </div>
              </div>
            </div>

            {/* Title + Accounting Numbers Box */}
            <div className="relative mt-6 mb-5 flex items-start justify-between">
              <div className="hidden sm:block w-[160px]" />

              <div className="flex-1 text-center">
                <h1 className="text-[22px] font-bold uppercase tracking-wider text-slate-900 leading-tight">
                  {voucherTitle}
                </h1>
                <div className="text-[12px] italic text-slate-800 mt-1">
                  Ngày {day} tháng {month} năm {year}
                </div>
                {transaction.linkedReceiptCode && (
                  <div className="text-[10.5px] text-slate-600 mt-0.5 print:text-black">
                    (Tự động lập từ Phiếu nhập kho: <strong>{transaction.linkedReceiptCode}</strong>)
                  </div>
                )}
              </div>

              <div className="text-[11.5px] space-y-1 min-w-[165px] border border-slate-300 rounded px-2.5 py-1.5 bg-slate-50/50 print:bg-white print:border-slate-500">
                <div className="flex justify-between gap-2">
                  <span className="text-slate-700">Quyển số:</span>
                  <strong className="font-bold text-slate-900">{bookNumber}</strong>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-700">Số:</span>
                  <strong className="font-bold text-slate-900">{transaction.code}</strong>
                </div>
                <div className="flex justify-between gap-2 border-t border-slate-200 pt-1">
                  <span className="text-slate-700">Nợ:</span>
                  <strong className="font-bold text-slate-900">{debitAccount}</strong>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-700">Có:</span>
                  <strong className="font-bold text-slate-900">{creditAccount}</strong>
                </div>
              </div>
            </div>

            {/* Body Fields (Circular 200/2014/TT-BTC standard) */}
            <div className="space-y-2.5 text-[12.5px] text-slate-900 mt-4">
              <div className="flex items-baseline gap-2 border-b border-dotted border-slate-400 pb-0.5">
                <span className="whitespace-nowrap">{personLabel}:</span>
                <strong className="font-bold flex-1">{transaction.payerReceiver || '—'}</strong>
              </div>

              <div className="flex items-baseline gap-2 border-b border-dotted border-slate-400 pb-0.5">
                <span className="whitespace-nowrap">Địa chỉ:</span>
                <span className="flex-1">
                  {transaction.receiverAddress || '...................................................................................................'}
                </span>
              </div>

              <div className="flex items-baseline gap-2 border-b border-dotted border-slate-400 pb-0.5">
                <span className="whitespace-nowrap">{reasonLabel}:</span>
                <span className="flex-1 font-medium">{reasonText}</span>
              </div>

              <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 border-b border-dotted border-slate-400 pb-0.5">
                <div className="flex items-baseline gap-2">
                  <span className="whitespace-nowrap">Số tiền:</span>
                  <strong className="font-bold text-[13.5px] text-slate-900">
                    {roundedAmount.toLocaleString('vi-VN')} đồng
                  </strong>
                </div>
                <div className="text-[11.5px] text-slate-700 print:text-black">
                  Hình thức: <strong>{transaction.paymentMethod}</strong>
                </div>
              </div>

              <div className="flex items-baseline gap-2 border-b border-dotted border-slate-400 pb-0.5">
                <span className="whitespace-nowrap italic">(Viết bằng chữ):</span>
                <strong className="font-bold italic flex-1">{amountInWords}</strong>
              </div>

              <div className="flex flex-wrap items-baseline justify-between gap-2 pt-0.5">
                <div className="flex items-baseline gap-2 flex-1 min-w-[260px] border-b border-dotted border-slate-400 pb-0.5">
                  <span className="whitespace-nowrap">Kèm theo:</span>
                  <span className="flex-1">{attachedDocsText}</span>
                  <span className="whitespace-nowrap">chứng từ gốc.</span>
                </div>
              </div>

              {transaction.customerRefCode && (
                <div className="text-[11.5px] text-slate-700 print:text-black">
                  Mã khách hàng liên quan: <strong>{transaction.customerRefCode}</strong>
                </div>
              )}
            </div>

            {/* Signature Date */}
            <div className="mt-6 text-right text-[11.5px] italic text-slate-800 pr-2">
              Ngày {day} tháng {month} năm {year}
            </div>

            {/* 5-Column Signatures per Circular 200/2014/TT-BTC */}
            <div className="mt-2 grid grid-cols-5 gap-2 text-center text-[11.5px]">
              <div className="flex flex-col items-center">
                <div className="font-bold text-slate-900">Giám đốc</div>
                <div className="text-[10px] italic text-slate-600">(Ký, họ tên, đóng dấu)</div>
                <div className="h-20" />
                <div className="font-semibold text-slate-900 min-h-[16px]">
                  {transaction.directorName || ''}
                </div>
              </div>

              <div className="flex flex-col items-center">
                <div className="font-bold text-slate-900">Kế toán trưởng</div>
                <div className="text-[10px] italic text-slate-600">(Ký, họ tên)</div>
                <div className="h-20" />
                <div className="font-semibold text-slate-900 min-h-[16px]">
                  {transaction.chiefAccountantName || ''}
                </div>
              </div>

              <div className="flex flex-col items-center">
                <div className="font-bold text-slate-900">Người lập phiếu</div>
                <div className="text-[10px] italic text-slate-600">(Ký, họ tên)</div>
                <div className="h-20" />
                <div className="font-semibold text-slate-900 min-h-[16px]">
                  {transaction.createdBy || ''}
                </div>
              </div>

              <div className="flex flex-col items-center">
                <div className="font-bold text-slate-900">{partySignTitle}</div>
                <div className="text-[10px] italic text-slate-600">(Ký, họ tên)</div>
                <div className="h-20" />
                <div className="font-semibold text-slate-900 min-h-[16px]">
                  {transaction.payerReceiver || ''}
                </div>
              </div>

              <div className="flex flex-col items-center">
                <div className="font-bold text-slate-900">Thủ quỹ</div>
                <div className="text-[10px] italic text-slate-600">(Ký, họ tên)</div>
                <div className="h-20" />
                <div className="font-semibold text-slate-900 min-h-[16px]">
                  {transaction.cashierName || ''}
                </div>
              </div>
            </div>

            {/* Bottom Receipt Acknowledgement (Circular 200/2014/TT-BTC standard) */}
            <div className="mt-6 pt-3 border-t border-slate-300 space-y-1.5 text-[11.5px] text-slate-800 print:text-black">
              <div className="flex items-baseline gap-2 border-b border-dotted border-slate-400 pb-0.5">
                <span className="whitespace-nowrap">Đã nhận đủ số tiền (viết bằng chữ):</span>
                <span className="italic flex-1">&nbsp;</span>
              </div>
              <div className="flex items-baseline gap-2">
                <span className="whitespace-nowrap">+ Tỷ giá ngoại tệ (vàng bạc, đá quý):</span>
                <span className="flex-1 border-b border-dotted border-slate-400">&nbsp;</span>
              </div>
              <div className="flex items-baseline gap-2">
                <span className="whitespace-nowrap">+ Số tiền quy đổi:</span>
                <span className="flex-1 border-b border-dotted border-slate-400">&nbsp;</span>
              </div>
              <div className="text-[10.5px] italic text-slate-600 pt-1 print:text-black">
                (Liên gửi ra ngoài phải đóng dấu)
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Action Bar (hidden on print) */}
        <div className="bg-slate-50 px-5 py-3 border-t border-slate-200 flex items-center justify-between shrink-0 print:hidden">
          <div className="flex items-center gap-2 text-[11px] text-slate-500">
            <FileText className="w-3.5 h-3.5 text-slate-400" />
            <span>
              Chuẩn <strong>{formNumber}</strong> &bull; Thông tư 200/2014/TT-BTC &bull; Font Unicode Tahoma
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 font-semibold text-xs transition cursor-pointer"
            >
              Đóng
            </button>
            <button
              type="button"
              onClick={handlePrint}
              className={`px-4 py-1.5 rounded-lg text-white font-bold text-xs flex items-center gap-1.5 shadow-xs transition cursor-pointer ${
                isChi ? 'bg-rose-600 hover:bg-rose-700' : 'bg-emerald-600 hover:bg-emerald-700'
              }`}
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{isChi ? 'In Phiếu Chi' : 'In Phiếu Thu'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
