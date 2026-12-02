import mongoose, { Schema, Document, Model } from 'mongoose';

/**
 * Proof that a checkout session verified a mobile number by WhatsApp code.
 * One per session; used up (deleted) when the order is created.
 */
export interface ICheckoutVerification extends Document {
  sessionId: string;
  /** E.164 mobile number, e.g. +919895011223 */
  phone: string;
  /** Set while an order is being created, so the same verification can't place two orders */
  consumedAt?: Date | null;
  expiresAt: Date;
  createdAt: Date;
}

const CheckoutVerificationSchema = new Schema<ICheckoutVerification>(
  {
    sessionId: { type: String, required: true, unique: true },
    phone: { type: String, required: true },
    consumedAt: { type: Date, default: null },
    expiresAt: { type: Date, required: true, index: { expires: 0 } },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

export const CheckoutVerification: Model<ICheckoutVerification> =
  mongoose.models.CheckoutVerification ||
  mongoose.model<ICheckoutVerification>('CheckoutVerification', CheckoutVerificationSchema);

export default CheckoutVerification;
