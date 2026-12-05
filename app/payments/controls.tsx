"use client";

import Image from "next/image";
import Script from "next/script";
import { useRouter } from "next/navigation";
import { useEffect, useEffectEvent, useRef, useState, useTransition } from "react";
import { confirmCashRefund, confirmCheckout, receiveCash, sendRefund, simulateQrPayment, startPayment } from "./actions";

type Checkout = {
  new(options: {
    key: string; amount: number; currency: string; order_id: string; name: string; timeout: number;
    handler: (result: { razorpay_payment_id: string; razorpay_order_id: string; razorpay_signature: string }) => void;
    modal: { ondismiss: () => void };
  }): { open: () => void; on: (event: "payment.failed", handler: () => void) => void };
};
type Qr = { id: string; image: string | null; expiresAt: string; amount: number; test: boolean };
const amountFormat = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });
const expiryFormat = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit" });

export function PaymentRefresh({ active }: { active: boolean }) {
  const router = useRouter();
  useEffect(() => {
    if (!active) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, 5000);
    return () => window.clearInterval(timer);
  }, [active, router]);
  return null;
}

export function OnlinePayment({ booking, first, testMode }: { booking: string; first: boolean; testMode: boolean }) {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [message, setMessage] = useState("");
  const [opened, setOpened] = useState(false);
  const [pending, run] = useTransition();
  const triedAutomaticOpen = useRef(false);
  const openCheckout = () => run(async () => {
    setMessage("");
    const result = await startPayment(booking, "online");
    if (result.error || !result.checkout) {
      setMessage(result.error ?? "Checkout is unavailable.");
      router.refresh();
      return;
    }
    const Razorpay = (window as Window & { Razorpay?: Checkout }).Razorpay;
    if (!Razorpay) return setMessage("Razorpay Checkout is still loading.");
    const { orderId, key, amount, currency, timeout } = result.checkout;
    const checkout = new Razorpay({
      key, amount, currency, order_id: orderId, name: "Homefin", timeout,
      modal: { ondismiss: () => {
        setOpened(false);
        setMessage(current => current || "Checkout closed. You can retry on this booking.");
        router.refresh();
      } },
      handler: ({ razorpay_payment_id, razorpay_order_id, razorpay_signature }) => {
        setOpened(false);
        setMessage("Payment pending verification");
        void confirmCheckout(booking, razorpay_payment_id, razorpay_order_id, razorpay_signature).then(result => {
          if (result.error) setMessage(result.error);
          router.refresh();
        });
      },
    });
    checkout.on("payment.failed", () => setMessage("Payment failed. You can retry on this booking."));
    try {
      checkout.open();
      setOpened(true);
    } catch {
      setMessage("Checkout could not open. You can retry on this booking.");
    }
  });
  const openFirstCheckout = useEffectEvent(openCheckout);
  useEffect(() => {
    if (first && ready && !triedAutomaticOpen.current) {
      triedAutomaticOpen.current = true;
      const url = new URL(window.location.href);
      url.searchParams.delete("pay");
      window.history.replaceState(null, "", url);
      openFirstCheckout();
    }
  }, [first, ready]);
  return <>
    <Script src="https://checkout.razorpay.com/v1/checkout.js" onReady={() => setReady(true)}
      onError={() => setMessage("Razorpay Checkout could not load. Reload this page to retry.")} />
    {first && <p>Your servings are reserved for this booking.</p>}
    {testMode && <p className="notice">Razorpay Test Mode. Use a Razorpay test payment method. Scanning the Checkout QR with a UPI app requires Live Mode.</p>}
    <button disabled={!ready || pending || opened} onClick={openCheckout}>{pending ? "Opening Razorpay…" : "Pay now"}</button>
    <p role="status">{message}</p>
  </>;
}

export function CollectPayment({ booking, amount, showQr, showCash, activeQr }: {
  booking: string; amount: number; showQr: boolean; showCash: boolean;
  activeQr: { id: string; expiresAt: string; expired: boolean } | null;
}) {
  const router = useRouter();
  const [qr, setQr] = useState<Qr | null>(null);
  const [expiredId, setExpiredId] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [pending, run] = useTransition();
  const visibleQr = qr?.id === activeQr?.id ? qr : null;
  const expired = Boolean(activeQr && (activeQr.expired || activeQr.id === expiredId));
  const activeId = activeQr?.id;
  const deadline = activeQr?.expiresAt;
  useEffect(() => {
    if (!activeId || !deadline || expired) return;
    const timer = window.setTimeout(() => setExpiredId(activeId), Math.max(0, Date.parse(deadline) - Date.now()));
    return () => window.clearTimeout(timer);
  }, [activeId, deadline, expired]);
  return <>
    <div className="booking-actions">
      {showQr && <button disabled={pending} onClick={() => run(async () => {
        const result = await startPayment(booking, "qr", expired);
        setMessage(result.error ?? "");
        if (result.qr) setQr(result.qr);
        router.refresh();
      })}>{expired ? "Replace expired QR" : "Show UPI QR"}</button>}
    </div>
    {expired && !visibleQr && <p role="status">QR expired</p>}
    {visibleQr && <div className="pickup-ticket">
      <p><strong>{visibleQr.test ? "Test payment" : "Scan with a UPI app"} · {amountFormat.format(visibleQr.amount / 100)}</strong></p>
      <p>{expired ? "QR expired" : `Expires at ${expiryFormat.format(new Date(visibleQr.expiresAt))} IST`}</p>
      {!expired && (visibleQr.test ? <Image src="/test-payment-visibleQr.svg" unoptimized width={288} height={288} alt="Simulated QR for Homefin test payment" />
        : visibleQr.image && <Image src={visibleQr.image} unoptimized width={288} height={288} alt="Order-specific UPI payment QR code" />)}
      {visibleQr.test && !expired && <button disabled={pending} onClick={() => run(async () => {
        if (!await simulateQrPayment(booking)) setMessage("This test QR can no longer be paid.");
        router.refresh();
      })}>Simulate verified QR payment</button>}
    </div>}
    {showCash && <details>
      <summary>Record cash received</summary>
      <p>Confirm after counting {amountFormat.format(amount / 100)} in cash from the student.</p>
      <button disabled={pending} onClick={() => run(async () => {
        setMessage(await receiveCash(booking, amount) ?? "Cash received.");
        router.refresh();
      })}>Confirm cash received</button>
    </details>}
    <p role="status">{message}</p>
  </>;
}

export function RefundPayment({ booking, payment, label, cash = false }: { booking: string; payment: string; label: string; cash?: boolean }) {
  const router = useRouter();
  const [pending, run] = useTransition();
  const [message, setMessage] = useState("");
  return <>
    <button disabled={pending} onClick={() => run(async () => {
      const error = await (cash ? confirmCashRefund(booking, payment) : sendRefund(booking, payment));
      setMessage(error ?? "Refund status updated.");
      router.refresh();
    })}>{pending ? "Checking refund…" : label}</button>
    <p role="status">{message}</p>
  </>;
}
