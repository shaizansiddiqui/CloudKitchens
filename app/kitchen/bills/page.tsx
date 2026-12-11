import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { catalogueAccess, money, pickupDate, supabase } from "../../catalogue/data";
import { isOfferId } from "../../meals/data";
import type { Bill } from "../../payments/data";

export default async function KitchenBills({ searchParams }: { searchParams: Promise<{ kitchen?: string }> }) {
  const { kitchen } = await searchParams;
  if (!kitchen || !isOfferId(kitchen)) notFound();
  const access = await catalogueAccess();
  if (!access) redirect("/sign-in?next=" + encodeURIComponent(`/kitchen/bills?kitchen=${kitchen}`));
  if (!access.admin && !access.kitchens.includes(kitchen)) notFound();
  const bills = await supabase<Bill[]>(
    `/rest/v1/booking_bills?select=*,booking:bookings!inner(kitchen_id)&booking.kitchen_id=eq.${kitchen}&order=number.desc&limit=100`, access.token,
  ).catch(() => null);
  return <main className="narrow-page">
    <nav><Link href="/kitchen">Kitchen order queue</Link></nav>
    <h1>Kitchen bills</h1>
    {bills === null ? <p className="notice notice-error" role="alert">Kitchen bills couldn’t load.</p>
      : bills.length === 0 && <p>No bills yet.</p>}
    <ul>{bills?.map(bill => <li key={bill.booking_id}>
      <Link href={`/bookings/${bill.booking_id}/bill`}>HF-{bill.number} · {bill.item_name}</Link>
      <p>{pickupDate.format(new Date(bill.created_at))} IST · {money.format(bill.amount / 100)}</p>
    </li>)}</ul>
  </main>;
}
