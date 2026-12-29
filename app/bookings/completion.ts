const finalStatuses = new Set(["collected", "delivered"]);

type Receipt = { amount: number; duplicate: boolean; refund_status: string | null };

export function completionBlocked(status: string, total: number, billed: number | undefined, receipt?: Receipt) {
  if (!finalStatuses.has(status)) return false;
  if (billed !== total) return true;
  return total > 0 && (!receipt || receipt.duplicate || receipt.refund_status !== null || receipt.amount !== total);
}

export const completionNotice = "Verify the bill and full payment before completing this booking.";
