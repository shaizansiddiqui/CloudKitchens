import { verifyWebhook } from "../../../payments/provider.mjs";
import {
  applyRefund, settlePayment, type ProviderPayment, type ProviderRefund,
} from "../../../payments/server";
import { paymentFlags } from "../../../payments/flags";

type Webhook = {
  event: string;
  payload?: {
    payment?: { entity: ProviderPayment };
    qr_code?: { entity: { id: string } };
    refund?: { entity: ProviderRefund };
  };
};

export async function POST(request: Request) {
  if (!paymentFlags().provider || !process.env.RAZORPAY_WEBHOOK_SECRET) return new Response(null, { status: 404 });
  const raw = Buffer.from(await request.arrayBuffer());
  const signature = request.headers.get("x-razorpay-signature");
  if (!verifyWebhook(raw, signature, process.env.RAZORPAY_WEBHOOK_SECRET)) return new Response(null, { status: 401 });
  const id = request.headers.get("x-razorpay-event-id");
  if (!id || id.length > 200) return new Response(null, { status: 400 });
  try {
    const { event, payload } = JSON.parse(raw.toString("utf8")) as Webhook;
    const payment = payload?.payment?.entity;
    const qr = payload?.qr_code?.entity;
    const refund = payload?.refund?.entity;
    if (event === "qr_code.credited" && qr && payment) {
      await settlePayment(id, event, qr.id, payment);
    } else if (event === "payment.captured" && payment?.order_id) {
      await settlePayment(id, event, payment.order_id, payment);
    } else if (["refund.created", "refund.processed", "refund.failed"].includes(event) && refund) {
      await applyRefund(id, event, refund);
    }
    return new Response(null, { status: 204 });
  } catch {
    return new Response(null, { status: 503 });
  }
}
