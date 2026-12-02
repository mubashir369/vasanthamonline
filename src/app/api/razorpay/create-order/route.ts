import { NextRequest, NextResponse } from 'next/server';
import connectDB from '@/lib/db';
import CheckoutVerification from '@/lib/models/CheckoutVerification';
import {
  VERIFICATION_TTL_MS,
  findActiveVerification,
  getCheckoutSessionId,
  normalizeIndianMobile,
  sessionFingerprint,
} from '@/lib/checkoutVerification.server';
import { priceCart } from '@/lib/pricing.server';
import { getRazorpay, toPaise } from '@/lib/razorpay.server';

/**
 * POST /api/razorpay/create-order
 * Body: { items, couponCode, deliveryType, phone }
 *
 * The amount is calculated here from the cart – never taken from the browser.
 * The checkout session must have verified this phone by WhatsApp OTP (server-side
 * record + HttpOnly cookie); the phone and session are stored on the Razorpay
 * order so /api/orders can confirm the payment belongs to this checkout.
 */
export async function POST(req: NextRequest) {
  try {
    const razorpay = getRazorpay();
    if (!razorpay) {
      return NextResponse.json(
        { success: false, error: 'Razorpay API credentials not configured.' },
        { status: 500 }
      );
    }

    const { items, couponCode, deliveryType, phone } = await req.json();

    await connectDB();

    // The customer's WhatsApp number must be OTP-verified in this checkout session before they can pay.
    const sessionId = getCheckoutSessionId(req);
    const verifiedPhone = normalizeIndianMobile(phone);
    const verification = await findActiveVerification(sessionId, verifiedPhone);
    if (!sessionId || !verifiedPhone || !verification) {
      return NextResponse.json(
        { success: false, error: 'Please verify your WhatsApp number with the OTP before paying.' },
        { status: 403 }
      );
    }
    // Keep the verification alive while the customer is in the payment window
    await CheckoutVerification.updateOne(
      { _id: verification._id },
      { $set: { expiresAt: new Date(Date.now() + VERIFICATION_TTL_MS) } }
    );
    const pricing = await priceCart({ items, couponCode, deliveryType });
    if (!pricing.ok) {
      return NextResponse.json({ success: false, error: pricing.error }, { status: pricing.status });
    }
    // Razorpay's minimum charge is ₹1 (100 paise)
    if (toPaise(pricing.totalAmount) < 100) {
      return NextResponse.json({ success: false, error: 'Order amount must be at least ₹1.' }, { status: 400 });
    }

    const order = await razorpay.orders.create({
      amount: toPaise(pricing.totalAmount),
      currency: 'INR',
      receipt: `rcpt_${Date.now()}`,
      notes: { phone: verifiedPhone, checkout: sessionFingerprint(sessionId) },
    });

    return NextResponse.json({
      success: true,
      orderId: order.id,
      amount: order.amount,
      currency: order.currency,
      totalAmount: pricing.totalAmount,
      key: process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID || process.env.RAZORPAY_KEY_ID,
    });
  } catch (error: any) {
    console.error('Razorpay create-order error:', error);
    // The Razorpay SDK reports a wrong key id/secret as a 401
    if (error?.statusCode === 401) {
      return NextResponse.json(
        { success: false, error: 'Payment gateway authentication failed. Please contact the store.' },
        { status: 401 }
      );
    }
    return NextResponse.json(
      { success: false, error: 'Failed to create Razorpay order' },
      { status: 500 }
    );
  }
}
