import { isIP } from 'node:net';
import type { Request } from 'express';

const MAX_USER_AGENT_LENGTH = 512;

/** What a sign-in or refresh tells us about the device. Both values come from the client. */
export interface ClientInfo {
  ipAddress: string | null;
  userAgent: string | null;
}

/** `req.ip` honours X-Forwarded-For only for the proxies set in TRUST_PROXY. */
export function getClientInfo(req: Pick<Request, 'ip' | 'headers'>): ClientInfo {
  const ip = req.ip?.replace(/^::ffff:(?=\d+\.)/i, '') ?? '';
  return {
    ipAddress: isIP(ip) ? ip : null,
    userAgent:
      req.headers['user-agent']?.slice(0, MAX_USER_AGENT_LENGTH) || null,
  };
}

export interface DeviceInfo {
  browser: string | null;
  os: string | null;
  kind: 'desktop' | 'mobile';
}

// Order matters: most browsers also name the ones they are built on
const BROWSERS: ReadonlyArray<readonly [RegExp, string]> = [
  [/\bEdg(?:e|A|iOS)?\//, 'Edge'],
  [/\b(?:OPR|OPT|Opera)\//, 'Opera'],
  [/\bSamsungBrowser\//, 'Samsung Internet'],
  [/\b(?:Firefox|FxiOS)\//, 'Firefox'],
  [/\b(?:Chrome|CriOS|HeadlessChrome)\//, 'Chrome'],
  [/\bVersion\/[\d.]+.*\bSafari\//, 'Safari'],
];

const SYSTEMS: ReadonlyArray<readonly [RegExp, string]> = [
  [/\biPhone\b/, 'iPhone'],
  [/\biPad\b/, 'iPad'],
  [/\bAndroid\b/, 'Android'],
  [/\bWindows NT\b/, 'Windows'],
  [/\bMac OS X\b/, 'macOS'],
  [/\bCrOS\b/, 'ChromeOS'],
  [/\bLinux\b/, 'Linux'],
];

export function describeDevice(userAgent: string | null): DeviceInfo {
  const ua = userAgent ?? '';
  const match = (list: ReadonlyArray<readonly [RegExp, string]>) =>
    list.find(([pattern]) => pattern.test(ua))?.[1] ?? null;
  return {
    browser: match(BROWSERS),
    os: match(SYSTEMS),
    kind: /\b(?:Mobi|Mobile|iPad|Android)\b/.test(ua) ? 'mobile' : 'desktop',
  };
}
