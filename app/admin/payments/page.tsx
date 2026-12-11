import Link from "next/link";
import { Workspace } from "../../catalogue/workspace";
import { catalogueAccess, money, supabase } from "../../catalogue/data";
import { RefundPayment } from "../../payments/controls";
import { paymentSelect, paymentStatus, type Bill, type Payment } from "../../payments/data";

type BillCase = Bill & { booking: { status: string }; payments: Payment[] };

export default async function PaymentsAdmin({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const access = await catalogueAccess();
  const { page } = await searchParams;
  const index = Math.min(10000, Math.max(0, Number.parseInt(page ?? "0", 10) || 0));
  const bills = access?.admin ? await supabase<BillCase[]>(
    `/rest/v1/booking_bills?select=*,booking:bookings!inner(status),payments:booking_payments(${paymentSelect})&order=number.desc&offset=${index * 50}&limit=50`,
    access.token,
  ).catch(() => null) : [];
  return <Workspace admin title="Bills and payments">
    {!access?.admin ? <p>Marketplace admin access is required.</p>
      : bills === null ? <p className="notice notice-error" role="alert">Bills and payments couldn’t load.</p> : <>
      {!bills.length && <p>No bills on this page.</p>}
      <div className="cards">{bills.map(bill => {
        const primary = bill.payments.find(payment => !payment.duplicate);
        return <article key={bill.booking_id} className="card">
          <h2><Link href={`/bookings/${bill.booking_id}/bill`}>HF-{bill.number} · {bill.item_name}</Link></h2>
          <p>{bill.kitchen_name} · {money.format(bill.amount / 100)} · {bill.amount === 0 ? "No payment required" : paymentStatus(primary, bill.booking.status)}</p>
          {bill.payments.map(payment => <div key={payment.id}>
            <p>{payment.method === "cash" ? "Cash received" : payment.method === "online" ? "Razorpay Checkout" : payment.method === "test_qr" ? "Test payment" : "UPI QR"} · {money.format(payment.amount / 100)}
              {payment.duplicate && " · Duplicate payment"}{payment.refund_status && ` · Refund ${payment.refund_status}`}</p>
            {payment.refund_status && payment.refund_status !== "processed" && (payment.method === "cash"
              ? <details><summary>Record cash return</summary>
                <p>Confirm the kitchen has returned the full amount to the student before recording this refund.</p>
                <RefundPayment booking={bill.booking_id} payment={payment.id} label="Confirm cash returned" cash />
              </details>
              : <RefundPayment booking={bill.booking_id} payment={payment.id}
                label={payment.refund_reference ? "Check refund status" : "Issue refund"} />)}
          </div>)}
        </article>;
      })}</div>
      <nav className="booking-actions" aria-label="Bill pages">
        {index > 0 && <Link href={`?page=${index - 1}`}>Newer bills</Link>}
        {bills.length === 50 && <Link href={`?page=${index + 1}`}>Older bills</Link>}
      </nav>
    </>}
  </Workspace>;
}
