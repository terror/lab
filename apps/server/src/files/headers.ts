const sandboxed =
  "sandbox; default-src 'none'; img-src data:; media-src data:; style-src 'unsafe-inline'";

export function fileHeaders(mimeType: string, kept = true) {
  return {
    'cache-control': kept ? 'private, max-age=31536000, immutable' : 'no-store',
    'content-type': mimeType,
    vary: 'cookie',
    'x-content-type-options': 'nosniff',
    ...(mimeType !== 'application/pdf' && {
      'content-security-policy': sandboxed,
    }),
  };
}
