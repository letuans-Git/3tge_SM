import {
  GoodsReceiptNote,
  GoodsIssueNote,
  InventoryItem,
  InventoryTransaction,
  isGoodsIssueApproved,
} from '../types';

export interface ReceiptCancelCheckResult {
  blocked: boolean;
  reason?: string;
}

const roundQty = (val: number): number => Math.round(val * 10000) / 10000;

const parseTimestampMs = (raw?: string): number => {
  if (!raw) return 0;
  const ms = Date.parse(raw);
  return Number.isFinite(ms) ? ms : 0;
};

/**
 * Kiểm tra xem phiếu nhập kho đã thanh toán có thể hủy thanh toán hay không.
 * Chặn hủy thanh toán khi:
 * 1. Tồn kho hiện tại của bất kỳ vật tư nào trong phiếu < số lượng cần hoàn lại.
 * 2. Bất kỳ vật tư nào trong phiếu đã được xuất kho (Phiếu xuất kho đã phê chuẩn
 *    hoặc giao dịch xuất kho OUT phát sinh sau khi phiếu nhập được thanh toán/ghi nhận).
 */
export const getReceiptCancelBlockReason = (
  receipt: GoodsReceiptNote,
  inventory: InventoryItem[],
  goodsIssues: GoodsIssueNote[],
  inventoryTransactions: InventoryTransaction[],
  freshStockByItemId?: Map<string, number>
): ReceiptCancelCheckResult => {
  const rollbackQtyByItemId = new Map<string, { item: InventoryItem; qtyToRevert: number }>();

  for (const it of receipt.items || []) {
    const invItem = inventory.find(
      (i) =>
        i.id === it.itemId ||
        (it.itemCode && (i.code || '').trim().toUpperCase() === it.itemCode.trim().toUpperCase())
    );
    if (!invItem) continue;
    const qty = roundQty(Math.max(0, Number(it.actualQuantity) || 0));
    const existing = rollbackQtyByItemId.get(invItem.id);
    if (existing) {
      existing.qtyToRevert = roundQty(existing.qtyToRevert + qty);
    } else {
      rollbackQtyByItemId.set(invItem.id, { item: invItem, qtyToRevert: qty });
    }
  }

  if (rollbackQtyByItemId.size === 0) {
    return { blocked: false };
  }

  // 1. Check current available stock vs quantity to revert
  for (const [invId, { item, qtyToRevert }] of rollbackQtyByItemId.entries()) {
    const currentStock = freshStockByItemId?.has(invId)
      ? freshStockByItemId.get(invId)!
      : Number(item.stockQuantity) || 0;
    if (currentStock + 0.0001 < qtyToRevert) {
      return {
        blocked: true,
        reason: `Không thể hủy thanh toán vì vật tư [${item.code}] "${item.name}" đã xuất kho (hiện chỉ còn ${currentStock} ${item.unit}, ít hơn số lượng cần hoàn lại của phiếu là ${qtyToRevert} ${item.unit}).`,
      };
    }
  }

  const receiptTimeMs = parseTimestampMs(receipt.paidAt || receipt.createdAt);
  const receiptDate = (receipt.date || '').slice(0, 10) || (receipt.paidAt || '').slice(0, 10);

  const matchReceiptItem = (itemId?: string, itemCode?: string): InventoryItem | undefined => {
    if (itemId && rollbackQtyByItemId.has(itemId)) {
      return rollbackQtyByItemId.get(itemId)!.item;
    }
    if (itemCode) {
      const normalized = itemCode.trim().toUpperCase();
      for (const { item } of rollbackQtyByItemId.values()) {
        if ((item.code || '').trim().toUpperCase() === normalized) {
          return item;
        }
      }
    }
    return undefined;
  };

  // 2. Check approved Goods Issues (Phiếu xuất kho đã phê chuẩn)
  for (const iss of goodsIssues) {
    if (!isGoodsIssueApproved(iss)) continue;

    const issTimeMs = parseTimestampMs(iss.approvedAt || iss.createdAt);
    const issDate = (iss.date || '').slice(0, 10) || (iss.approvedAt || '').slice(0, 10);

    const isAfterReceipt =
      receiptTimeMs > 0 && issTimeMs > 0
        ? issTimeMs >= receiptTimeMs
        : Boolean(receiptDate && issDate && issDate >= receiptDate);

    if (!isAfterReceipt) continue;

    for (const it of iss.items || []) {
      const matched = matchReceiptItem(it.itemId, it.itemCode);
      if (matched) {
        return {
          blocked: true,
          reason: `Không thể hủy thanh toán vì vật tư [${matched.code}] "${matched.name}" đã được xuất kho theo phiếu [${iss.issueCode}] (${it.actualQuantity} ${matched.unit}). Hãy hủy phê chuẩn phiếu xuất đó trước nếu cần.`,
        };
      }
    }
  }

  // 3. Check standalone OUT inventory transactions (legacy single-item exports not linked to goodsIssues)
  const linkedIssueIds = new Set(goodsIssues.map((iss) => iss.id));
  const linkedIssueCodes = new Set(goodsIssues.map((iss) => iss.issueCode).filter(Boolean));
  for (const t of inventoryTransactions) {
    if (t.type !== 'OUT') continue;
    if (t.issueId && linkedIssueIds.has(t.issueId)) continue;
    if (t.transactionCode && linkedIssueCodes.has(t.transactionCode)) continue;

    const tDate = (t.date || '').slice(0, 10);
    if (receiptDate && tDate && tDate < receiptDate) continue;

    const matched = matchReceiptItem(t.itemId, t.itemCode);
    if (matched) {
      return {
        blocked: true,
        reason: `Không thể hủy thanh toán vì vật tư [${matched.code}] "${matched.name}" đã phát sinh xuất kho (${t.transactionCode} - ${t.quantity} ${matched.unit}).`,
      };
    }
  }

  return { blocked: false };
};
