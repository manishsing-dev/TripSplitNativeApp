import {
  trustedReleaseLink,
  trustedUpdateLink,
} from '../utils/trustedUpdateLink';

describe('trusted app update links', () => {
  it('accepts the official download and exact release channels', () => {
    for (const link of [
      'https://wakeru.net/download',
      'https://www.wakeru.net/',
      'https://play.google.com/store/apps/details?id=com.wakeru.tripsplit',
      'https://github.com/wakeru-app/releases/releases/latest/download/TripSplit.apk',
      'https://github.com/manishsing-dev/TripSplitNativeApp/releases/tag/v1.2.3',
    ])
      expect(trustedUpdateLink(link)).toBe(link);
  });
  it('does not use an Android APK for another platform', () => {
    const apk =
      'https://github.com/wakeru-app/releases/releases/latest/download/TripSplit.apk';
    expect(trustedReleaseLink(apk, 'android')).toBe(apk);
    expect(trustedReleaseLink(apk, 'ios')).toBeNull();
    expect(trustedReleaseLink(apk, 'web')).toBeNull();
  });
  it('rejects arbitrary, disguised, redirected and non-app deep links', () => {
    for (const link of [
      null,
      {},
      'javascript:alert(1)',
      'intent://evil',
      'file:///tmp/app.apk',
      'https://wakeru.net.evil.test/download',
      'https://wakeru.net@evil.test/download',
      'https://wakeru.net/download?next=https://evil.test',
      'https://wakeru.net/%64ownload',
      'https://wakeru.net:444/download',
      'https://wakeru.net\\@evil.test/download',
      'https://github.com/other/repo/releases/latest/download/TripSplit.apk',
      'https://github.com/wakeru-app/releases/releases/tag/..',
      'https://github.com/wakeru-app/releases/releases/latest/download/TripSplit.apk?token=x',
      'https://play.google.com/store/apps/details?id=evil.app',
      '/notifications',
    ])
      expect(trustedUpdateLink(link)).toBeNull();
  });
});
