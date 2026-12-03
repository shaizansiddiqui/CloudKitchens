export const supportCategories = {
  delay: "Delay",
  cancellation: "Cancellation",
  complaint: "Complaint",
  refund_due: "Refund due",
} as const;

export type SupportCategory = keyof typeof supportCategories;
