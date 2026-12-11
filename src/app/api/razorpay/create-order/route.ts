import { NextRequest, NextResponse } from 'next/server';
import connectDB from '@/lib/db';
import { normalizeIndianMobile } from '@/lib/checkoutVerification.server';
import { priceCart } from '@/lib/pricing.server';
import { getRazorpay, toPaise } from '@/lib/razorpay.server';

/**
 * POST /api/razorpay/create-order
 * Body: { items, couponCode, deliveryType, phone }
 *
 * The amount is calculated here from the cart – never taken from the browser.
 * The customer's phone is stored in the Razorpay order notes so a payment can be
 * matched to the customer the store calls to confirm the order.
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

    const customerPhone = normalizeIndianMobile(phone);
    if (!customerPhone) {
      return NextResponse.json(
        { success: false, error: 'Please enter a valid 10-digit mobile number before paying.' },
        { status: 400 }
      );
    }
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
      notes: { phone: customerPhone },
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
