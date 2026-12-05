export function paymentFlags() {
  const key = process.env.RAZORPAY_KEY_ID ?? "";
  const test = process.env.HOMEFIN_PAYMENT_MODE === "test" && key.startsWith("rzp_test_");
  const live = process.env.HOMEFIN_PAYMENT_MODE === "live" && key.startsWith("rzp_live_")
    && process.env.HOMEFIN_LIVE_PAYMENTS === "true";
  const provider = (test || live) && Boolean(process.env.RAZORPAY_KEY_SECRET && process.env.SUPABASE_SERVICE_ROLE_KEY);
  return {
    test,
    online: provider && process.env.HOMEFIN_ONLINE_CHECKOUT === "true",
    qr: provider && live && process.env.HOMEFIN_LIVE_QR === "true",
    testQr: process.env.HOMEFIN_PAYMENT_MODE === "test" && !key.startsWith("rzp_live_")
      && process.env.HOMEFIN_SIMULATED_QR === "true" && Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY),
    provider,
  };
}
