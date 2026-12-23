import { PermissionAction } from './permissions';

export type UserRole = 'admin' | 'technician' | 'cskh';

export interface UserProfile {
  id: string;
  username: string;
  fullName: string;
  role: UserRole;
  phone: string;
  email: string;
  avatar?: string;
  password?: string;
  status?: 'ACTIVE' | 'INACTIVE';
  permissions?: PermissionAction[]; // Custom individual permissions override
  createdAt?: string;
  updatedAt?: string;
}

export type InverterBrand = 'PYLONTECH' | 'GOODWE' | 'DEYE' | 'HUAWEI' | 'SUNGROW' | 'LUXPOWER' | 'KHAC';
export type BatteryBrand = 'PYLONTECH' | 'GOODWE' | 'DEYE' | 'HUAWEI' | 'SUNGROW' | 'BYD' | 'KHAC';
export type SolarBrand = 'LONGI' | 'JINKO' | 'CANADIAN' | 'TRINA' | 'JA_SOLAR' | 'AE_SOLAR' | 'KHAC';

export interface InverterItem {
  id: string;
  serialNumber: string;
  brand: InverterBrand | string;
  capacityKW: number;
  phase?: '1 pha' | '3 pha';
  distributor: string;
}

export interface BatteryItem {
  id: string;
  serialNumber: string;
  brand: BatteryBrand | string;
  capacityKWh: number;
  distributor: string;
}

export interface SolarPanelItem {
  quantity: number;
  brand: SolarBrand | string;
  wattPerPanel: number;
  totalKWp?: number;
  distributor: string;
}

export interface WindTurbineItem {
  id: string;
  serialNumber: string;
  brand: string;
  capacityKW: number;
  distributor: string;
}

export type SystemStatus = 'Hoạt động tốt' | 'Cần kiểm tra' | 'Đang bảo trì' | 'Ngừng hoạt động';

export interface CustomerImages {
  overview?: string; // Base64 or URL
  inverter?: string;
  battery?: string;
  panels?: string;
}

export interface CustomerPdfDocument {
  id: string;
  name: string; // Tên file PDF (vd: Hoa_don_GTGT_001.pdf, CO_CQ_Inverter.pdf)
  category: 'invoice' | 'co_cq' | 'co' | 'cq' | 'other' | string; // Loại tài liệu: Hóa đơn, CO-CQ, CO, CQ, Khác
  fileData: string; // Base64 data URL: data:application/pdf;base64,...
  fileSize?: string; // Kích thước tệp (vd: 350 KB, 1.2 MB)
  uploadedAt: string; // Thời gian tải lên ISO string
}

export interface Customer {
  id: string; // Firestore document ID
  customerCode: string; // KH000001, KH000002...
  customerName: string;
  address: string;
  province?: string;
  phoneNumber: string;
  contractNumber: string;
  inverters: InverterItem[]; // max 5
  batteries: BatteryItem[]; // max 5
  solarPanels: SolarPanelItem;
  windTurbines?: WindTurbineItem[]; // Thiết bị điện gió
  handoverDate: string; // YYYY-MM-DD
  nextMaintenanceDate: string; // YYYY-MM-DD
  warrantyExpiryDate: string; // YYYY-MM-DD
  status: SystemStatus;
  notes?: string;
  images?: CustomerImages;
  pdfDocuments?: CustomerPdfDocument[]; // Danh sách file .pdf liên quan (Hóa đơn, CO, CQ...)
  createdAt: string;
  updatedAt: string;
  totalCapacityKW: number; // Computed total capacity for fast analytics
  isDisabled?: boolean; // True when disabled / deactivated
  disabledAt?: string; // ISO string when disabled
  disabledReason?: string; // Optional reason for disabling
}

export interface MaintenanceRecord {
  id: string;
  customerCode: string;
  customerId: string;
  customerName: string;
  maintenanceCode: string; // BD-202609-001
  maintenanceDate: string;
  technicianName: string;
  technicianId?: string;
  content: string;
  imageBefore?: string;
  imageAfter?: string;
  inspectionResult: string;
  recommendations: string;
  scheduledDueDate?: string; // Original scheduled maintenance due date (YYYY-MM-DD) when ticket was created
  nextScheduledDate: string; // +180 days calculated automatically
  createdAt: string;
}

// Kho: Xuất - Nhập - Tồn
export type InventoryType = 'IN' | 'OUT';
export type ItemCategory = 'INVERTER' | 'BATTERY' | 'PANEL' | 'CABLE' | 'ACCESSORY';

export interface InventoryItem {
  id: string;
  code: string; // VT001
  name: string;
  category: ItemCategory;
  brand: string;
  unit: string; // Bộ, Tấm, Mét, Cuộn
  stockQuantity: number;
  minAlertQuantity: number;
  unitPrice: number;
  location?: string;
  notes?: string;
}

export interface InventoryTransaction {
  id: string;
  transactionCode: string; // PN0001 / PX0001
  type: InventoryType; // Nhập hoặc Xuất
  itemId: string;
  itemCode: string;
  itemName: string;
  quantity: number;
  unitPrice: number;
  totalAmount: number;
  customerRef?: string; // Khách hàng nhận (nếu xuất)
  supplierRef?: string; // Nhà cung cấp (nếu nhập)
  notes?: string;
  createdBy: string;
  date: string;
  receiptId?: string;
  receiptCode?: string;
  issueId?: string;
  issueCode?: string;
  delivererName?: string;
  warehouseName?: string;
}

// Chi tiết mặt hàng trong Phiếu nhập kho đa mặt hàng
export interface GoodsReceiptItem {
  id?: string;
  itemId: string;
  itemCode: string;
  itemName: string;
  category?: ItemCategory;
  brand?: string;
  specification?: string; // Nhãn hiệu, quy cách, phẩm chất
  unit: string;
  docQuantity: number; // Số lượng theo chứng từ
  actualQuantity: number; // Số lượng thực nhập
  unitPrice: number;
  totalAmount: number;
  notes?: string;
}

// Dữ liệu đầu vào cho từng dòng khi lập phiếu (cho phép tùy chọn tạo nhanh vào danh mục)
export interface GoodsReceiptItemInput extends GoodsReceiptItem {
  saveToCatalog?: boolean;
}

// Phiếu nhập kho hoàn chỉnh (Mẫu số 01 - VT theo TT 200/2014/TT-BTC)
export interface GoodsReceiptNote {
  id: string;
  receiptCode: string; // PN0001 / PN-2026-0001
  date: string; // YYYY-MM-DD
  supplierId?: string;
  supplierName: string;
  supplierPhone?: string;
  supplierAddress?: string;
  supplierTaxCode?: string;
  delivererName: string; // Họ tên người giao hàng
  warehouseName: string; // Kho nhập (Kho chính 3TGE, Kho A, Kho B...)
  warehouseLocation?: string; // Địa điểm kho
  debitAccount?: string; // Tài khoản Nợ (VD: 152, 156)
  creditAccount?: string; // Tài khoản Có (VD: 331, 111)
  pdfDocuments?: CustomerPdfDocument[]; // Danh sách file .pdf hóa đơn đính kèm
  reason?: string; // Lý do nhập kho
  items: GoodsReceiptItem[];
  totalQuantity: number;
  subtotalAmount?: number; // Cộng tiền hàng trước thuế
  vatRate?: number; // Thuế suất GTGT (%, VD: 0, 5, 8, 10)
  vatAmount?: number; // Tiền thuế GTGT
  totalAmount: number; // Tổng tiền thanh toán
  storekeeperName?: string; // Thủ kho
  chiefAccountantName?: string; // Kế toán trưởng / Giám đốc
  notes?: string;
  isPaid?: boolean; // Trạng thái thanh toán (false: chưa TT - không cộng tồn kho, được sửa; true/undefined ở phiếu cũ: đã TT)
  paidAt?: string; // Thời điểm xác nhận thanh toán (ISO)
  paidBy?: string; // Người xác nhận thanh toán
  paymentMethod?: 'Tiền mặt' | 'Chuyển khoản'; // Hình thức thanh toán tạo phiếu chi tương ứng
  paymentVoucherId?: string; // ID phiếu chi tự động sinh trong cashTransactions
  paymentVoucherCode?: string; // Mã phiếu chi tự động sinh (VD: PC0001)
  stockApplied?: boolean; // Đánh dấu đã cộng tồn kho vào hệ thống
  createdBy: string;
  createdAt: string;
  updatedBy?: string;
  updatedAt?: string;
}

// Phiếu cũ (chưa có trường isPaid) đã được cộng tồn kho khi tạo trước đó nên mặc định xem là đã thanh toán
export const isGoodsReceiptPaid = (
  receipt?: Pick<GoodsReceiptNote, 'isPaid'> | null
): boolean => receipt?.isPaid !== false;

// Chi tiết mặt hàng trong Phiếu xuất kho (Mẫu số 02 - VT theo TT 200/2014/TT-BTC)
export interface GoodsIssueItem {
  id?: string;
  itemId: string;
  itemCode: string;
  itemName: string;
  category?: ItemCategory;
  brand?: string;
  specification?: string; // Nhãn hiệu, quy cách, phẩm chất
  unit: string;
  reqQuantity: number; // Số lượng yêu cầu
  actualQuantity: number; // Số lượng thực xuất
  unitPrice: number;
  totalAmount: number;
  notes?: string;
}

// Phiếu xuất kho hoàn chỉnh (Mẫu số 02 - VT theo TT 200/2014/TT-BTC)
export interface GoodsIssueNote {
  id: string;
  issueCode: string; // PX0001
  date: string; // YYYY-MM-DD
  receiverName: string; // Họ và tên người nhận hàng
  receiverAddress?: string; // Địa chỉ (bộ phận)
  customerId?: string;
  customerCode?: string;
  customerName?: string; // Khách hàng / Công trình nhận
  reason?: string; // Lý do xuất kho
  warehouseName: string; // Xuất tại kho
  warehouseLocation?: string; // Địa điểm kho
  debitAccount?: string; // Tài khoản Nợ (VD: 632, 621, 154)
  creditAccount?: string; // Tài khoản Có (VD: 156, 152)
  attachedDocs?: string; // Số chứng từ gốc kèm theo
  items: GoodsIssueItem[];
  totalQuantity: number; // Tổng số lượng thực xuất
  subtotalAmount?: number; // Cộng tiền hàng trước thuế
  vatRate?: number; // Thuế suất GTGT (%)
  vatAmount?: number; // Tiền thuế GTGT
  totalAmount: number; // Tổng tiền sau thuế & làm tròn
  storekeeperName?: string; // Thủ kho
  chiefAccountantName?: string; // Kế toán trưởng
  directorName?: string; // Giám đốc / Người phê chuẩn
  notes?: string;
  isApproved: boolean; // false: Chờ phê chuẩn (chưa trừ tồn kho, cho sửa/xóa); true: Đã phê chuẩn (đã trừ tồn kho, khóa sửa/xóa)
  stockDeducted: boolean; // Đánh dấu đã trừ tồn kho thực tế
  approvedAt?: string; // Thời điểm phê chuẩn (ISO)
  approvedBy?: string; // Người phê chuẩn
  createdBy: string;
  createdAt: string;
  updatedBy?: string;
  updatedAt?: string;
}

export const isGoodsIssueApproved = (
  issue?: Pick<GoodsIssueNote, 'isApproved' | 'stockDeducted'> | null
): boolean => issue?.isApproved === true || issue?.stockDeducted === true;

// Thu - Chi & Quỹ tiền mặt
export type CashFlowType = 'THU' | 'CHI';
export type CashFlowCategory = 
  | 'Thu tiền hợp đồng'
  | 'Thu phí bảo dưỡng'
  | 'Thu khác'
  | 'Chi nhập thiết bị'
  | 'Chi lương nhân viên'
  | 'Chi xăng xe đi lại'
  | 'Chi bảo hành/sửa chữa'
  | 'Chi văn phòng & tiếp khách'
  | 'Chi khác';

export interface CashTransaction {
  id: string;
  code: string; // PT0001 / PC0001
  type: CashFlowType;
  category: CashFlowCategory | string;
  amount: number;
  paymentMethod: 'Tiền mặt' | 'Chuyển khoản';
  payerReceiver: string; // Người nộp/Người nhận
  customerRefCode?: string;
  notes?: string;
  // Thông tin chuẩn Bộ Tài chính (Mẫu số 01 - TT / Mẫu số 02 - TT theo TT 200/2014/TT-BTC)
  bookNumber?: string; // Quyển số
  debitAccount?: string; // Tài khoản Nợ (VD: 331 khi chi trả NCC)
  creditAccount?: string; // Tài khoản Có (VD: 111 Tiền mặt, 112 Tiền gửi NH)
  receiverAddress?: string; // Địa chỉ người nhận / nộp tiền
  reason?: string; // Lý do chi / nộp tiền
  attachedDocs?: string; // Kèm theo ... chứng từ gốc
  directorName?: string; // Giám đốc ký duyệt
  chiefAccountantName?: string; // Kế toán trưởng
  cashierName?: string; // Thủ quỹ
  // Liên kết tự động với Phiếu nhập kho
  linkedReceiptId?: string;
  linkedReceiptCode?: string;
  source?: 'MANUAL' | 'GOODS_RECEIPT';
  createdBy: string;
  date: string;
  createdAt: string;
}

// Quỹ tiền mặt & ngân hàng đầu kỳ
export interface OpeningCashFund {
  cashOnHand: number; // Tiền mặt tại quỹ đầu kỳ (TK 111)
  bankBalance: number; // Tiền gửi ngân hàng đầu kỳ (TK 112)
  totalAmount: number; // Tổng quỹ đầu kỳ = cashOnHand + bankBalance
  effectiveDate: string; // Ngày chốt số dư đầu kỳ (YYYY-MM-DD)
  notes?: string;
  updatedBy: string;
  updatedAt: string;
}

// Danh mục chi phí (Expense Category)
export interface ExpenseCategory {
  id: string;
  code: string; // CP0001, CP0002...
  name: string; // Tên loại chi phí
  group: string; // Nhóm chi phí: Vận hành, Mua sắm, Nhân sự, Quản lý, Marketing...
  description?: string; // Diễn giải
  createdAt: string;
  updatedAt?: string;
}

// Danh mục nhà cung cấp (Supplier)
export interface Supplier {
  id: string;
  code: string; // NCC0001, NCC0002...
  name: string; // Tên công ty / nhà cung cấp
  contactPerson?: string; // Người liên hệ
  phone: string; // SĐT liên hệ
  email?: string;
  address?: string;
  taxCode?: string; // Mã số thuế
  productGroup?: string; // Nhóm hàng cung ứng (Inverter, Pin, Tấm pin PV, Cáp...)
  notes?: string;
  createdAt: string;
  updatedAt?: string;
}

// Notification & Activity Log
export interface NotificationLog {
  id: string;
  customerCode: string;
  customerName: string;
  phoneNumber: string;
  channel: 'Email' | 'Zalo OA' | 'Telegram Bot' | 'Push Notification';
  title: string;
  message: string;
  sentAt: string;
  status: 'SUCCESS' | 'FAILED';
  sentBy: string;
}

export interface ActivityLog {
  id: string;
  userId: string;
  userName: string;
  userRole: UserRole;
  action: string;
  detail: string;
  timestamp: string;
}
