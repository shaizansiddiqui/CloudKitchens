"use client";

import { recordKitchenContact } from "../../market-actions";

export function ContactLinks({ kitchenId, phone, whatsapp }: { kitchenId: string; phone: string; whatsapp: boolean }) {
  return <div className="hero-actions">
    <a href={`tel:+${phone}`} onClick={() => { void recordKitchenContact(kitchenId, "phone"); }}>Call kitchen</a>
    {whatsapp && <a href={`https://wa.me/${phone}`} target="_blank" rel="noreferrer" onClick={() => { void recordKitchenContact(kitchenId, "whatsapp"); }}>Contact on WhatsApp</a>}
  </div>;
}
