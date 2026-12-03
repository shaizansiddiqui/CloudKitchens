"use client";

import { Fragment, type ReactNode } from "react";
import { useCustomerLocation } from "./customer-location";
import { pickupAreaDistance } from "./pickup-areas";

type KitchenCard = {
  id: string;
  locality: string;
  content: ReactNode;
};

export function NearbyKitchens({
  cards, className, limit,
}: { cards: KitchenCard[]; className: string; limit?: number }) {
  const { location, refresh } = useCustomerLocation();
  const ranked = cards.map(card => ({
    ...card,
    distance: location.status === "ready" ? pickupAreaDistance(location.coordinates, card.locality) : Infinity,
  })).sort((first, second) => first.distance - second.distance || 0);
  const nearest = ranked[0]?.distance ?? Infinity;
  const message = {
    locating: "Checking your location to find nearby kitchens…",
    unavailable: "Your location is unavailable. Showing kitchens around AMU.",
    denied: "Location access is off. Showing kitchens around AMU.",
    unsupported: "This browser session cannot access your location. Showing kitchens around AMU.",
    ready: nearest <= 5
      ? "Kitchens are ordered by distance to their pickup areas."
      : "Showing available kitchens around AMU.",
  }[location.status];

  return <>
    <div className="kitchen-location">
      <p role="status">{message}</p>
      {(location.status === "unavailable" || location.status === "ready") &&
        <button className="secondary-button" type="button" onClick={refresh}>Refresh location</button>}
    </div>
    <div className={className}>
      {ranked.slice(0, limit).map(card => <Fragment key={card.id}>{card.content}</Fragment>)}
    </div>
  </>;
}
