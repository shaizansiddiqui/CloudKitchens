const finalStatuses = new Set(["collected", "delivered"]);

export function completionBlocked(status: string, amountDue: number, paid: boolean) {
  return finalStatuses.has(status) && amountDue > 0 && !paid;
}

export const completionNotice = "Payment is required before this booking can be completed.";
