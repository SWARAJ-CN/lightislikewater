import test from 'node:test';
import assert from 'node:assert/strict';
import {donationPresets, donationUri, normalizeAmount, supportsUpiApp} from '../client/src/components/donation/payment.js';

test('offer an app handoff on mobile platforms, including desktop-mode iPadOS', () => {
  for (const device of [
    {userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 7) Mobile Safari/537.36'},
    {userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)'},
    {userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X)', platform: 'MacIntel', maxTouchPoints: 5},
    {userAgentData: {mobile: false, platform: 'Android'}},
    {userAgentData: {mobile: true}}
  ]) assert.equal(supportsUpiApp(device), true);
  for (const device of [
    {platform: 'MacIntel', maxTouchPoints: 0, standalone: true},
    {userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', maxTouchPoints: 10, standalone: true},
    {userAgent: 'Mozilla/5.0 (X11; Linux x86_64)', userAgentData: {mobile: false, platform: 'Linux'}},
    {}, null
  ]) assert.equal(supportsUpiApp(device), false);
});

test('build UPI requests for each preset and preserve exact custom rupees and paise', () => {
  assert.deepEqual(donationPresets, [10, 50, 100, 999]);
  const custom = [[' .5 ', '0.50'], ['0.01', '0.01'], ['1,50', '1.50'],
    ['000120.2', '120.20'], ['123456789012345.67', '123456789012345.67']];
  for (const [input, amount] of [...donationPresets.map(n => [n, n + '.00']), ...custom]) {
    assert.equal(normalizeAmount(input), amount);
    const uri = new URL(donationUri(input));
    assert.equal(uri.protocol, 'upi:');
    assert.equal(uri.host, 'pay');
    assert.deepEqual(Object.fromEntries(uri.searchParams), {
      pa: 'swarajcn774@okicici', pn: 'Swaraj Cn', am: amount, cu: 'INR'
    });
  }
});

test('invalid amounts cannot produce a payment link', () => {
  for (const value of ['', '.', '0', '00.00', '-1', '+10', '1e2', '10.001', '1,000', '1,2.3',
    '1&pa=other', '₹10', null, {}, NaN, Infinity]) {
    assert.equal(normalizeAmount(value), null);
    assert.equal(donationUri(value), null);
  }
});
