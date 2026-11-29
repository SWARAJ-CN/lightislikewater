export const donationPresets = Object.freeze([10, 50, 100, 999]);

export function supportsUpiApp(device = globalThis.navigator) {
  if (!device) return false;
  const hints = device.userAgentData;
  const agent = device.userAgent || '';
  if (hints?.mobile || /^(Android|iOS|iPadOS)$/i.test(hints?.platform || '')) return true;
  if (/\b(Android|iPhone|iPad|iPod)\b/i.test(agent)) return true;
  // iPadOS can report desktop Safari's platform and user agent.
  return (device.platform === 'MacIntel' || /\bMacintosh\b/.test(agent)) && device.maxTouchPoints > 1;
}

// Keep the decimal amount as text all the way to the payment app.
export function normalizeAmount(value) {
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || Math.abs(value) > Number.MAX_SAFE_INTEGER) return null;
  } else if (typeof value !== 'string') return null;
  const raw = String(value).trim();
  if (!/^\d*(?:[.,]\d{0,2})?$/.test(raw) || !/[1-9]/.test(raw)) return null;
  const [rupees, paise = ''] = raw.split(/[.,]/);
  return (rupees.replace(/^0+/, '') || '0') + '.' + paise.padEnd(2, '0');
}

// Use the recipient details from the supplied QR. The browser hands the
// request to the installed payment app, which handles review and confirmation.
export function donationUri(value) {
  const amount = normalizeAmount(value);
  if (!amount) return null;
  const payee = encodeURIComponent('swarajcn774@okicici');
  const name = encodeURIComponent('Swaraj Cn');
  return `upi://pay?pa=${payee}&pn=${name}&am=${amount}&cu=INR`;
}
