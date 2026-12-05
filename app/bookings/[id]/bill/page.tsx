import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { catalogueAccess, money, pickupDate, supabase } from "../../../catalogue/data";
import { fulfillmentLabels } from "../../../fulfillment/data";
import { isOfferId } from "../../../meals/data";
import { billing, paymentStatus } from "../../../payments/data";
import { bookingSelect, type Booking } from "../../views";
import { PrintButton } from "./print-button";

export default async function BookingBill({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isOfferId(id)) notFound();
  const access = await catalogueAccess();
  if (!access) redirect("/sign-in?next=" + encodeURIComponent(`/bookings/${id}/bill`));
  const [[booking], { bill, payment, attempt }] = await Promise.all([
    supabase<Booking[]>(`/rest/v1/bookings?select=${bookingSelect}&id=eq.${id}`, access.token),
    billing(id, access.token),
  ]);
  if (!booking || !bill) notFound();
  const fee = booking.fee_paise * (booking.fulfillment_kind === "legacy" ? booking.quantity : 1);
  return <main className="narrow-page printable-bill">
    <nav className="bill-no-print"><Link href={`/bookings/${id}`}>Back to booking</Link></nav>
    <article className="card">
      <h1>Bill HF-{bill.number}</h1>
      <p>{bill.kitchen_name} · {pickupDate.format(new Date(bill.created_at))} IST</p>
      <dl className="checkout-lines">
        <div><dt>Item</dt><dd>{bill.item_name}</dd></div>
        <div><dt>Quantity</dt><dd>{booking.quantity}</dd></div>
        <div><dt>Meal subtotal ({money.format(booking.price_paise / 100)} each)</dt><dd>{money.format(booking.price_paise * booking.quantity / 100)}</dd></div>
        <div><dt>{booking.fulfillment_kind === "delivery" ? "Delivery" : "Pickup"} charge</dt><dd>{money.format(fee / 100)}</dd></div>
        <div><dt>Total</dt><dd><strong>{money.format(bill.amount / 100)}</strong></dd></div>
        <div><dt>Fulfillment</dt><dd>{fulfillmentLabels[booking.fulfillment_kind]}</dd></div>
        <div><dt>Payment status</dt><dd>{bill.amount === 0 ? "No payment required" : paymentStatus(payment, booking.status, Boolean(attempt))}</dd></div>
      </dl>
      {payment && <section>
        <h2>Payment receipt</h2>
        <dl className="checkout-lines">
          <div><dt>Method</dt><dd>{payment.method === "cash" ? "Cash received" : payment.method === "online" ? "Razorpay Checkout" : payment.method === "qr" ? "UPI QR" : "Test payment"}</dd></div>
          <div><dt>Amount received</dt><dd>{money.format(payment.amount / 100)}</dd></div>
          <div><dt>Received at</dt><dd>{pickupDate.format(new Date(payment.received_at))} IST</dd></div>
          <div><dt>Payment reference</dt><dd>{payment.reference ?? payment.id}</dd></div>
          {payment.refund_reference && <div><dt>Refund reference</dt><dd>{payment.refund_reference}</dd></div>}
        </dl>
      </section>}
    </article>
    <PrintButton />
  </main>;
}
