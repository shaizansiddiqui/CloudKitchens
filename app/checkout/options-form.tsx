"use client";

import { useState } from "react";
import { fulfillmentLabels, type MealOption, type SavedAddress } from "../fulfillment/data";
import { checkoutAmounts, checkoutPayments } from "../payments/amount";
import { SubmitButton } from "../submit-button";

const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });
const windowFormat = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" });

export function CheckoutOptions({ options, addresses, quantity, price, online, qr, cash, preferred, action }: {
  options: MealOption[]; addresses: SavedAddress[]; quantity: number; price: number;
  online: boolean; qr: boolean; cash: boolean; preferred?: string; action?: (data: FormData) => Promise<void>;
}) {
  const [kind, setKind] = useState(options.find(option => option.kind === preferred)?.kind ?? options[0]?.kind);
  const [saved, setSaved] = useState("");
  const [pin, setPin] = useState("");
  const option = options.find(item => item.kind === kind);
  if (!option) return <p role="status">This meal has no available fulfillment windows.</p>;
  const delivery = kind === "delivery";
  const pickupOptions = options.filter(item => item.kind !== "delivery");
  const matchingAddresses = addresses.filter(address => address.postal_code && option.areas?.split(", ").includes(address.postal_code));
  const eligible = !delivery || Boolean(saved ? matchingAddresses.some(address => address.id === saved) : option.areas?.split(", ").includes(pin));
  const { subtotal, fee, total } = checkoutAmounts(price, quantity, option);
  return <form action={action}>
    <fieldset><legend>How would you like to receive your meal?</legend>
      {pickupOptions.length > 0 && <label className="inline-check"><input type="radio" name="service" value="pickup"
        checked={!delivery} onChange={() => setKind(pickupOptions[0].kind)} /> Pickup</label>}
      {options.some(item => item.kind === "delivery") && <label className="inline-check"><input type="radio" name="service" value="delivery"
        checked={delivery} onChange={() => setKind("delivery")} /> Home delivery</label>}
    </fieldset>
    <input type="hidden" name="fulfillment" value={option.kind} />
    {!delivery && pickupOptions.length > 1 && <label>Pickup location<select value={kind} onChange={event => {
      const selection = pickupOptions.find(item => item.kind === event.target.value);
      if (selection) setKind(selection.kind);
    }}>{pickupOptions.map(item => <option key={item.kind} value={item.kind}>{fulfillmentLabels[item.kind]} · {item.label}</option>)}</select></label>}
    <div className="pickup-ticket">
      <p><strong>{fulfillmentLabels[option.kind]}</strong>{!delivery && ` · ${option.label}`}</p>
      <p>{windowFormat.formatRange(new Date(option.starts_at), new Date(option.ends_at))} IST</p>
      {option.address && <p>{option.address}</p>}
      {option.instructions && <p>{option.instructions}</p>}
      {kind === "residential" && !option.address && <p>The exact address appears after confirmation.</p>}
    </div>
    {delivery && action && <fieldset>
      <legend>Delivery address</legend>
      {matchingAddresses.length > 0 && <label>Use a saved address<select name="saved_address" value={saved} onChange={event => setSaved(event.target.value)}>
        <option value="">Enter a new address</option>
        {matchingAddresses.map(address => <option key={address.id} value={address.id}>{address.label} · {address.postal_code}</option>)}
      </select></label>}
      {!saved && <>
        <label>Street address and landmark<textarea name="new_address" required maxLength={300} /></label>
        <label>Delivery PIN code<input name="postal_code" required inputMode="numeric" maxLength={6} pattern="[1-9][0-9]{5}"
          value={pin} onChange={event => setPin(event.target.value)} aria-describedby="delivery-area" /></label>
        <p id="delivery-area">Supported PIN codes {option.areas}</p>
        {pin.length === 6 && !eligible && <p role="status">This kitchen cannot deliver to that PIN code.</p>}
      </>}
    </fieldset>}
    <dl className="checkout-lines" aria-live="polite">
      <div><dt>Meal subtotal ({quantity} × {money.format(price / 100)})</dt><dd>{money.format(subtotal / 100)}</dd></div>
      <div><dt>{delivery ? "Delivery" : "Pickup"} charge</dt><dd>{money.format(fee / 100)}</dd></div>
      <div><dt>Total</dt><dd><strong>{money.format(total / 100)}</strong></dd></div>
    </dl>
    {action && <BookingFields total={total} online={online} cash={cash} qr={qr} delivery={delivery} eligible={eligible} />}
  </form>;
}

export function BookingFields({ total, online, cash, qr, delivery = false, eligible = true, submitLabel = "Request preorder" }: {
  total: number; online: boolean; cash: boolean; qr: boolean; delivery?: boolean; eligible?: boolean; submitLabel?: string;
}) {
  const [selectedPayment, setPayment] = useState<string>();
  const paymentOptions = checkoutPayments(total, online, cash, qr);
  const labels: Record<string, string> = {
    cash: delivery ? "Cash on delivery" : "Cash on pickup",
    online_now: "Pay online now with Razorpay",
    online_later: "Pay online later from My bookings",
    upi: delivery ? "Pay by UPI on delivery" : "Pay by UPI at pickup",
  };
  const payment = selectedPayment && paymentOptions.includes(selectedPayment) ? selectedPayment
    : paymentOptions.includes("cash") ? "cash" : paymentOptions.includes("online_later") ? "online_later" : paymentOptions[0];
  if (total > 0 && !paymentOptions.length) {
    return <p className="notice" role="status">Payment is unavailable for this meal. Try again later or choose another meal.</p>;
  }
  return <>
    {paymentOptions.length > 0 && <fieldset><legend>Payment method</legend>
      {paymentOptions.map(value => <label className="inline-check" key={value}>
        <input type="radio" name="payment" value={value} checked={payment === value} onChange={() => setPayment(value)} />
        {labels[value]}
      </label>)}
      {payment === "online_now" && <p>We’ll reserve your servings before opening Razorpay. The kitchen still needs to confirm your booking.</p>}
    </fieldset>}
    <label>{delivery ? "Recipient name" : "Pickup name"}<input name="handoff_name" required maxLength={100} autoComplete="name" /></label>
    <SubmitButton disabled={!eligible}>{payment === "online_now" ? "Reserve servings and pay" : submitLabel}</SubmitButton>
  </>;
}
