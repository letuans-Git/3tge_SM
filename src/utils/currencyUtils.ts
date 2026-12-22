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
