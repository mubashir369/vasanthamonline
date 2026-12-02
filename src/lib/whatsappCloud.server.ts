/**
 * Sends checkout OTP codes through the official Meta WhatsApp Cloud API, using an
 * approved AUTHENTICATION template with a "Copy code" button.
 *
 * Env: WHATSAPP_ACCESS_TOKEN, WHATSAPP_PHONE_NUMBER_ID, WHATSAPP_API_VERSION,
 *      WHATSAPP_OTP_TEMPLATE_NAME, WHATSAPP_OTP_TEMPLATE_LANGUAGE
 *
 * The code and the access token are never logged.
 */

export type WhatsAppSendResult =
  | { ok: true; messageId?: string }
  | { ok: false; reason: 'NOT_CONFIGURED' | 'UNDELIVERABLE' | 'TEMPLATE' | 'AUTH' | 'RATE_LIMITED' | 'UNKNOWN' };

export function whatsappConfig() {
  return {
    token: process.env.WHATSAPP_ACCESS_TOKEN || '',
    phoneNumberId: process.env.WHATSAPP_PHONE_NUMBER_ID || '',
    apiVersion: process.env.WHATSAPP_API_VERSION || 'v27.0',
    templateName: process.env.WHATSAPP_OTP_TEMPLATE_NAME || 'vasantham_login_otp',
    // Must match the language the template was approved in (see scripts/check-whatsapp-template.mjs)
    templateLanguage: process.env.WHATSAPP_OTP_TEMPLATE_LANGUAGE || 'en_US',
    // Only for automated tests against a stand-in Graph API; leave unset everywhere else
    graphBaseUrl: (process.env.WHATSAPP_GRAPH_BASE_URL || 'https://graph.facebook.com').replace(/\/$/, ''),
  };
}

export function isWhatsAppConfigured() {
  const c = whatsappConfig();
  return Boolean(c.token && c.phoneNumberId);
}

/** @param to E.164 number, e.g. +919895011223 */
export async function sendWhatsAppOtp(to: string, code: string): Promise<WhatsAppSendResult> {
  const c = whatsappConfig();
  if (!c.token || !c.phoneNumberId) return { ok: false, reason: 'NOT_CONFIGURED' };

  const url = `${c.graphBaseUrl}/${encodeURIComponent(c.apiVersion)}/${encodeURIComponent(
    c.phoneNumberId
  )}/messages`;

  // Authentication templates take the code twice: as the body {{1}} and as the
  // parameter of the "Copy code" (URL sub-type) button at index 0.
  const body = {
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to: to.replace(/^\+/, ''),
    type: 'template',
    template: {
      name: c.templateName,
      language: { code: c.templateLanguage },
      components: [
        { type: 'body', parameters: [{ type: 'text', text: code }] },
        { type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: code }] },
      ],
    },
  };

  let res: Response;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${c.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    });
  } catch (err: any) {
    console.error('[whatsapp] Request to Meta failed:', err?.name || 'error');
    return { ok: false, reason: 'UNKNOWN' };
  }

  const data: any = await res.json().catch(() => ({}));
  if (res.ok && Array.isArray(data.messages)) {
    return { ok: true, messageId: data.messages[0]?.id };
  }

  // Meta error codes: https://developers.facebook.com/docs/whatsapp/cloud-api/support/error-codes
  const err = data?.error || {};
  const metaCode = Number(err.code);
  console.error('[whatsapp] Meta API error', {
    status: res.status,
    code: err.code,
    subcode: err.error_subcode,
    type: err.type,
    title: err.error_data?.details || err.message,
  });

  if (res.status === 401 || metaCode === 190 || metaCode === 10 || metaCode === 200) return { ok: false, reason: 'AUTH' };
  if (metaCode === 132000 || metaCode === 132001 || metaCode === 132012 || metaCode === 132015 || metaCode === 132016)
    return { ok: false, reason: 'TEMPLATE' };
  if (metaCode === 131026 || metaCode === 131030 || metaCode === 131021) return { ok: false, reason: 'UNDELIVERABLE' };
  if (metaCode === 4 || metaCode === 80007 || metaCode === 130429 || metaCode === 131048 || metaCode === 131056)
    return { ok: false, reason: 'RATE_LIMITED' };
  return { ok: false, reason: 'UNKNOWN' };
}
