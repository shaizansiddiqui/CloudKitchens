"use client";

import Link from "next/link";
import { useState } from "react";
import { InterfaceIcon } from "./interface-icon";
import { getCurrentLocation } from "./kitchens/customer-location";
import { nearbyPickupArea } from "./kitchens/pickup-areas";

export function HeroLocation() {
  const [label, setLabel] = useState("AMU campus, Aligarh");
  const [locating, setLocating] = useState(false);
  const [checked, setChecked] = useState(false);
  const [nearbyArea, setNearbyArea] = useState<string>();

  async function locate() {
    setLocating(true);
    setNearbyArea(undefined);
    setLabel("Checking your location…");
    try {
      const result = await getCurrentLocation();
      if (result.status === "ready") {
        const area = nearbyPickupArea(result.coordinates);
        setNearbyArea(area);
        setLabel(area ? `Near ${area}, Aligarh` : "No known pickup area nearby");
      } else if (result.status === "denied") {
        setLabel("Location access is off");
      } else {
        setLabel("Current location unavailable");
      }
    } catch {
      setLabel("Current location unavailable");
    } finally {
      setChecked(true);
      setLocating(false);
    }
  }

  return (
    <div className="campus-hero-place">
      <InterfaceIcon name="pin" />
      <span role="status">{label}</span>
      <button type="button" onClick={locate} disabled={locating}>
        {checked ? "Refresh location" : "Use my location"}
      </button>
      {nearbyArea && <Link href={`/explore?${new URLSearchParams({ locality: nearbyArea })}`}>
        Browse meals near {nearbyArea}
      </Link>}
    </div>
  );
}
