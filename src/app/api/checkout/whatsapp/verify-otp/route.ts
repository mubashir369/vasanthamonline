import { NextRequest, NextResponse } from 'next/server';
import connectDB from '@/lib/db';
import CheckoutOtp from '@/lib/models/CheckoutOtp';
import CheckoutVerification from '@/lib/models/CheckoutVerification';
import {
  MAX_VERIFY_ATTEMPTS,
  VERIFICATION_TTL_MS,
  getCheckoutSessionId,
  normalizeIndianMobile,
  otpMatches,
} from '@/lib/checkoutVerification.server';

const INVALID_OR_EXPIRED = 'This code is invalid or has expired. Please request a new code.';

/**
 * POST /api/checkout/whatsapp/verify-otp
 * Body: { phone, countryCode?, code }
 *
 * Checks the code for this checkout session. On success the code is deleted
 * (it can't be reused) and a server-side verification record is stored for the
 * session + number, which /api/orders requires before creating an order.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const phone = normalizeIndianMobile(body?.phone, body?.countryCode ?? '+91');
    const code = typeof body?.code === 'string' ? body.code.trim() : '';
    if (!phone || !/^\d{6}$/.test(code)) {
      return NextResponse.json(
        { success: false, error: 'Enter the 6-digit code sent to your WhatsApp number.' },
        { status: 400 }
      );
    }

    const sessionId = getCheckoutSessionId(req);
    if (!sessionId) {
      return NextResponse.json({ success: false, error: INVALID_OR_EXPIRED }, { status: 400 });
    }

    await connectDB();

    const otp = await CheckoutOtp.findOne({ phone, sessionId, expiresAt: { $gt: new Date() } }).sort({
      createdAt: -1,
    });
    if (!otp) {
      return NextResponse.json({ success: false, error: INVALID_OR_EXPIRED }, { status: 400 });
    }

    if (otp.attempts >= MAX_VERIFY_ATTEMPTS) {
      await CheckoutOtp.deleteOne({ _id: otp._id });
      return NextResponse.json(
        { success: false, error: 'Too many incorrect attempts. Please request a new code.' },
        { status: 429 }
      );
    }

    if (!otpMatches(code, phone, sessionId, otp.codeHash)) {
      const updated = await CheckoutOtp.findOneAndUpdate(
        { _id: otp._id },
        { $inc: { attempts: 1 } },
        { new: true }
      );
      const attempts = updated?.attempts ?? MAX_VERIFY_ATTEMPTS;
      if (attempts >= MAX_VERIFY_ATTEMPTS) {
        await CheckoutOtp.deleteOne({ _id: otp._id });
        return NextResponse.json(
          { success: false, error: 'Too many incorrect attempts. Please request a new code.' },
          { status: 429 }
        );
      }
      const attemptsLeft = MAX_VERIFY_ATTEMPTS - attempts;
      return NextResponse.json(
        {
          success: false,
          error: `Incorrect code. ${attemptsLeft} attempt${attemptsLeft === 1 ? '' : 's'} left.`,
          attemptsLeft,
        },
        { status: 400 }
      );
    }

    // Delete the code atomically: if two requests race, only one can use it.
    const used = await CheckoutOtp.findOneAndDelete({ _id: otp._id, attempts: { $lt: MAX_VERIFY_ATTEMPTS } });
    if (!used) {
      return NextResponse.json({ success: false, error: INVALID_OR_EXPIRED }, { status: 400 });
    }

    // One verification per session; verifying a number replaces any earlier one.
    await CheckoutVerification.findOneAndUpdate(
      { sessionId },
      { $set: { phone, consumedAt: null, expiresAt: new Date(Date.now() + VERIFICATION_TTL_MS) } },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    return NextResponse.json({ success: true, verified: true, phone });
  } catch (error: any) {
    console.error('[checkout-otp] verify failed:', error?.message);
    return NextResponse.json(
      { success: false, error: 'Something went wrong verifying the code. Please try again.' },
      { status: 500 }
    );
  }
}

/** GET: is this checkout session verified, and for which number? (used after a page reload) */
export async function GET(req: NextRequest) {
  const sessionId = getCheckoutSessionId(req);
  if (!sessionId) return NextResponse.json({ success: true, verified: false });
  await connectDB();
  const v = await CheckoutVerification.findOne({
    sessionId,
    consumedAt: null,
    expiresAt: { $gt: new Date() },
  }).lean();
  return NextResponse.json({ success: true, verified: Boolean(v), phone: v?.phone || null });
}

/** DELETE: the customer changed their number, so drop the session's verification and pending code. */
export async function DELETE(req: NextRequest) {
  const sessionId = getCheckoutSessionId(req);
  if (sessionId) {
    await connectDB();
    await Promise.all([CheckoutVerification.deleteMany({ sessionId }), CheckoutOtp.deleteMany({ sessionId })]);
  }
  return NextResponse.json({ success: true, verified: false });
}
