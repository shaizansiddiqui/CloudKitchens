const id = "[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}";
const internalRoute = new RegExp(
  "^/(?:|catalogue|explore|profile|favourites|partner|cart|checkout|kitchen/plans|admin/partners|admin/pilot|admin/meals|bookings(?:/" + id + "(?:/bill)?)?|(?:meals|offers)/" + id
  + "|kitchen/fulfillment/" + id + "|kitchen/bills[?]kitchen=" + id
  + "|kitchen/meals(?:/new|/" + id + "/edit)?"
  + "|kitchen(?:/offers(?:/new|/" + id + "/edit)?)?|admin(?:/offers(?:/" + id + ")?)?)$",
  "i",
);

export function authDestination(value: unknown, fallback = "/bookings") {
  return typeof value === "string" && internalRoute.test(value) ? value : fallback;
}

export function accountUrl(mode: string, next: string) {
  if (mode === "signin" || mode === "signup") {
    return (mode === "signin" ? "/sign-in?" : "/sign-up?") + new URLSearchParams({ next });
  }
  return "/auth?" + new URLSearchParams({ mode, next });
}


export function kitchenDestination(destination: string) {
  return destination === "/partner" || destination === "/catalogue"
    || destination === "/kitchen" || destination.startsWith("/kitchen/");
}
