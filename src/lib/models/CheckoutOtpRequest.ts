import mongoose, { Schema, Document, Model } from 'mongoose';

/** One row per "send code" request, used to rate-limit by phone and by IP. Auto-deleted after an hour. */
export interface ICheckoutOtpRequest extends Document {
  /** "phone:+91..." or "ip:1.2.3.4" */
  key: string;
  createdAt: Date;
}

const CheckoutOtpRequestSchema = new Schema<ICheckoutOtpRequest>({
  key: { type: String, required: true },
  createdAt: { type: Date, default: Date.now, index: { expires: 60 * 60 } },
});

CheckoutOtpRequestSchema.index({ key: 1, createdAt: -1 });

export const CheckoutOtpRequest: Model<ICheckoutOtpRequest> =
  mongoose.models.CheckoutOtpRequest ||
  mongoose.model<ICheckoutOtpRequest>('CheckoutOtpRequest', CheckoutOtpRequestSchema);

export default CheckoutOtpRequest;
