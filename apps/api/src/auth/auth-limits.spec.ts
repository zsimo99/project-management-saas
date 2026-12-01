import { networkKey } from './auth-limits.js';

describe('networkKey', () => {
  it('keeps IPv4 addresses apart', () => {
    expect(networkKey('203.0.113.7')).toBe('203.0.113.7');
    expect(networkKey(null)).toBe('unknown');
  });

  it('counts one IPv6 network as one client', () => {
    const key = networkKey('2001:db8:1:2:aaaa::1');
    expect(networkKey('2001:0db8:0001:0002:ffff:ffff:ffff:ffff')).toBe(key);
    expect(networkKey('2001:db8:1:3::1')).not.toBe(key);
    expect(networkKey('2001:db8::1')).toBe('2001:db8:0:0::/64');
    expect(networkKey('::1')).toBe('0:0:0:0::/64');
  });
});
