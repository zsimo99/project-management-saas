declare module 'geoip-lite' {
  const geoip: {
    lookup(ip: string): { country: string; city: string } | null;
  };
  export default geoip;
}
