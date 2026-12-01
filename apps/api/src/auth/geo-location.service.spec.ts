import { GeoLocationService } from './geo-location.service.js';

describe('GeoLocationService', () => {
  const geo = new GeoLocationService();

  it('names the country of a public address', async () => {
    expect(await geo.locate('8.8.8.8')).toContain('United States');
  });

  it.each(['127.0.0.1', '::1', '192.168.1.5', 'fe80::1'])(
    'recognizes the local address %s',
    async (ip) => {
      expect(await geo.locate(ip)).toBe('Local network');
    },
  );

  it.each([null, 'nope'])('has no location for %s', async (ip) => {
    expect(await geo.locate(ip)).toBeNull();
  });
});
