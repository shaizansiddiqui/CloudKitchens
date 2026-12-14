export function cartQuantity(raw: string | undefined) {
  return raw && /^(?:[1-9]|1[0-9]|20)$/.test(raw) ? Number(raw) : null;
}
