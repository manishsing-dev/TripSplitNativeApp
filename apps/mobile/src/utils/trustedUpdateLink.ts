/** App-update prompts must never open an arbitrary URL or a native deep link. */
export function trustedUpdateLink(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const raw = value.trim();
  if (!raw || raw.length > 512 || /[\s\\%@#]/.test(raw)) return null;
  if (/^https:\/\/(?:www\.)?wakeru\.net\/(?:download\/?)?$/.test(raw))
    return raw;
  if (raw === 'https://wakeru.net' || raw === 'https://www.wakeru.net')
    return `${raw}/`;
  if (
    raw === 'https://play.google.com/store/apps/details?id=com.wakeru.tripsplit'
  )
    return raw;
  const release =
    /^https:\/\/github\.com\/(?:wakeru-app\/releases|manishsing-dev\/TripSplitNativeApp)\/releases(?:\/(?:latest(?:\/download\/[a-zA-Z0-9._-]+\.apk)?|tag\/[a-zA-Z0-9._-]+|download\/[a-zA-Z0-9._-]+\/[a-zA-Z0-9._-]+\.apk))?\/?$/;
  if (
    release.test(raw) &&
    !raw.split('/').some(part => part === '.' || part === '..')
  )
    return raw;
  return null;
}

/** Android-only channels must never masquerade as web or iOS releases. */
export function trustedReleaseLink(
  value: unknown,
  platform: unknown,
): string | null {
  const link = trustedUpdateLink(value);
  if (!link || !['android', 'ios', 'web'].includes(String(platform)))
    return null;
  if (platform === 'android') return link;
  return /^https:\/\/(?:www\.)?wakeru\.net\//.test(link) ? link : null;
}
