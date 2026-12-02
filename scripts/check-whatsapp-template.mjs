// Shows the real structure of the WhatsApp OTP template, so the code sends it correctly.
// Reads .env.local / .env. Prints no secrets.
//
//   node scripts/check-whatsapp-template.mjs
import { readFileSync, existsSync } from 'node:fs';

for (const file of ['.env', '.env.local']) {
  if (!existsSync(file)) continue;
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && m[2] !== '') process.env[m[1]] = m[2].replace(/^"|"$/g, '');
  }
}

const token = process.env.WHATSAPP_ACCESS_TOKEN;
const wabaId = process.env.WHATSAPP_BUSINESS_ACCOUNT_ID;
const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID;
const version = process.env.WHATSAPP_API_VERSION || 'v27.0';
const name = process.env.WHATSAPP_OTP_TEMPLATE_NAME || 'vasantham_login_otp';
const configuredLang = process.env.WHATSAPP_OTP_TEMPLATE_LANGUAGE || 'en_US';

if (!token || !wabaId) {
  console.error('Set WHATSAPP_ACCESS_TOKEN and WHATSAPP_BUSINESS_ACCOUNT_ID in .env.local first.');
  process.exit(1);
}

const auth = { headers: { Authorization: `Bearer ${token}` } };
const base = `https://graph.facebook.com/${version}`;

const tpl = await fetch(
  `${base}/${wabaId}/message_templates?name=${encodeURIComponent(name)}&fields=name,status,category,language,components`,
  auth
).then((r) => r.json());

if (tpl.error) {
  console.error('Meta API error:', tpl.error.code, tpl.error.message);
  process.exit(1);
}
if (!tpl.data?.length) {
  console.error(`No template named "${name}" in this WhatsApp Business Account.`);
  process.exit(1);
}

for (const t of tpl.data) {
  console.log(`\nTemplate: ${t.name}`);
  console.log(`  status:   ${t.status}${t.status === 'APPROVED' ? '' : '   <-- must be APPROVED before OTPs can be sent'}`);
  console.log(`  category: ${t.category}${t.category === 'AUTHENTICATION' ? '' : '   <-- should be AUTHENTICATION'}`);
  console.log(`  language: ${t.language}${t.language === configuredLang ? '   (matches WHATSAPP_OTP_TEMPLATE_LANGUAGE)' : `   <-- set WHATSAPP_OTP_TEMPLATE_LANGUAGE=${t.language}`}`);
  for (const c of t.components || []) {
    if (c.type === 'BUTTONS') {
      for (const b of c.buttons || []) console.log(`  button:   ${b.type} ${b.otp_type || ''} "${b.text || ''}"`);
    } else {
      console.log(`  ${c.type.toLowerCase()}: ${c.text ? JSON.stringify(c.text) : ''}${c.add_security_recommendation ? ' (+security note)' : ''}${c.code_expiration_minutes ? ` (expires note: ${c.code_expiration_minutes} min)` : ''}`);
    }
  }
}

if (phoneId) {
  const phone = await fetch(`${base}/${phoneId}?fields=display_phone_number,verified_name,quality_rating,code_verification_status`, auth).then((r) => r.json());
  if (phone.error) console.error('\nPhone number lookup failed:', phone.error.code, phone.error.message);
  else console.log(`\nSending number: ${phone.display_phone_number} (${phone.verified_name}), quality ${phone.quality_rating}`);
}
