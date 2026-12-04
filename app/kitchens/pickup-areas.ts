export type Coordinates = { latitude: number; longitude: number };

// Public landmarks used as approximate pickup-area centers.
const areas = [
  { name: "Dodhpur", center: { latitude: 27.90565, longitude: 78.08714 } },
  { name: "Sir Syed Nagar", center: { latitude: 27.91339, longitude: 78.08567 } },
];
const areaCenters = new Map(areas.map(({ name, center }) => [name.toLowerCase(), center]));

const radians = (degrees: number) => degrees * Math.PI / 180;

export function pickupAreaDistance(location: Coordinates, locality: string) {
  const center = areaCenters.get(locality.trim().toLowerCase());
  if (!center) return Infinity;

  const latitudeDelta = radians(center.latitude - location.latitude);
  const longitudeDelta = radians(center.longitude - location.longitude);
  const haversine = Math.sin(latitudeDelta / 2) ** 2
    + Math.cos(radians(location.latitude)) * Math.cos(radians(center.latitude))
    * Math.sin(longitudeDelta / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(Math.min(1, haversine)));
}

export function nearbyPickupArea(location: Coordinates) {
  let closest: string | undefined;
  let distance = 1;
  for (const { name } of areas) {
    const candidate = pickupAreaDistance(location, name);
    if (candidate < distance) {
      closest = name;
      distance = candidate;
    }
  }
  return closest;
}
