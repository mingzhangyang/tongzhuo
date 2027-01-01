const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "form-action 'self'",
  "img-src 'self' data:",
  // 旧版 Safari 的 'self' 不包括 WebSocket。
  "connect-src 'self' ws: wss:",
].join('; ');

/** 房间连接只给本站的页面用。浏览器都会带上 Origin，脚本不带。 */
export function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get('Origin');
  return origin === null || origin === new URL(request.url).origin;
}

const HASHED_ASSET = /^\/assets\/.+-[A-Za-z0-9_-]{8,}\.[a-z0-9]+$/;

export function withSecurityHeaders(response: Response, url: URL): Response {
  const headers = new Headers(response.headers);
  const isHtml = headers.get('Content-Type')?.includes('text/html') ?? false;
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('X-Frame-Options', 'DENY');
  // 房间地址就是钥匙，不要随链接带到别的网站。
  headers.set('Referrer-Policy', 'no-referrer');
  headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()');
  if (url.protocol === 'https:') {
    headers.set('Strict-Transport-Security', 'max-age=31536000');
  }
  if (isHtml) {
    headers.set('Content-Security-Policy', CONTENT_SECURITY_POLICY);
  }
  if (response.ok) {
    headers.set('Cache-Control', HASHED_ASSET.test(url.pathname) ? 'public, max-age=31536000, immutable' : 'no-cache');
  }
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}
