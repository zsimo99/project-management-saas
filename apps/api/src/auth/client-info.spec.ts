import { describeDevice, getClientInfo } from './client-info.js';

const WEBKIT = 'AppleWebKit/537.36 (KHTML, like Gecko)';

describe('describeDevice', () => {
  it.each([
    [`Mozilla/5.0 (X11; Linux x86_64) ${WEBKIT} Chrome/140.0.0.0 Safari/537.36`, 'Chrome', 'Linux', 'desktop'],
    [`Mozilla/5.0 (Windows NT 10.0; Win64; x64) ${WEBKIT} Chrome/140.0.0.0 Safari/537.36 Edg/140.0.0.0`, 'Edge', 'Windows', 'desktop'],
    [`Mozilla/5.0 (Windows NT 10.0; Win64; x64) ${WEBKIT} Chrome/139.0.0.0 Safari/537.36 OPR/124.0.0.0`, 'Opera', 'Windows', 'desktop'],
    ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15', 'Safari', 'macOS', 'desktop'],
    ['Mozilla/5.0 (X11; Ubuntu; Linux x86_64; rv:143.0) Gecko/20100101 Firefox/143.0', 'Firefox', 'Linux', 'desktop'],
    ['Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/140.0.0.0 Mobile/15E148 Safari/604.1', 'Chrome', 'iPhone', 'mobile'],
    [`Mozilla/5.0 (Linux; Android 15; SM-S931B) ${WEBKIT} SamsungBrowser/28.0 Chrome/130.0.0.0 Mobile Safari/537.36`, 'Samsung Internet', 'Android', 'mobile'],
    ['curl/8.0', null, null, 'desktop'],
    [null, null, null, 'desktop'],
  ])('%s', (ua, browser, os, kind) => {
    expect(describeDevice(ua)).toEqual({ browser, os, kind });
  });
});

describe('getClientInfo', () => {
  it('unwraps IPv4, limits the user agent, and rejects invalid addresses', () => {
    expect(
      getClientInfo({ ip: '::ffff:203.0.113.7', headers: { 'user-agent': 'x'.repeat(2000) } }),
    ).toEqual({ ipAddress: '203.0.113.7', userAgent: 'x'.repeat(512) });
    expect(getClientInfo({ ip: '::1', headers: {} })).toEqual({ ipAddress: '::1', userAgent: null });
    expect(getClientInfo({ ip: 'nope', headers: {} }).ipAddress).toBeNull();
  });
});
