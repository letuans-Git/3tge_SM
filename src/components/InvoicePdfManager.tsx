import React, { useState } from 'react';
import {
  FileText,
  Eye,
  Download,
  Trash2,
  Loader2,
  Lock
} from 'lucide-react';
import { CustomerPdfDocument } from '../types';
import { useAuth } from '../context/AuthContext';
import { resolvePdfFileData } from '../utils/pdfStorage';
import { PdfViewerModal } from './PdfViewerModal';

interface InvoicePdfManagerProps {
  documents: CustomerPdfDocument[];
  onChange: (nextDocs: CustomerPdfDocument[]) => void;
  ownerId?: string;
  readOnly?: boolean;
  disabled?: boolean;
  onError?: (message: string) => void;
  onUploadingChange?: (uploading: boolean) => void;
  title?: string;
  subtitle?: string;
}

const MAX_PDF_SIZE_BYTES = 15 * 1024 * 1024;

const formatFileSize = (bytes: number): string => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
};

export const InvoicePdfManager: React.FC<InvoicePdfManagerProps> = ({
  documents,
  onChange,
  ownerId,
  readOnly = false,
  disabled = false,
  onError,
  onUploadingChange,
  title = 'File PDF Hóa Đơn Kèm Theo (GTGT, Chứng từ gốc...)',
  subtitle = 'Hóa đơn GTGT, Phiếu giao hàng, Chứng từ gốc... (tối đa 15MB/file)'
}) => {
  const { hasPermission } = useAuth();
  const canViewPdf = hasPermission('customer_pdf_view');
  const canDownloadPdf = hasPermission('customer_pdf_download');

  const [pdfUploading, setPdfUploading] = useState(false);
  const [previewPdf, setPreviewPdf] = useState<CustomerPdfDocument | null>(null);

  const invoiceDocs = documents.filter((d) => d.category === 'invoice');
  const canModify = canViewPdf && !readOnly && !disabled;

  const handleMultiplePdfUpload = async (files: FileList | File[] | null) => {
    if (!canModify || !files || files.length === 0) return;
    const fileArray = Array.from(files);

    const validFiles: File[] = [];
    for (const f of fileArray) {
      const isPdf = f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf');
      if (!isPdf) {
        onError?.(`Tệp "${f.name}" không phải định dạng PDF. Chỉ hỗ trợ tệp .pdf!`);
        continue;
      }
      if (f.size > MAX_PDF_SIZE_BYTES) {
        onError?.(`Tệp PDF "${f.name}" vượt quá 15MB (${formatFileSize(f.size)}). Vui lòng chọn tệp nhỏ hơn!`);
        continue;
      }
      validFiles.push(f);
    }

    if (validFiles.length === 0) return;

    setPdfUploading(true);
    onUploadingChange?.(true);
    onError?.('');

    try {
      const readPromises = validFiles.map((file, idx) => {
        return new Promise<CustomerPdfDocument>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = (e) => {
            const fileData = e.target?.result as string;
            if (!fileData) {
              reject(new Error(`Không thể đọc dữ liệu file "${file.name}"`));
              return;
            }
            resolve({
              id: `doc_${Date.now()}_${idx}_${Math.random().toString(36).substring(2, 7)}`,
              name: file.name,
              category: 'invoice',
              fileData,
              fileSize: formatFileSize(file.size),
              uploadedAt: new Date().toISOString()
            });
          };
          reader.onerror = () => {
            reject(new Error(`Lỗi đọc tệp "${file.name}"`));
          };
          reader.readAsDataURL(file);
        });
      });

      const newDocs = await Promise.all(readPromises);
      onChange([...documents, ...newDocs]);
    } catch (err: any) {
      console.error('Error uploading multiple PDF files:', err);
      onError?.(err?.message || 'Lỗi khi nạp danh sách file PDF!');
    } finally {
      setPdfUploading(false);
      onUploadingChange?.(false);
    }
  };

  const handleRemovePdf = (id: string) => {
    if (!canModify) return;
    onChange(documents.filter((d) => d.id !== id));
  };

  const handleDownloadPdf = async (docItem: CustomerPdfDocument) => {
    if (!canViewPdf || !canDownloadPdf) return;
    try {
      let fileData = docItem.fileData;
      if (!fileData || fileData.length < 50) {
        fileData = await resolvePdfFileData(ownerId || '', docItem);
      }
      if (!fileData) {
        onError?.('Không tìm thấy tệp PDF trong kho lưu trữ để tải về!');
        return;
      }
      const link = document.createElement('a');
      link.href = fileData;
      link.download = docItem.name.toLowerCase().endsWith('.pdf') ? docItem.name : `${docItem.name}.pdf`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch (err) {
      console.error('Download PDF error:', err);
      onError?.('Lỗi khi tải tệp PDF hóa đơn!');
    }
  };

  return (
    <div className="bg-indigo-50/30 rounded-lg p-2.5 border border-indigo-200/80 space-y-2">
      <div className="flex items-center justify-between pb-1 border-b border-indigo-200/60">
        <div className="flex items-center gap-1.5 min-w-0">
          <FileText className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
          <span className="text-[10.5px] font-extrabold uppercase tracking-wide text-indigo-950 truncate" title={title}>
            {title}
          </span>
        </div>
        <span className="text-[9.5px] font-bold px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-800 border border-indigo-300 font-mono shrink-0">
          {invoiceDocs.length} file
        </span>
      </div>

      {!canViewPdf ? (
        <div className="p-3 bg-amber-50/80 border border-amber-200 rounded-lg flex items-center gap-2 text-xs text-amber-800 font-medium">
          <Lock className="w-4 h-4 text-amber-600 shrink-0" />
          <span>Bạn chưa được cấp quyền xem hoặc tải file Hóa đơn. Vui lòng liên hệ Quản trị viên để được phân quyền.</span>
        </div>
      ) : (
        <div className="border border-indigo-200 bg-white rounded-lg p-2 flex flex-col justify-between shadow-2xs space-y-1.5">
          {pdfUploading ? (
            <div className="h-20 flex flex-col items-center justify-center text-[10px] text-indigo-700 bg-indigo-50/50 rounded border border-indigo-200">
              <Loader2 className="w-4 h-4 animate-spin mb-1 text-indigo-600" />
              <span>Đang nạp file PDF...</span>
            </div>
          ) : invoiceDocs.length > 0 ? (
            <div className="space-y-1.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-36 overflow-y-auto pr-0.5">
                {invoiceDocs.map((docItem) => (
                  <div
                    key={docItem.id}
                    className="p-1.5 bg-slate-50 hover:bg-indigo-50/60 border border-slate-200 hover:border-indigo-300 rounded text-left flex items-center justify-between gap-1.5 shadow-2xs transition"
                  >
                    <div
                      className="min-w-0 flex-1 cursor-pointer"
                      onClick={() => setPreviewPdf(docItem)}
                      title="Bấm để xem trước file PDF này"
                    >
                      <div className="text-[10.5px] font-bold text-indigo-950 truncate leading-tight flex items-center gap-1">
                        <span className="text-[8px] px-1 py-0.5 bg-rose-600 text-white font-bold rounded shrink-0">PDF</span>
                        <span className="truncate">{docItem.name}</span>
                      </div>
                      <div className="text-[9px] text-slate-500 font-mono mt-0.5">{docItem.fileSize || 'PDF'}</div>
                    </div>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => setPreviewPdf(docItem)}
                        title="Xem trực tiếp file PDF này"
                        className="p-1 rounded text-indigo-700 hover:bg-indigo-100 transition cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                      </button>
                      {canDownloadPdf && (
                        <button
                          type="button"
                          onClick={() => handleDownloadPdf(docItem)}
                          title="Tải tệp về máy"
                          className="p-1 rounded text-emerald-700 hover:bg-emerald-100 transition cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {canModify && (
                        <button
                          type="button"
                          onClick={() => handleRemovePdf(docItem.id)}
                          title="Xóa tệp PDF này"
                          className="p-1 rounded text-rose-600 hover:bg-rose-100 transition cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {canModify && (
                <label className="cursor-pointer block text-center py-1.5 text-[10px] font-bold text-indigo-700 hover:text-indigo-900 bg-indigo-50/60 hover:bg-indigo-100/80 rounded border border-dashed border-indigo-300 transition">
                  + Chọn Thêm File Hóa Đơn (Chọn được nhiều file)
                  <input
                    type="file"
                    multiple
                    accept=".pdf,application/pdf"
                    className="hidden"
                    onChange={(e) => {
                      if (e.target.files) {
                        handleMultiplePdfUpload(e.target.files);
                        e.target.value = '';
                      }
                    }}
                  />
                </label>
              )}
            </div>
          ) : canModify ? (
            <label className="cursor-pointer flex flex-col items-center justify-center h-20 rounded border border-dashed border-indigo-300 hover:border-indigo-500 hover:bg-indigo-50/50 transition p-2 group">
              <FileText className="w-4 h-4 text-indigo-500 group-hover:scale-110 transition" />
              <span className="text-[10.5px] text-indigo-800 font-bold mt-0.5">Chọn nhiều file .PDF Hóa Đơn</span>
              <span className="text-[9px] text-slate-500 font-medium text-center">{subtitle}</span>
              <input
                type="file"
                multiple
                accept=".pdf,application/pdf"
                className="hidden"
                onChange={(e) => {
                  if (e.target.files) {
                    handleMultiplePdfUpload(e.target.files);
                    e.target.value = '';
                  }
                }}
              />
            </label>
          ) : (
            <div className="h-16 flex flex-col items-center justify-center text-[10.5px] text-slate-400 italic rounded border border-dashed border-slate-200 bg-slate-50/60">
              Chưa có file PDF hóa đơn nào được đính kèm.
            </div>
          )}
        </div>
      )}

      <PdfViewerModal
        doc={canViewPdf ? previewPdf : null}
        customerId={ownerId}
        onClose={() => setPreviewPdf(null)}
        onDownload={handleDownloadPdf}
        canDownload={canViewPdf && canDownloadPdf}
      />
    </div>
  );
};
