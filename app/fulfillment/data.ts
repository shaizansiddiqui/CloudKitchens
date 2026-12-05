export const fulfillmentLabels = {
  legacy: "Counter pickup",
  counter: "Counter pickup",
  residential: "Kitchen address pickup",
  delivery: "Home delivery",
};

export type FulfillmentKind = keyof typeof fulfillmentLabels;
export type ConfiguredKind = Exclude<FulfillmentKind, "legacy">;
export const configuredKinds = ["counter", "residential", "delivery"] as const;

export type KitchenOption = {
  kind: ConfiguredKind;
  label: string;
  fee: number;
  start: string;
  end: string;
  instructions?: string;
  address?: string;
  publish?: boolean;
  areas?: string;
};

export type MealOption = {
  kind: FulfillmentKind;
  label: string;
  fee: number;
  starts_at: string;
  ends_at: string;
  instructions: string | null;
  address: string | null;
  areas: string | null;
  version: string | null;
};

export type SavedAddress = { id: string; label: string; postal_code: string | null };

export function readFulfillment(form: FormData): KitchenOption[] {
  const read = (name: string) => String(form.get(name) ?? "").trim();
  return configuredKinds.filter(kind => form.has(kind)).map(kind => ({
    kind,
    label: kind === "delivery" ? fulfillmentLabels.delivery : read(kind + "_label"),
    start: read(kind + "_start"),
    end: read(kind + "_end"),
    fee: Math.round(Number(read(kind + "_fee")) * 100),
    instructions: read(kind + "_instructions"),
    ...(kind === "residential" ? { address: read(kind + "_address"), publish: form.has(kind + "_publish") } : {}),
    ...(kind === "delivery" ? { areas: read(kind + "_areas").split(",").map(pin => pin.trim()).join(", ") } : {}),
  }));
}

