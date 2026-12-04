"use client";

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { Coordinates } from "./pickup-areas";

type LocationResult =
  | { status: "locating" | "unavailable" | "denied" | "unsupported" }
  | { status: "ready"; coordinates: Coordinates };

const LocationContext = createContext<{
  location: LocationResult;
  refresh: () => void;
} | null>(null);

export function getCurrentLocation(): Promise<LocationResult> {
  if (!window.isSecureContext || !navigator.geolocation) {
    return Promise.resolve({ status: "unsupported" });
  }

  return new Promise(resolve => {
    navigator.geolocation.getCurrentPosition(
      ({ coords: { latitude, longitude } }) => resolve({
        status: "ready", coordinates: { latitude, longitude },
      }),
      (error) => resolve({ status: error.code === 1 ? "denied" : "unavailable" }),
      { maximumAge: 0, timeout: 8000, enableHighAccuracy: false },
    );
  });
}

export function CustomerLocationProvider({ children }: { children: ReactNode }) {
  const [location, setLocation] = useState<LocationResult>({ status: "locating" });
  const [requestNumber, setRequestNumber] = useState(0);
  const request = useRef<{ number: number; result: Promise<LocationResult> } | null>(null);

  useEffect(() => {
    let active = true;
    if (request.current?.number !== requestNumber) {
      request.current = { number: requestNumber, result: getCurrentLocation() };
    }
    void request.current.result.then(result => {
      if (active) setLocation(result);
    }, () => {
      if (active) setLocation({ status: "unavailable" });
    });
    return () => { active = false; };
  }, [requestNumber]);

  function refresh() {
    setLocation({ status: "locating" });
    setRequestNumber(number => number + 1);
  }

  return <LocationContext.Provider value={{ location, refresh }}>{children}</LocationContext.Provider>;
}

export function useCustomerLocation() {
  const context = useContext(LocationContext);
  if (!context) throw new Error("Missing customer location provider");
  return context;
}
