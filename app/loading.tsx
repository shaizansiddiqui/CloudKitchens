import { brand } from "./marketplace";

export default function Loading() {
  return <main aria-busy="true"><p role="status">Loading {brand.name}…</p></main>;
}
