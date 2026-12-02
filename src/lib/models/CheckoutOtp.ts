import mongoose, { Schema, Document, Model } from 'mongoose';

/**
 * A WhatsApp code sent to verify the mobile number at checkout.
 * Only an HMAC of the code is stored; MongoDB deletes the record when it expires.
 */
export interface ICheckoutOtp extends Document {
  /** E.164 mobile number, e.g. +919895011223 */
  phone: string;
  /** The checkout session (HttpOnly cookie) the code was requested from */
  sessionId: string;
  codeHash: string;
  attempts: number;
  expiresAt: Date;
  createdAt: Date;
}

const CheckoutOtpSchema = new Schema<ICheckoutOtp>(
  {
    phone: { type: String, required: true },
    sessionId: { type: String, required: true },
    codeHash: { type: String, required: true },
    attempts: { type: Number, default: 0 },
    expiresAt: { type: Date, required: true, index: { expires: 0 } },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

CheckoutOtpSchema.index({ phone: 1, sessionId: 1, createdAt: -1 });
CheckoutOtpSchema.index({ phone: 1, createdAt: -1 });

export const CheckoutOtp: Model<ICheckoutOtp> =
  mongoose.models.CheckoutOtp || mongoose.model<ICheckoutOtp>('CheckoutOtp', CheckoutOtpSchema);

export default CheckoutOtp;
