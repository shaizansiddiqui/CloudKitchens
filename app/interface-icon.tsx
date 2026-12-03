import type { ReactNode } from "react";

const paths = {
  arrow: <path d="M4 12h15m-6-6 6 6-6 6" />,
  home: <><path d="m3 10 9-7 9 7v10H3z" /><path d="M9 20v-6h6v6" /></>,
  search: <><circle cx="10.5" cy="10.5" r="6" /><path d="m15 15 5 5" /></>,
  orders: <><path d="M5 3h14v18l-3-2-4 2-4-2-3 2zM8 8h8M8 12h8" /></>,
  heart: <path d="M20.8 8.6c0 4.4-8.8 9.4-8.8 9.4s-8.8-5-8.8-9.4a4.6 4.6 0 0 1 8.8-1.9 4.6 4.6 0 0 1 8.8 1.9Z" />,
  profile: <><circle cx="12" cy="8" r="3.5" /><path d="M5 21v-2a7 7 0 0 1 14 0v2" /></>,
  bag: <><path d="M5 8h14l1 13H4zM9 9V6a3 3 0 0 1 6 0v3" /></>,
  pin: <><path d="M19 10c0 5-7 11-7 11s-7-6-7-11a7 7 0 1 1 14 0Z" /><circle cx="12" cy="10" r="2" /></>,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  wallet: <><rect x="3" y="6" width="18" height="13" rx="2" /><path d="M3 7l13-3M21 11h-5v4h5" /></>,
  kitchen: <><path d="M4 11v9h16v-9M3 11l2-6h14l2 6M9 20v-5h6v5M3 11h18" /></>,
  tiffin: <><rect x="4" y="6" width="16" height="13" rx="3" /><path d="M4 12h16M9 6V4h6v2" /></>,
} satisfies Record<string, ReactNode>;

export function InterfaceIcon({ name }: { name: keyof typeof paths }) {
  return <svg aria-hidden="true" focusable="false" className="interface-icon" viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">{paths[name]}</svg>;
}
