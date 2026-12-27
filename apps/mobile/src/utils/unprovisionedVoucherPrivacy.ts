/** Until the server has an explicit, current issued-credential contract, no
 * app booking/voucher may persist or display a raw PIN, OTP, Wi-Fi secret or
 * synthetic check-in code. Service attributes are an arbitrary vendor schema;
 * they may contain credentials under unknown field names, so omit that object
 * entirely from traveler/booking snapshots. Keep ordinary booking reference,
 * amount, dates, status, service name and public business fields unchanged. */
const privateKeys = new Set([
  'attributes',
  'fulfillmentpayload',
  'credentials',
  'credential',
  'credentialpayload',
  'vaultpin',
  'doorpin',
  'lockpin',
  'pin',
  'passcode',
  'accesscode',
  'doorcode',
  'lockcode',
  'ridestartotp',
  'rideendotp',
  'otp',
  'startotp',
  'endotp',
  'verificationcode',
  'wifipassword',
  'wifissid',
  'wificredential',
  'wificredentials',
  'wifikey',
  'checkincode',
  'checkinpin',
  'checkinotp',
  'checkincredentials',
  'qrcode',
  'qrreference',
  'checkininstructions',
  'accessinstructions',
  'exactaddress',
  'driverphone',
  'deliveryinstructions',
  'secret',
  'password',
  'proto',
  'constructor',
  'prototype',
]);

export function redactUnprovisionedVoucher<T>(input: T): T {
  if (input == null || typeof input !== 'object') return input;
  if (Array.isArray(input)) return input.map(redactUnprovisionedVoucher) as T;
  if (input instanceof Date) return input;
  const clean: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
    const normalized = key.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (privateKeys.has(normalized)) continue;
    clean[key] = redactUnprovisionedVoucher(value);
  }
  return clean as T;
}
