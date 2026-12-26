// Only our own code runs, and it may talk only to our own server. Even if someone managed to slip a script into a page,
// it could not send a login or a customer's data anywhere else. (Next.js starts its pages with small inline scripts, so those stay allowed.)
const api = (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8787').replace(/\/$/, '');
const csp = ["default-src 'self'", `script-src 'self' 'unsafe-inline'${process.env.NODE_ENV === 'development' ? " 'unsafe-eval'" : ''}`, "style-src 'self' 'unsafe-inline'", `img-src 'self' data: blob: ${api}`, "font-src 'self' data:",
  `connect-src 'self' blob: ${api}`, "frame-src 'self' blob:", "worker-src 'self'", "manifest-src 'self'", "object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'"].join('; ');

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // The Windows demo app runs the website from its own small server (NEXT_OUTPUT=standalone); normal builds are unchanged.
  ...(process.env.NEXT_OUTPUT === 'standalone' ? { output: 'standalone' } : {}),
  poweredByHeader: false,
  async headers() {
    return [{
      source: '/(.*)',
      headers: [
        ...(process.env.NEXT_OUTPUT === 'standalone' ? [] : [{ key: 'Content-Security-Policy', value: csp }]),   // the shop's own server uses changing addresses
        { key: 'Strict-Transport-Security', value: 'max-age=31536000' },
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        { key: 'X-Frame-Options', value: 'DENY' },
        { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(self)' },
      ],
    }];
  },
};
export default nextConfig;
