export const onlineMinimumPaise = 100;

export function checkoutAmounts(price: number, quantity: number, option: { kind: string; fee: number }) {
  const subtotal = price * quantity;
  const fee = option.fee * (option.kind === "legacy" ? quantity : 1);
  return { subtotal, fee, total: subtotal + fee };
}

export function checkoutPayments(total: number, online: boolean, cash: boolean, qr: boolean) {
  const methods: string[] = [];
  if (cash && total > 0) methods.push("cash");
  if (online && total >= onlineMinimumPaise) methods.push("online_now", "online_later");
  if (qr && total > 0) methods.push("upi");
  return methods;
}
