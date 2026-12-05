"use client";

export function PrintButton() {
  return <button className="secondary-button bill-no-print" onClick={() => window.print()}>Print or save as PDF</button>;
}
