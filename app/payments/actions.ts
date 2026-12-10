"use server";

import { revalidatePath } from "next/cache";
import { catalogueAccess, supabase } from "../catalogue/data";
import { isOfferId } from "../meals/data";
import { cashCollectionEnabled, type Attempt, type Payment, type PaymentPermission, userRpc } from "./data";
import { paymentFlags } from "./flags";
import { onlineMinimumPaise } from "./amount";
import { verifyCheckout } from "./provider.mjs";
import {
  activeAttempt, applyRefund, closeQr, createProviderAttempt, latestCheckoutOrder, paymentRpc, qrImage, razorpay, RazorpayRequestError,
  settlePayment, updateAttempt, type ProviderPayment, type ProviderRefund,
} from "./server";

async function paymentAccess(booking: string) {
  if (!isOfferId(booking)) return null;
  const access = await catalogueAccess();
  if (!access) return null;
  const permissions = await userRpc<PaymentPermission | null>("payment_permissions", access.token, { target_booking: booking });
  return permissions && { access, permissions };
}

export async function startPayment(booking: string, method: "online" | "qr", replace = false) {
  try {
    const session = await paymentAccess(booking);
    const flags = paymentFlags();
    if (!session || (method === "online" ? !session.permissions.student : !session.permissions.staff)) {
      return { error: "Sign in with the account authorized to pay this bill." };
    }
    if (method === "online" ? !flags.online : method !== "qr" || !(flags.qr || flags.testQr)) {
      return { error: "This payment option is unavailable." };
    }
    if (method === "online") {
      const [bill] = await supabase<{ amount: number }[]>(
        `/rest/v1/booking_bills?select=amount&booking_id=eq.${booking}`, session.access.token,
      );
      if (!bill || !Number.isSafeInteger(bill.amount) || bill.amount < onlineMinimumPaise) {
        return { error: "Online Checkout requires an amount of at least ₹1.00." };
      }
    }
    const channel = method === "qr" && !flags.qr ? "test_qr" : method;
    const active = await activeAttempt(booking);
    if (active?.state === "open" && active.method !== "online" && (
      channel === "online" || (replace && Date.parse(active.expires_at) <= Date.now())
    )) await closeQr(active);

    const result = await paymentRpc<(Attempt & { amount: number; reused: boolean; response_deadline: string | null }) | { error: string }>(
      "begin_booking_payment", { target_booking: booking, channel },
    );
    if ("error" in result) return result;
    let attempt: Attempt = result;
    if (!result.reused) {
      let providerFields;
      try {
        providerFields = await createProviderAttempt(attempt, result.amount);
      } catch (error) {
        if (error instanceof RazorpayRequestError && [400, 401, 403, 404].includes(error.status)) {
          await updateAttempt(attempt.id, "creating", { state: "closed" });
          if (method === "qr") return { error: "UPI QR is unavailable. Use an enabled checkout or cash option." };
          return { error: error.status === 401 || error.status === 403
            ? "Razorpay could not authenticate Homefin's test or live configuration. Contact support."
            : "Razorpay rejected this order. You can retry on this booking." };
        }
        throw error;
      }
      const [saved] = await updateAttempt(attempt.id, "creating", { ...providerFields, state: "open" });
      if (!saved) throw new Error("The payment attempt could not be saved.");
      attempt = saved;
    }
    if (method === "qr") return {
      qr: { id: attempt.id, image: attempt.image_url ? qrImage(attempt.image_url) : null, expiresAt: attempt.expires_at,
        amount: result.amount, test: channel === "test_qr" },
    };
    if (!attempt.provider_id) throw new Error("The checkout order could not be verified.");
    const { items } = await razorpay<{ items: ProviderPayment[] }>(`orders/${attempt.provider_id}/payments`);
    for (const payment of items) {
      if (payment.order_id === attempt.provider_id) {
        await settlePayment("order-check:" + payment.id, "checkout-reconciliation", attempt.provider_id, payment);
      }
    }
    if (items.some(payment => payment.status === "captured" || payment.status === "authorized")) {
      revalidatePath("/bookings/" + booking);
      return { error: "This payment is being verified. Refresh the bill for the latest status." };
    }
    const seconds = result.response_deadline ? Math.floor((Date.parse(result.response_deadline) - Date.now()) / 1000) : 600;
    if (seconds <= 0) return { error: "The kitchen response deadline passed. Refresh the booking for its status." };
    return { checkout: { orderId: attempt.provider_id, key: process.env.RAZORPAY_KEY_ID!, amount: result.amount,
      currency: "INR" as const, timeout: Math.min(600, seconds) } };
  } catch {
    return { error: "Payment could not be opened or verified. Refresh the bill before trying again." };
  }
}

export async function confirmCheckout(booking: string, paymentId: string, checkoutOrderId: string, signature: string) {
  try {
    const session = await paymentAccess(booking);
    if (!session?.permissions.student) return { error: "Sign in to verify your payment." };
    if (!paymentFlags().provider) return { error: "Razorpay verification is unavailable." };
    if (!paymentId || !checkoutOrderId || !signature) return { error: "Checkout returned incomplete payment details." };
    const orderId = await latestCheckoutOrder(booking);
    if (!orderId || checkoutOrderId !== orderId
      || !verifyCheckout(orderId, paymentId, signature, process.env.RAZORPAY_KEY_SECRET)) {
      return { error: "The Checkout payment signature could not be verified." };
    }
    const payment = await razorpay<ProviderPayment>(`payments/${paymentId}`);
    if (payment.id !== paymentId || payment.order_id !== orderId || payment.status !== "captured" || !payment.captured) {
      return { error: "Payment pending verification. Refresh this bill before retrying." };
    }
    await settlePayment("checkout:" + payment.id, "checkout-verified", orderId, payment);
    revalidatePath("/bookings/" + booking);
    return { verified: true };
  } catch {
    return { error: "Razorpay could not verify this payment. Refresh this bill before retrying." };
  }
}

export async function receiveCash(booking: string, amount: number) {
  try {
    const session = await paymentAccess(booking);
    if (!await cashCollectionEnabled() || !session?.permissions.staff || !["arrived", "ready"].includes(session.permissions.status)) return "Cash may be recorded at handoff.";
    if (paymentFlags().provider || paymentFlags().testQr) {
      const attempt = await activeAttempt(booking);
      if (attempt?.state === "open" && attempt.method !== "online") await closeQr(attempt);
    }
    const result = await userRpc<{ error?: string }>("record_booking_cash", session.access.token,
      { target_booking: booking, received: amount });
    revalidatePath("/bookings/" + booking);
    return result.error;
  } catch {
    return "A digital payment may still be in progress. Refresh the bill before taking cash.";
  }
}

export async function simulateQrPayment(booking: string) {
  try {
    const session = await paymentAccess(booking);
    if (!session?.permissions.staff || !paymentFlags().testQr) return false;
    await paymentRpc("settle_test_qr", { target_booking: booking });
    revalidatePath("/bookings/" + booking);
    return true;
  } catch {
    return false;
  }
}

export async function sendRefund(booking: string, id: string) {
  try {
    const session = await paymentAccess(booking);
    if (!session?.permissions.admin || !isOfferId(id)) return "This refund is unavailable.";
    const [payment] = await supabase<Payment[]>(
      `/rest/v1/booking_payments?select=id,reference,amount,method,refund_status,refund_reference&id=eq.${id}&booking_id=eq.${booking}`,
      session.access.token,
    );
    if (!payment?.refund_status || payment.refund_status === "processed" || !payment.reference) return "This refund requires manual reconciliation.";
    if (payment.method === "test_qr" && paymentFlags().testQr) {
      await paymentRpc("apply_booking_refund", {
        event_id: "test-refund:" + id, event_name: "test.refund.processed", payment_id: payment.reference,
        refund_id: "test_refund_" + id, refund_amount: payment.amount, provider_status: "processed",
      });
    } else {
      if (!/^pay_[a-z\d]+$/i.test(payment.reference)) return "This refund requires manual reconciliation.";
      let refund: ProviderRefund;
      try {
        refund = payment.refund_reference
          ? await razorpay<ProviderRefund>(`refunds/${payment.refund_reference}`)
          : await razorpay<ProviderRefund>(`payments/${payment.reference}/refund`, { amount: payment.amount, receipt: payment.id },
            { "X-Refund-Idempotency": payment.id });
      } catch (error) {
        if (!payment.refund_reference && error instanceof RazorpayRequestError && [400, 401, 403, 404].includes(error.status)) {
          await paymentRpc("record_refund_failure", { target_payment: payment.id });
          revalidatePath("/admin/payments");
        }
        throw error;
      }
      if (refund.payment_id !== payment.reference || refund.amount !== payment.amount) throw new Error("Refund mismatch.");
      await applyRefund(`refund-api:${refund.id}:${refund.status}`, "refund-reconciliation", refund);
    }
    revalidatePath("/admin/payments");
    revalidatePath("/bookings/" + booking);
  } catch {
    return "The refund could not be verified. Check the Razorpay Dashboard before retrying.";
  }
}

export async function confirmCashRefund(booking: string, payment: string) {
  try {
    const session = await paymentAccess(booking);
    if (!session?.permissions.admin || !isOfferId(payment)) return "This refund is unavailable.";
    await userRpc("record_cash_refund", session.access.token, { target_booking: booking, target_payment: payment });
    revalidatePath("/admin/payments");
    revalidatePath("/bookings/" + booking);
  } catch {
    return "The cash return could not be recorded.";
  }
}
