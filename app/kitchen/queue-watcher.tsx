"use client";

import { newRequests } from "./queue";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore, useTransition } from "react";

const checkTime = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", second: "2-digit",
});

const interval = 15 * 1_000;
const soundKey = "homefin_queue_sound";
const soundEvent = "homefin-queue-sound";

function useSoundEnabled() {
  return useSyncExternalStore(
    (callback) => {
      const notify = () => callback();
      window.addEventListener("storage", notify);
      window.addEventListener(soundEvent, notify);
      return () => {
        window.removeEventListener("storage", notify);
        window.removeEventListener(soundEvent, notify);
      };
    },
    () => localStorage.getItem(soundKey) === "on",
    () => false,
  );
}

function playBeep() {
  try {
    const Audio = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Audio) return;
    const ctx = new Audio();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.frequency.value = 880;
    gain.gain.value = 0.04;
    osc.start();
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.25);
    osc.stop(ctx.currentTime + 0.25);
    osc.onended = () => { void ctx.close(); };
  } catch {
    // Sound is best-effort; the visual alert still updates.
  }
}

function notify(waiting: number) {
  try {
    if ("Notification" in window && Notification.permission === "granted") {
      new Notification("New Homefin order request", {
        body: `${waiting} request${waiting === 1 ? "" : "s"} waiting for response.`,
        tag: "homefin-queue",
      });
    }
  } catch {
    // Browser notifications are optional.
  }
}

export function QueueWatcher({ renderedAt, waitingIds }: { renderedAt: number | null; waitingIds: string[] }) {
  const waiting = waitingIds.length;
  const router = useRouter();
  const [pending, refresh] = useTransition();
  const [online, setOnline] = useState(true);
  const [staleAt, setStaleAt] = useState<number>();
  const stale = renderedAt !== null && staleAt === renderedAt;
  const sound = useSoundEnabled();

  useEffect(() => {
    if (renderedAt === null) return;
    // Use elapsed client time so a device clock offset cannot trigger a false warning.
    const timeout = window.setTimeout(() => setStaleAt(renderedAt), 2 * interval + 5000);
    return () => window.clearTimeout(timeout);
  }, [renderedAt]);
  const seen = useRef(waitingIds);

  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  useEffect(() => {
    if (!online) return;
    const editing = () => {
      const element = document.activeElement;
      return element instanceof HTMLElement
        && ["INPUT", "TEXTAREA", "SELECT"].includes(element.tagName);
    };
    const check = () => {
      if (document.visibilityState === "visible" && !editing()) refresh(() => router.refresh());
    };
    const timer = window.setInterval(check, interval);
    window.addEventListener("focus", check);
    document.addEventListener("visibilitychange", check);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", check);
      document.removeEventListener("visibilitychange", check);
    };
  }, [online, refresh, router]);

  useEffect(() => {
    if (waiting <= 0) return;
    const apply = () => {
      const next = `(${waiting}) ${document.title.replace(/^\(\d+\) /, "")}`;
      if (document.title !== next) document.title = next;
    };
    apply();
    const observer = new MutationObserver(apply);
    observer.observe(document.head, { childList: true, subtree: true, characterData: true });
    return () => {
      observer.disconnect();
      document.title = document.title.replace(/^\(\d+\) /, "");
    };
  }, [waiting, renderedAt]);

  const [previous, setPrevious] = useState(waitingIds);
  const [arrivals, setArrivals] = useState<string[]>([]);
  if (previous !== waitingIds) {
    const added = newRequests(previous, waitingIds);
    setPrevious(waitingIds);
    setArrivals(added.length ? added : arrivals.filter(id => waitingIds.includes(id)));
  }

  useEffect(() => {
    const added = newRequests(seen.current, waitingIds);
    seen.current = waitingIds;
    if (added.length) {
      if (localStorage.getItem(soundKey) === "on") playBeep();
      notify(waiting);
    }
  }, [waitingIds, waiting]);

  async function toggleSound() {
    const next = localStorage.getItem(soundKey) !== "on";
    localStorage.setItem(soundKey, next ? "on" : "off");
    window.dispatchEvent(new Event(soundEvent));
    if (next) {
      playBeep();
      if ("Notification" in window && Notification.permission === "default") {
        try { await Notification.requestPermission(); } catch { /* optional */ }
      }
    }
  }

  return <div className="queue-watcher" role="status" aria-live="polite">
    <div className="queue-watcher-row">
      <span>{!online ? "You are offline. The queue refreshes when the connection returns."
        : renderedAt === null ? "Queue unavailable. Retrying every 15 seconds."
          : pending ? "Checking for new orders…"
            : `Last checked ${checkTime.format(renderedAt)} IST · Auto-refresh every 15s`}</span>
      <div className="queue-watcher-actions">
        <button className="secondary-button" type="button" onClick={() => { void toggleSound(); }}
          aria-pressed={sound}>
          {sound ? "Sound alerts on" : "Enable sound alerts"}
        </button>
        <button className="secondary-button" type="button" disabled={pending || !online}
          onClick={() => refresh(() => router.refresh())}>
          {pending ? "Refreshing…" : "Refresh queue"}
        </button>
      </div>
    </div>
    {online && stale && <p className="notice notice-warning" role="alert">
      The queue may be out of date. Refresh to check for new orders before the response deadline.
    </p>}
    {arrivals.length > 0 && <p key={arrivals.join(",")} className="notice notice-warning queue-alert" role="alert">
      <strong>{arrivals.length} new order request{arrivals.length === 1 ? "" : "s"} received.</strong> Review the queue before the response deadline.
    </p>}
  </div>;
}
