import { jsPDF } from 'jspdf';
import html2canvas from 'html2canvas';
import * as XLSX from 'xlsx';
import { Customer, MaintenanceRecord, CashTransaction, InventoryItem } from '../types';
import { formatDateVN } from './dateUtils';

// Helper to safely write and trigger download of XLSX file in browsers and iframes
function downloadWorkbook(workbook: XLSX.WorkBook, filename: string) {
  try {
    // Generate buffer
    const wbout = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' });
    const blob = new Blob([wbout], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 200);
  } catch (error) {
    // Fallback to default XLSX.writeFile
    XLSX.writeFile(workbook, filename);
  }
}

export function exportCustomersToExcel(customers: Customer[]) {
  if (!customers || customers.length === 0) {
    alert('Không có dữ liệu khách hàng để xuất Excel!');
    return;
  }

  const data = customers.map((c, idx) => ({
    'STT': idx + 1,
    'Mã KH': c.customerCode,
    'Tên khách hàng': c.customerName,
    'Số điện thoại': c.phoneNumber,
    'Hợp đồng': c.contractNumber,
    'Địa chỉ': c.address,
    'Tỉnh/Thành': c.province || '',
    'Tổng công suất (kW)': c.totalCapacityKW,
    'Số biến tần': c.inverters?.length || 0,
    'Hãng Inverter': c.inverters?.map(i => `${i.brand} (${i.capacityKW}kW${i.phase ? `, ${i.phase}` : ''})`).join('; ') || '',
    'Pin lưu trữ': c.batteries?.map(b => `${b.brand} (${b.capacityKWh}kWh)`).join('; ') || 'Không',
    'Tấm pin': `${c.solarPanels?.quantity || 0} tấm ${c.solarPanels?.brand || ''} ${c.solarPanels?.wattPerPanel || 0}W`,
    'Ngày bàn giao': formatDateVN(c.handoverDate),
    'Hạn bảo hành': formatDateVN(c.warrantyExpiryDate),
    'Kỳ bảo dưỡng': formatDateVN(c.nextMaintenanceDate),
    'Trạng thái': c.status,
    'Ghi chú': c.notes || ''
  }));

  const worksheet = XLSX.utils.json_to_sheet(data);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'KhachHang_3TGE');
  downloadWorkbook(workbook, `3TGE_DanhSachKhachHang_${new Date().toISOString().split('T')[0]}.xlsx`);
}

export function exportMaintenanceToExcel(records: MaintenanceRecord[]) {
  if (!records || records.length === 0) {
    alert('Không có dữ liệu phiếu bảo dưỡng để xuất Excel!');
    return;
  }

  const data = records.map((r, idx) => ({
    'STT': idx + 1,
    'Mã phiếu': r.maintenanceCode,
    'Mã khách hàng': r.customerCode,
    'Tên khách hàng': r.customerName,
    'Ngày thực hiện': formatDateVN(r.maintenanceDate),
    'Kỹ thuật viên': r.technicianName,
    'Nội dung': r.content,
    'Kết quả kiểm tra': r.inspectionResult,
    'Khuyến nghị': r.recommendations,
    'Kỳ bảo dưỡng tiếp theo (+180d)': formatDateVN(r.nextScheduledDate)
  }));

  const worksheet = XLSX.utils.json_to_sheet(data);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'PhieuBaoDuong_3TGE');
  downloadWorkbook(workbook, `3TGE_BaoCaoBaoDuong_${new Date().toISOString().split('T')[0]}.xlsx`);
}

export function exportCashFlowToExcel(
  transactions: CashTransaction[],
  openingCashFund?: {
    cashOnHand: number;
    bankBalance: number;
    totalAmount: number;
    effectiveDate: string;
    notes?: string;
    updatedBy?: string;
  } | null
) {
  const hasOpening = Boolean(openingCashFund && openingCashFund.totalAmount > 0);
  if ((!transactions || transactions.length === 0) && !hasOpening) {
    alert('Không có dữ liệu thu chi để xuất Excel!');
    return;
  }

  const rows: Array<Record<string, any>> = [];

  if (hasOpening && openingCashFund) {
    rows.push({
      'STT': '',
      'Mã phiếu': 'DK',
      'Ngày': formatDateVN(openingCashFund.effectiveDate),
      'Loại': 'Đầu kỳ',
      'Danh mục': 'Quỹ tiền đầu kỳ',
      'Số tiền (VNĐ)': openingCashFund.totalAmount,
      'Hình thức': `TM: ${openingCashFund.cashOnHand.toLocaleString('vi-VN')} | NH: ${openingCashFund.bankBalance.toLocaleString('vi-VN')}`,
      'Người nộp / nhận': 'Tồn quỹ đầu kỳ',
      'Mã KH liên quan': '',
      'Người lập': openingCashFund.updatedBy || '',
      'Ghi chú': openingCashFund.notes || ''
    });
  }

  transactions.forEach((t, idx) => {
    rows.push({
      'STT': idx + 1,
      'Mã phiếu': t.code,
      'Ngày': formatDateVN(t.date),
      'Loại': t.type === 'THU' ? 'Thu tiền' : 'Chi tiền',
      'Danh mục': t.category,
      'Số tiền (VNĐ)': t.amount,
      'Hình thức': t.paymentMethod,
      'Người nộp / nhận': t.payerReceiver,
      'Mã KH liên quan': t.customerRefCode || '',
      'Người lập': t.createdBy,
      'Ghi chú': t.notes || ''
    });
  });

  if (hasOpening && openingCashFund) {
    const totalThu = transactions.filter((t) => t.type === 'THU').reduce((s, t) => s + t.amount, 0);
    const totalChi = transactions.filter((t) => t.type === 'CHI').reduce((s, t) => s + t.amount, 0);
    const closingFund = openingCashFund.totalAmount + totalThu - totalChi;
    rows.push({
      'STT': '',
      'Mã phiếu': 'CK',
      'Ngày': formatDateVN(new Date()),
      'Loại': 'Tồn quỹ',
      'Danh mục': 'Tồn quỹ thực tế (Đầu kỳ + Thu - Chi)',
      'Số tiền (VNĐ)': closingFund,
      'Hình thức': '',
      'Người nộp / nhận': '',
      'Mã KH liên quan': '',
      'Người lập': '',
      'Ghi chú': `Đầu kỳ: ${openingCashFund.totalAmount.toLocaleString('vi-VN')} | Thu: ${totalThu.toLocaleString('vi-VN')} | Chi: ${totalChi.toLocaleString('vi-VN')}`
    });
  }

  const worksheet = XLSX.utils.json_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'QuyTienMat_3TGE');
  downloadWorkbook(workbook, `3TGE_SoQuyTienMat_${new Date().toISOString().split('T')[0]}.xlsx`);
}

export function exportInventoryToExcel(items: InventoryItem[]) {
  if (!items || items.length === 0) {
    alert('Không có dữ liệu tồn kho để xuất Excel!');
    return;
  }

  const data = items.map((i, idx) => ({
    'STT': idx + 1,
    'Mã vật tư': i.code,
    'Tên vật tư': i.name,
    'Danh mục': i.category,
    'Hãng': i.brand,
    'Đơn vị tính': i.unit,
    'Tồn kho': i.stockQuantity,
    'Mức cảnh báo tồn': i.minAlertQuantity,
    'Đơn giá (VNĐ)': i.unitPrice,
    'Giá trị tồn': i.stockQuantity * i.unitPrice,
    'Vị trí': i.location || ''
  }));

  const worksheet = XLSX.utils.json_to_sheet(data);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'TonKho_3TGE');
  downloadWorkbook(workbook, `3TGE_BaoCaoTonKho_${new Date().toISOString().split('T')[0]}.xlsx`);
}

export function exportMaintenancePDF(record: MaintenanceRecord) {
  const doc = new jsPDF();
  
  // Header
  doc.setFontSize(16);
  doc.setTextColor(16, 120, 70); // Green
  doc.text('CONG TY TNHH NANG LUONG XANH 3TGE', 14, 18);
  
  doc.setFontSize(9.5);
  doc.setTextColor(100, 116, 139);
  doc.text('Dia chi: So 257 Mieu Hai Xa - P.Le Chan - TP. Hai Phong', 14, 23.5);
  doc.text('Dien thoai: 0963.494.886 | MST: 0202357355', 14, 28);
  doc.line(14, 31, 196, 31);

  doc.setFontSize(15);
  doc.setTextColor(30, 41, 59);
  doc.text('BIEN BAN KIEM TRA & PHIEU BAO DUONG HE THONG', 14, 42);

  doc.setFontSize(11);
  doc.text(`Ma phieu: ${record.maintenanceCode}`, 14, 52);
  doc.text(`Ngay thuc hien: ${formatDateVN(record.maintenanceDate)}`, 120, 52);
  doc.text(`Khach hang: ${record.customerName} (${record.customerCode})`, 14, 60);
  doc.text(`Ky thuat vien phu trach: ${record.technicianName}`, 14, 68);

  doc.setFillColor(240, 248, 244);
  doc.rect(14, 76, 182, 10, 'F');
  doc.setTextColor(16, 120, 70);
  doc.setFontSize(11);
  doc.text('NOI DUNG CONG VIEC DA THUC HIEN', 16, 83);

  doc.setTextColor(51, 65, 85);
  doc.setFontSize(10);
  const splitContent = doc.splitTextToSize(record.content || 'Khong co ghi chu noi dung.', 180);
  doc.text(splitContent, 14, 93);

  const yAfterContent = 95 + (splitContent.length * 6);

  doc.setFillColor(240, 248, 244);
  doc.rect(14, yAfterContent, 182, 10, 'F');
  doc.setTextColor(16, 120, 70);
  doc.setFontSize(11);
  doc.text('KET QUA KIEM TRA & THONG SO VAN HANH', 16, yAfterContent + 7);

  doc.setTextColor(51, 65, 85);
  doc.setFontSize(10);
  const splitResult = doc.splitTextToSize(record.inspectionResult || 'He thong hoat dong tot.', 180);
  doc.text(splitResult, 14, yAfterContent + 17);

  const yAfterResult = yAfterContent + 19 + (splitResult.length * 6);

  doc.setFillColor(240, 248, 244);
  doc.rect(14, yAfterResult, 182, 10, 'F');
  doc.setTextColor(16, 120, 70);
  doc.setFontSize(11);
  doc.text('KHUYEN NGHI CUA CHUYEN GIA KY THUAT 3TGE', 16, yAfterResult + 7);

  doc.setTextColor(51, 65, 85);
  doc.setFontSize(10);
  const splitRec = doc.splitTextToSize(record.recommendations || 'Theo doi dinh ky thuong xuyen.', 180);
  doc.text(splitRec, 14, yAfterResult + 17);

  const yNext = yAfterResult + 25 + (splitRec.length * 6);
  doc.setFontSize(11);
  doc.setTextColor(220, 38, 38);
  doc.text(`* Ngay den ky bao duong dinh ky tiep theo (+180 ngay): ${formatDateVN(record.nextScheduledDate)}`, 14, yNext);

  // Signatures
  doc.setTextColor(71, 85, 105);
  doc.text('DAI DIEN KHACH HANG', 25, yNext + 22);
  doc.text('(Ky va ghi ro ho ten)', 27, yNext + 28);

  doc.text('KY THUAT VIEN THUC HIEN', 125, yNext + 22);
  doc.text(`(${record.technicianName})`, 130, yNext + 28);

  try {
    const pdfBlob = doc.output('blob');
    const url = URL.createObjectURL(pdfBlob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `PhieuBaoDuong_${record.maintenanceCode}.pdf`;
    document.body.appendChild(link);
    link.click();
    setTimeout(() => {
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    }, 500);
  } catch (err) {
    doc.save(`PhieuBaoDuong_${record.maintenanceCode}.pdf`);
  }
}

export function exportDocumentStatsToExcel(
  monthlyStats: Array<{
    monthKey: string;
    monthLabel: string;
    invoiceCount: number;
    suppliersListStr: string;
    customerCount: number;
    receiptCount?: number;
    totalSizeLabel: string;
  }>,
  detailDocs: Array<{
    monthLabel: string;
    supplierName: string;
    customerCode: string;
    customerName: string;
    phoneNumber: string;
    address: string;
    fileName: string;
    fileSize: string;
    uploadedAt: string;
  }>
) {
  const summaryData = monthlyStats.map((m, idx) => ({
    'STT': idx + 1,
    'Thư Mục Tháng': m.monthLabel,
    'Số Hóa Đơn Mua Vào': m.invoiceCount,
    'Các Nhà Cung Cấp': m.suppliersListStr || 'Chưa ghi nhận',
    'Số Trạm / Công Trình': m.customerCount,
    'Số Phiếu Nhập Kho': m.receiptCount ?? 0,
    'Tổng Dung Lượng File': m.totalSizeLabel
  }));

  const detailData = detailDocs.map((d, idx) => ({
    'STT': idx + 1,
    'Thư Mục Tháng': d.monthLabel,
    'Tên File Hóa Đơn (.PDF)': d.fileName,
    'Nhà Cung Cấp Xuất HĐ': d.supplierName,
    'Mã KH / Phiếu NK': d.customerCode,
    'Khách Hàng / Nguồn Nhập': d.customerName,
    'Số Điện Thoại': d.phoneNumber,
    'Địa Chỉ Lắp Đặt': d.address,
    'Dung Lượng File': d.fileSize,
    'Ngày Hóa Đơn / Tải Lên': d.uploadedAt
  }));

  const workbook = XLSX.utils.book_new();
  const summarySheet = XLSX.utils.json_to_sheet(summaryData);
  const detailSheet = XLSX.utils.json_to_sheet(detailData);
  
  XLSX.utils.book_append_sheet(workbook, summarySheet, 'ThuMucThang_TongHop');
  XLSX.utils.book_append_sheet(workbook, detailSheet, 'DanhSach_HoaDonMuaVao');
  downloadWorkbook(workbook, `3TGE_HoaDon_MuaVao_NhaCungCap_TheoThang_${new Date().toISOString().split('T')[0]}.xlsx`);
}
