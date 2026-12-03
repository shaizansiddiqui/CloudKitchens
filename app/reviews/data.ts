export type Ratings = { taste: number; portion: number; value: number };
export type Review = Ratings & { id: string; comment: string | null; created_at: string };

export const ratingFields = [
  { key: "taste", label: "Taste" },
  { key: "portion", label: "Portion" },
  { key: "value", label: "Value" },
] as const;

export const reviewSelect = "id,taste,portion,value,comment,created_at";
