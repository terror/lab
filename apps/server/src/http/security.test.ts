import { EXTENSION_ANCESTORS } from '@lab/protocol/extension';
import { expect, test } from 'bun:test';

import { signIn } from '../../test/auth';
import app from '../app';
import { contentSecurityPolicy } from './security';

test('inline scripts are allowed by hash', () => {
  expect(contentSecurityPolicy('<script>foo</script>').scriptSrc).toEqual([
    "'self'",
    "'wasm-unsafe-eval'",
    "'sha256-LCa0a2j/xo/5m0U8HTBBNBNCLXBkg7+g+YpeiGJm564='",
  ]);
});

test('Google profile pictures can load', () => {
  expect(contentSecurityPolicy('').imgSrc).toEqual([
    "'self'",
    'data:',
    'blob:',
    'https://lh3.googleusercontent.com',
  ]);
});

test('the changelog’s videos can load', () => {
  expect(contentSecurityPolicy('').mediaSrc).toEqual([
    "'self'",
    'https://github.com',
    'https://github-production-user-asset-6210df.s3.amazonaws.com',
  ]);
});

test('the page connects only to Lab, the map’s host and where errors go', () => {
  const own = ["'self'", 'blob:', 'data:', 'https://tiles.openfreemap.org'];

  expect(
    [undefined, 'https://foo@bar.example/1'].map(
      (dsn) => contentSecurityPolicy('', dsn).connectSrc
    )
  ).toEqual([own, [...own, 'https://bar.example']]);
});

test('responses carry security headers', async () => {
  const response = await app.request('/api/version');

  expect({
    frame: response.headers.get('x-frame-options'),
    permissions: response.headers.get('permissions-policy'),
    policy: response.headers.get('content-security-policy')?.split('; ')[0],
    referrer: response.headers.get('referrer-policy'),
    sniff: response.headers.get('x-content-type-options'),
    transport: response.headers.get('strict-transport-security'),
  }).toEqual({
    frame: 'DENY',
    permissions:
      'bluetooth=(), camera=(), clipboard-read=(), clipboard-write=(self), display-capture=(), geolocation=(self), hid=(), idle-detection=(), microphone=(self), midi=(), payment=(), screen-wake-lock=(self), serial=(), usb=()',
    policy: "base-uri 'self'",
    referrer: 'strict-origin-when-cross-origin',
    sniff: 'nosniff',
    transport: 'max-age=31536000; includeSubDomains',
  });
});

test('only Lab’s extension can frame its pages, and none that hand out access', async () => {
  const paths = ['/', '/c/1', '/connect', '/terminal', '/api/version'];

  const ancestors = await Promise.all(
    paths.map(async (path) =>
      (await app.request(path)).headers
        .get('content-security-policy')
        ?.split('; ')
        .find((directive) => directive.startsWith('frame-ancestors'))
    )
  );

  const extension = `frame-ancestors ${EXTENSION_ANCESTORS.join(' ')}`;
  const nobody = "frame-ancestors 'none'";

  expect(ancestors).toEqual([extension, extension, nobody, nobody, nobody]);
});

test('the API docs load one pinned script', async () => {
  const response = await app.request('/api/docs', { headers: await signIn() });

  const html = await response.text();

  expect({
    policy: response.headers.get('content-security-policy'),
    scripts: Array.from(html.matchAll(/<script[^>]*src=[^>]*>/g), ([tag]) =>
      tag.replaceAll(/\s+/g, ' ')
    ),
  }).toEqual({
    policy:
      "connect-src 'self'; default-src 'self'; font-src 'self' data: https://fonts.scalar.com; frame-ancestors 'none'; img-src 'self' data:; object-src 'none'; script-src 'self' https://cdn.jsdelivr.net/npm/@scalar/api-reference@1.81.0/dist/browser/standalone.js 'sha256-PMypj2ALKA7a1VrGWovFCq+XBwBF0M42o0K0hAeModE='; style-src 'self' 'unsafe-inline' https://fonts.scalar.com",
    scripts: [
      '<script crossorigin="anonymous" integrity="sha384-DXupxC0wR1MllQMEexwTowkgKaBvZGJuwz+TU+7cHC09aC+q5vPMiJS2TW3GWjPN" src="https://cdn.jsdelivr.net/npm/@scalar/api-reference@1.81.0/dist/browser/standalone.js" >',
    ],
  });
});
