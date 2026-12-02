import { NextRequest, NextResponse } from 'next/server';
import connectDB from '@/lib/db';
import CheckoutOtp from '@/lib/models/CheckoutOtp';
import CheckoutOtpRequest from '@/lib/models/CheckoutOtpRequest';
import CheckoutVerification from '@/lib/models/CheckoutVerification';
import {
  MAX_SENDS_PER_IP,
  MAX_SENDS_PER_PHONE,
  OTP_TTL_MS,
  RESEND_COOLDOWN_MS,
  SEND_LIMIT_WINDOW_MS,
  generateOtp,
  getCheckoutSessionId,
  getClientIp,
  hashOtp,
  isOtpSecretConfigured,
  maskPhone,
  newCheckoutSessionId,
  normalizeIndianMobile,
  setCheckoutSessionCookie,
} from '@/lib/checkoutVerification.server';
import { isWhatsAppConfigured, sendWhatsAppOtp } from '@/lib/whatsappCloud.server';

/**
 * POST /api/checkout/whatsapp/send-otp
 * Body: { phone: "98950 11223", countryCode?: "+91" }
 *
 * Sends a 6-digit code to the number on WhatsApp (Meta Cloud API). Valid for
 * 5 minutes, one send per number per 60 s, and rate-limited by number and IP.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const phone = normalizeIndianMobile(body?.phone, body?.countryCode ?? '+91');
    if (!phone) {
      return NextResponse.json(
        { success: false, error: 'Enter a valid 10-digit Indian mobile number.' },
        { status: 400 }
      );
    }

    if (!isOtpSecretConfigured() || !isWhatsAppConfigured()) {
      console.error('[checkout-otp] WhatsApp OTP is not configured (OTP_SECRET / WHATSAPP_* env vars).');
      return NextResponse.json(
        { success: false, error: 'WhatsApp verification is temporarily unavailable. Please try again later.' },
        { status: 503 }
      );
    }

    await connectDB();

    const ip = getClientIp(req);
    const since = new Date(Date.now() - SEND_LIMIT_WINDOW_MS);
    const [phoneSends, ipSends] = await Promise.all([
      CheckoutOtpRequest.countDocuments({ key: `phone:${phone}`, createdAt: { $gte: since } }),
      CheckoutOtpRequest.countDocuments({ key: `ip:${ip}`, createdAt: { $gte: since } }),
    ]);
    if (phoneSends >= MAX_SENDS_PER_PHONE || ipSends >= MAX_SENDS_PER_IP) {
      return NextResponse.json(
        { success: false, error: 'Too many code requests. Please wait a while and try again.' },
        { status: 429 }
      );
    }

    // 60-second cooldown per number
    const latest = await CheckoutOtp.findOne({ phone }).sort({ createdAt: -1 }).select('createdAt').lean();
    if (latest) {
      const waitMs = new Date(latest.createdAt).getTime() + RESEND_COOLDOWN_MS - Date.now();
      if (waitMs > 0) {
        const retryAfter = Math.ceil(waitMs / 1000);
        return NextResponse.json(
          { success: false, error: `Please wait ${retryAfter}s before requesting a new code.`, retryAfter },
          { status: 429, headers: { 'Retry-After': String(retryAfter) } }
        );
      }
    }

    await CheckoutOtpRequest.insertMany([{ key: `phone:${phone}` }, { key: `ip:${ip}` }]);

    const sessionId = getCheckoutSessionId(req) || newCheckoutSessionId();

    // Asking for a code (for any number) cancels this session's earlier verification
    // and any older code, so a changed number always needs a fresh OTP.
    await Promise.all([
      CheckoutVerification.deleteMany({ sessionId }),
      CheckoutOtp.deleteMany({ sessionId }),
    ]);

    const code = generateOtp();
    const otp = await CheckoutOtp.create({
      phone,
      sessionId,
      codeHash: hashOtp(code, phone, sessionId),
      expiresAt: new Date(Date.now() + OTP_TTL_MS),
    });

    const sent = await sendWhatsAppOtp(phone, code);
    if (!sent.ok) {
      await CheckoutOtp.deleteOne({ _id: otp._id });
      const message =
        sent.reason === 'UNDELIVERABLE'
          ? "We couldn't deliver a WhatsApp message to this number. Check that it uses WhatsApp and try again."
          : sent.reason === 'RATE_LIMITED'
          ? 'WhatsApp is busy right now. Please try again in a minute.'
          : 'We could not send the WhatsApp code right now. Please try again shortly.';
      return NextResponse.json(
        { success: false, error: message },
        { status: sent.reason === 'UNDELIVERABLE' ? 400 : 502 }
      );
    }

    const res = NextResponse.json({
      success: true,
      message: `Code sent on WhatsApp to ${maskPhone(phone)}`,
      phone,
      expiresIn: OTP_TTL_MS / 1000,
      resendIn: RESEND_COOLDOWN_MS / 1000,
    });
    setCheckoutSessionCookie(res, sessionId);
    return res;
  } catch (error: any) {
    console.error('[checkout-otp] send failed:', error?.message);
    return NextResponse.json(
      { success: false, error: 'Something went wrong sending the code. Please try again.' },
      { status: 500 }
    );
  }
}
