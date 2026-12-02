/**
 * Checkout mobile verification (WhatsApp OTP).
 *
 * The browser gets an HttpOnly session cookie. Codes and the resulting
 * "verified" record are stored server-side against that session and the
 * E.164 phone number, so the order API never trusts anything the browser says
 * about verification.
 */
import crypto from 'crypto';
import type { NextRequest, NextResponse } from 'next/server';
import CheckoutVerification from '@/lib/models/CheckoutVerification';

export const CHECKOUT_SESSION_COOKIE = 'vasantham_checkout_sid';
const SESSION_MAX_AGE_SECONDS = 2 * 60 * 60;

export const OTP_TTL_MS = 5 * 60 * 1000; // code is valid for 5 minutes
export const RESEND_COOLDOWN_MS = 60 * 1000; // 60 s between sends to one number
export const MAX_VERIFY_ATTEMPTS = 5;
export const VERIFICATION_TTL_MS = 30 * 60 * 1000; // time to finish checkout after verifying
export const SEND_LIMIT_WINDOW_MS = 60 * 60 * 1000;
export const MAX_SENDS_PER_PHONE = 5; // per hour
export const MAX_SENDS_PER_IP = 15; // per hour

/** Indian mobile number -> E.164 (+91XXXXXXXXXX), or null if invalid. */
export function normalizeIndianMobile(input: unknown, countryCode: unknown = '+91'): string | null {
  if (typeof input !== 'string' && typeof input !== 'number') return null;
  if (countryCode !== '+91' && countryCode !== '91') return null; // only India is supported
  let digits = String(input).replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
  else if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  if (!/^[6-9]\d{9}$/.test(digits)) return null;
  return `+91${digits}`;
}

/** "+919895011223" -> "+91 98950 •••23" for display/logs */
export function maskPhone(e164: string) {
  return `${e164.slice(0, 3)} ${e164.slice(3, 8)} •••${e164.slice(-2)}`;
}

function otpSecret(): string {
  const secret = process.env.OTP_SECRET || '';
  if (secret.length < 32) {
    throw new Error('OTP_SECRET is missing or too short (use at least 32 random characters).');
  }
  return secret;
}

export function isOtpSecretConfigured() {
  return (process.env.OTP_SECRET || '').length >= 32;
}

/** Cryptographically secure 6-digit code. */
export function generateOtp(): string {
  return crypto.randomInt(0, 1_000_000).toString().padStart(6, '0');
}

/** HMAC-SHA256 of the code, bound to the phone and checkout session. */
export function hashOtp(code: string, phone: string, sessionId: string): string {
  return crypto.createHmac('sha256', otpSecret()).update(`${phone}|${sessionId}|${code}`).digest('hex');
}

export function otpMatches(code: string, phone: string, sessionId: string, storedHash: string): boolean {
  const a = Buffer.from(hashOtp(code, phone, sessionId), 'hex');
  const b = Buffer.from(storedHash, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

const SESSION_ID_PATTERN = /^[A-Za-z0-9_-]{43}$/;

/** The checkout session id from the HttpOnly cookie, if present and well-formed. */
export function getCheckoutSessionId(req: NextRequest): string | null {
  const value = req.cookies.get(CHECKOUT_SESSION_COOKIE)?.value;
  return value && SESSION_ID_PATTERN.test(value) ? value : null;
}

export function newCheckoutSessionId(): string {
  return crypto.randomBytes(32).toString('base64url'); // 43 chars
}

export function setCheckoutSessionCookie(res: NextResponse, sessionId: string) {
  res.cookies.set(CHECKOUT_SESSION_COOKIE, sessionId, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
}

export function getClientIp(req: NextRequest): string {
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0].trim();
  return req.headers.get('x-real-ip') || 'unknown';
}

/** Short one-way fingerprint of the session id, safe to store on the Razorpay order. */
export function sessionFingerprint(sessionId: string): string {
  return crypto.createHash('sha256').update(sessionId).digest('hex').slice(0, 32);
}

/** A live, unused verification for this session and phone (does not use it up). */
export async function findActiveVerification(sessionId: string | null, phone: string | null) {
  if (!sessionId || !phone) return null;
  return CheckoutVerification.findOne({
    sessionId,
    phone,
    consumedAt: null,
    expiresAt: { $gt: new Date() },
  });
}

/**
 * Atomically reserve the verification for one order. Returns null if there is no
 * valid verification, or another request already claimed it.
 */
export async function claimVerification(sessionId: string | null, phone: string | null) {
  if (!sessionId || !phone) return null;
  const now = new Date();
  return CheckoutVerification.findOneAndUpdate(
    { sessionId, phone, consumedAt: null, expiresAt: { $gt: now } },
    { $set: { consumedAt: now } },
    { new: true }
  );
}

/** Give a claimed verification back (the order could not be created). */
export async function releaseVerification(id: unknown) {
  await CheckoutVerification.updateOne({ _id: id }, { $set: { consumedAt: null } });
}

/** The order was created: the verification can never be used again. */
export async function consumeVerification(id: unknown) {
  await CheckoutVerification.deleteOne({ _id: id });
}
