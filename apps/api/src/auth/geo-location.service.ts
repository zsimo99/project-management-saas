import { BlockList, isIP } from 'node:net';
import { Injectable, Logger } from '@nestjs/common';

const LOCAL_ADDRESSES = new BlockList();
for (const [address, prefix] of [
  ['127.0.0.0', 8],
  ['10.0.0.0', 8],
  ['172.16.0.0', 12],
  ['192.168.0.0', 16],
  ['169.254.0.0', 16],
] as const) {
  LOCAL_ADDRESSES.addSubnet(address, prefix, 'ipv4');
}
LOCAL_ADDRESSES.addAddress('::1', 'ipv6');
LOCAL_ADDRESSES.addSubnet('fc00::', 7, 'ipv6');
LOCAL_ADDRESSES.addSubnet('fe80::', 10, 'ipv6');

type Lookup = (ip: string) => { country: string; city: string } | null;

/**
 * Approximate place for an IP address, from a database bundled with geoip-lite:
 * addresses are never sent to another service.
 */
@Injectable()
export class GeoLocationService {
  private readonly logger = new Logger(GeoLocationService.name);
  private readonly countries = new Intl.DisplayNames('en', { type: 'region' });
  private lookup?: Promise<Lookup>;

  /** Null when the address is missing or the database does not know it. */
  async locate(ip: string | null): Promise<string | null> {
    const version = isIP(ip ?? '');
    if (!ip || version === 0) {
      return null;
    }
    if (LOCAL_ADDRESSES.check(ip, version === 4 ? 'ipv4' : 'ipv6')) {
      return 'Local network';
    }
    try {
      // Loaded on first use: the data takes around 100 MB of memory
      this.lookup ??= import('geoip-lite').then(
        (m) => (address) => m.default.lookup(address),
      );
      const place = (await this.lookup)(ip);
      if (!place?.country) {
        return null;
      }
      const country = this.countries.of(place.country) ?? place.country;
      return place.city ? `${place.city}, ${country}` : country;
    } catch (err) {
      this.lookup = undefined;
      this.logger.warn(`IP lookup failed: ${String(err)}`);
      return null;
    }
  }
}
