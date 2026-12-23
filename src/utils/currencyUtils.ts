export interface RoundedAmountResult {
  rawAmount: number;
  roundedAmount: number;
  adjustment: number;
}

/**
 * Làm tròn số tiền tổng của phiếu (VNĐ) khi số tiền thiếu từ 4 đồng đến 10 đồng
 * so với mốc tròn 100 đồng (bao gồm cả các mốc 1.000, 10.000, 100.000, 1.000.000...).
 *
 * Ví dụ:
 * - 999.996 -> thiếu 4 đ  -> 1.000.000 (+4 đ)
 * - 999.990 -> thiếu 10 đ -> 1.000.000 (+10 đ)
 * - 125.095 -> thiếu 5 đ  -> 125.100 (+5 đ)
 * - 125.097 -> thiếu 3 đ  -> giữ nguyên 125.097
 */
export function roundVoucherTotalDetail(amount: number): RoundedAmountResult {
  if (!Number.isFinite(amount)) {
    return { rawAmount: 0, roundedAmount: 0, adjustment: 0 };
  }

  const intAmount = Math.round(amount);
  if (intAmount <= 0) {
    return { rawAmount: intAmount, roundedAmount: intAmount, adjustment: 0 };
  }

  const remainder = intAmount % 100;
  const shortage = remainder === 0 ? 0 : 100 - remainder;

  if (shortage >= 4 && shortage <= 10) {
    return {
      rawAmount: intAmount,
      roundedAmount: intAmount + shortage,
      adjustment: shortage,
    };
  }

  return {
    rawAmount: intAmount,
    roundedAmount: intAmount,
    adjustment: 0,
  };
}

export function roundVoucherTotal(amount: number): number {
  return roundVoucherTotalDetail(amount).roundedAmount;
}

/**
 * Định dạng giá trị nhập số tiền (VNĐ) với dấu chấm ngăn cách phần nghìn (vd: 1.500.000).
 * Trả về chuỗi rỗng nếu giá trị trống hoặc bằng 0 (khi allowZero = false).
 */
export function formatMoneyInput(
  value: string | number | null | undefined,
  allowZero = false
): string {
  if (value === null || value === undefined || value === '') return '';
  const digits =
    typeof value === 'number'
      ? Number.isFinite(value)
        ? String(Math.max(0, Math.round(value)))
        : ''
      : value.replace(/\D/g, '');
  if (!digits) return '';
  const stripped = digits.replace(/^0+/, '');
  if (!stripped) return allowZero ? '0' : '';
  return stripped.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

/**
 * Loại bỏ toàn bộ ký tự không phải số (dấu chấm, dấu phẩy, đ...) và trả về số nguyên không âm.
 */
export function parseMoneyInput(
  value: string | number | null | undefined
): number {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0;
  }
  if (!value) return 0;
  const digits = value.replace(/\D/g, '');
  return digits ? Math.max(0, Number(digits) || 0) : 0;
}

