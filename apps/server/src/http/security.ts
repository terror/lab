import { createHash } from 'node:crypto';

function hash(source: string) {
  return `'sha256-${createHash('sha256').update(source).digest('base64')}'`;
}

export function inlineScriptHashes(html: string) {
  return [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(
    ([, source = '']) => hash(source)
  );
}

export function contentSecurityPolicy(
  html: string,
  dsn?: string,
  frameAncestors: string[] = ["'none'"]
) {
  return {
    baseUri: ["'self'"],
    connectSrc: [
      "'self'",
      'blob:',
      'data:',
      'https://tiles.openfreemap.org',
      ...(dsn ? [new URL(dsn).origin] : []),
    ],
    defaultSrc: ["'self'"],
    fontSrc: ["'self'", 'data:'],
    formAction: ["'self'"],
    frameAncestors,
    imgSrc: ["'self'", 'data:', 'blob:', 'https://lh3.googleusercontent.com'],
    mediaSrc: [
      "'self'",
      'https://github.com',
      'https://github-production-user-asset-6210df.s3.amazonaws.com',
    ],
    objectSrc: ["'none'"],
    scriptSrc: ["'self'", "'wasm-unsafe-eval'", ...inlineScriptHashes(html)],
    styleSrc: ["'self'", "'unsafe-inline'"],
    workerSrc: ["'self'", 'blob:'],
  };
}

export const docsScript = {
  integrity:
    'sha384-DXupxC0wR1MllQMEexwTowkgKaBvZGJuwz+TU+7cHC09aC+q5vPMiJS2TW3GWjPN',
  src: 'https://cdn.jsdelivr.net/npm/@scalar/api-reference@1.81.0/dist/browser/standalone.js',
};

export function docsSecurityPolicy(html: string) {
  return {
    connectSrc: ["'self'"],
    defaultSrc: ["'self'"],
    fontSrc: ["'self'", 'data:', 'https://fonts.scalar.com'],
    frameAncestors: ["'none'"],
    imgSrc: ["'self'", 'data:'],
    objectSrc: ["'none'"],
    scriptSrc: ["'self'", docsScript.src, ...inlineScriptHashes(html)],
    styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.scalar.com'],
  };
}
