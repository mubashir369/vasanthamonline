'use client';

import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Loader2, MessageCircle, RotateCcw } from 'lucide-react';

const COUNTRY_CODES = [{ code: '+91', label: '🇮🇳 +91', name: 'India' }];

interface Props {
  /** 10-digit national number as typed (digits only) */
  phone: string;
  onPhoneChange: (digits: string) => void;
  /** E.164 number once verified on the server, otherwise null */
  verifiedPhone: string | null;
  onVerifiedChange: (e164: string | null) => void;
}

const inputClass =
  'w-full px-3.5 py-2.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 focus:ring-1 focus:ring-crimson-600 focus:outline-none disabled:opacity-60';

/**
 * Checkout mobile verification by WhatsApp OTP (Meta Cloud API).
 * Verification lives on the server (HttpOnly cookie); this only shows its state.
 */
export default function WhatsAppPhoneVerifier({ phone, onPhoneChange, verifiedPhone, onVerifiedChange }: Props) {
  const [countryCode, setCountryCode] = useState('+91');
  const [code, setCode] = useState('');
  const [codeSentTo, setCodeSentTo] = useState<string | null>(null);
  const [resendIn, setResendIn] = useState(0);
  const [sending, setSending] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const codeInputRef = useRef<HTMLInputElement>(null);

  const digits = phone.replace(/\D/g, '').slice(-10);
  const phoneValid = /^[6-9]\d{9}$/.test(digits);
  const e164 = phoneValid ? `${countryCode}${digits}` : null;
  const isVerified = Boolean(verifiedPhone && verifiedPhone === e164);

  // After a reload, pick up a verification the server already holds for this session
  useEffect(() => {
    fetch('/api/checkout/whatsapp/verify-otp', { cache: 'no-store' })
      .then((r) => r.json())
      .then((d) => {
        if (d.verified && d.phone) {
          onVerifiedChange(d.phone);
          if (!phone) onPhoneChange(String(d.phone).slice(-10));
        }
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Resend countdown
  useEffect(() => {
    if (resendIn <= 0) return;
    const t = setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [resendIn]);

  const handlePhoneChange = (value: string) => {
    const next = value.replace(/[^\d\s]/g, '').slice(0, 14);
    onPhoneChange(next);
    // A different number always needs a new code: drop the old verification on the server too
    if (verifiedPhone || codeSentTo) {
      onVerifiedChange(null);
      setCodeSentTo(null);
      setCode('');
      setInfo('');
      fetch('/api/checkout/whatsapp/verify-otp', { method: 'DELETE' }).catch(() => {});
    }
    setError('');
  };

  const sendCode = async () => {
    if (!phoneValid || sending || resendIn > 0) return;
    setSending(true);
    setError('');
    setInfo('');
    try {
      const res = await fetch('/api/checkout/whatsapp/send-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: digits, countryCode }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setError(data.error || 'Could not send the code. Please try again.');
        if (data.retryAfter) setResendIn(Number(data.retryAfter));
        return;
      }
      onVerifiedChange(null);
      setCodeSentTo(e164);
      setCode('');
      setResendIn(data.resendIn || 60);
      setInfo(data.message || 'Code sent on WhatsApp.');
      setTimeout(() => codeInputRef.current?.focus(), 50);
    } catch {
      setError('Network error. Please check your connection and try again.');
    } finally {
      setSending(false);
    }
  };

  const verifyCode = async () => {
    if (!/^\d{6}$/.test(code) || verifying) return;
    setVerifying(true);
    setError('');
    try {
      const res = await fetch('/api/checkout/whatsapp/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: digits, countryCode, code }),
      });
      const data = await res.json();
      if (!res.ok || !data.verified) {
        setError(data.error || 'Incorrect code. Please try again.');
        if (res.status === 429 || /request a new code/i.test(data.error || '')) {
          setCode('');
          setCodeSentTo(null);
        }
        return;
      }
      onVerifiedChange(data.phone);
      setInfo('');
      setCode('');
      setCodeSentTo(null);
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setVerifying(false);
    }
  };

  const codeStep = Boolean(codeSentTo && codeSentTo === e164 && !isVerified);

  return (
    <div className="space-y-2">
      <label htmlFor="checkout-phone" className="block text-neutral-700 dark:text-neutral-300 font-semibold">
        WhatsApp Mobile Number *
      </label>

      <div className="flex gap-2">
        <select
          aria-label="Country code"
          value={countryCode}
          onChange={(e) => setCountryCode(e.target.value)}
          disabled={isVerified}
          className={`${inputClass.replace('w-full ', '')} w-[6.5rem] flex-shrink-0 px-2`}
        >
          {COUNTRY_CODES.map((c) => (
            <option key={c.code} value={c.code}>
              {c.label}
            </option>
          ))}
        </select>
        <input
          id="checkout-phone"
          type="tel"
          inputMode="numeric"
          autoComplete="tel-national"
          required
          value={phone}
          onChange={(e) => handlePhoneChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              if (!isVerified && !codeStep) sendCode();
            }
          }}
          placeholder="98950 11223"
          aria-invalid={phone.length > 0 && !phoneValid}
          className={`${inputClass} min-w-0 flex-1`}
        />
      </div>

      {isVerified ? (
        <div
          role="status"
          className="flex items-center gap-2 px-3 py-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 text-sm font-semibold"
        >
          <CheckCircle2 className="w-5 h-5 flex-shrink-0 text-emerald-600 dark:text-emerald-400" />
          <span>WhatsApp Mobile Number Verified</span>
          <span className="ml-auto font-mono text-xs font-normal">{verifiedPhone}</span>
        </div>
      ) : codeStep ? (
        <div className="space-y-2">
          <div className="flex gap-2">
            <input
              ref={codeInputRef}
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              aria-label="6-digit WhatsApp code"
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  verifyCode();
                }
              }}
              placeholder="••••••"
              className={`${inputClass} flex-1 min-w-0 text-center tracking-[0.5em] font-mono text-lg`}
            />
            <button
              type="button"
              onClick={verifyCode}
              disabled={code.length !== 6 || verifying}
              className="min-h-[44px] px-4 rounded-lg bg-crimson-800 hover:bg-crimson-900 text-gold-300 font-semibold text-sm flex items-center gap-1.5 disabled:opacity-50 transition"
            >
              {verifying ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
              Verify OTP
            </button>
          </div>
          <div className="flex items-center justify-between text-xs text-neutral-500">
            <span>{info}</span>
            <button
              type="button"
              onClick={sendCode}
              disabled={resendIn > 0 || sending}
              className="inline-flex items-center gap-1 py-1.5 font-semibold text-crimson-700 dark:text-gold-400 disabled:text-neutral-400 disabled:cursor-not-allowed"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              {resendIn > 0 ? `Resend in ${resendIn}s` : 'Resend code'}
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={sendCode}
          disabled={!phoneValid || sending || resendIn > 0}
          className="w-full sm:w-auto min-h-[44px] px-4 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-semibold text-sm inline-flex items-center justify-center gap-2 disabled:opacity-50 transition"
        >
          {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <MessageCircle className="w-4 h-4" />}
          {sending ? 'Sending code...' : resendIn > 0 ? `Send OTP again in ${resendIn}s` : 'Send OTP on WhatsApp'}
        </button>
      )}

      {error && (
        <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
          {error}
        </p>
      )}
      {!isVerified && !error && (
        <p className="text-[11px] text-neutral-500">
          We send a one-time code on WhatsApp. You can place your order once your number is verified.
        </p>
      )}
    </div>
  );
}
