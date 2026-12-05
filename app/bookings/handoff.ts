import type { Booking } from "./views";

export const statusLabels: Record<Booking["status"], string> = {
  requested: "Requested", confirmed: "Confirmed", ready: "Ready for pickup", collected: "Collected",
  preparing: "Preparing", out_for_delivery: "Out for delivery", arrived: "Arrived", delivered: "Delivered",
  rejected: "Rejected", expired: "Expired", cancelled: "Cancelled",
};

const deliveryActions = {
  confirmed: { status: "preparing", label: "Start preparing" },
  preparing: { status: "out_for_delivery", label: "Out for delivery" },
  out_for_delivery: { status: "arrived", label: "Arrived" },
  arrived: { status: "delivered", label: "Record delivery" },
};
const pickupActions = {
  confirmed: { status: "ready", label: "Mark ready" },
  ready: { status: "collected", label: "Record collection" },
};

export function nextHandoff(booking: Booking): { status: string; label: string } | undefined {
  if (booking.status === "requested") return { status: "confirmed", label: "Confirm request" };
  const actions: Partial<Record<Booking["status"], { status: string; label: string }>> =
    booking.fulfillment_kind === "delivery" ? deliveryActions : pickupActions;
  return actions[booking.status];
}
