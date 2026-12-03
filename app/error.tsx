"use client";

import Link from "next/link";
import { brand } from "./marketplace";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return <main>
    <h1>Something went wrong</h1>
    <p role="alert">{brand.name} could not load this page. Try again in a moment.</p>
    <p className="booking-actions"><button onClick={reset}>Try again</button><Link href="/explore">Browse dinners</Link></p>
  </main>;
}
