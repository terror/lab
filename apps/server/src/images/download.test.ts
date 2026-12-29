import { expect, test } from 'bun:test';

import { png } from '../../test/computer';
import { pictureSite, servePictures } from '../../test/pictures';
import { downloadPicture } from './download';

const large = new Uint8Array(png);

new DataView(large.buffer).setUint32(16, 10_000);
new DataView(large.buffer).setUint32(20, 10_000);

const pages: Record<string, () => Response> = {
  '/around': () => Response.redirect('/around'),
  '/bar': () =>
    new Response('bar', { headers: { 'content-type': 'image/png' } }),
  '/foo.png': () => new Response(png),
  '/inside': () => Response.redirect('http://127.0.0.1/foo.png'),
  '/large.png': () => new Response(large),
  '/local': () => Response.redirect('file:///foo.png'),
  '/moved': () => Response.redirect('/foo.png'),
};

function download(path: string) {
  return downloadPicture(`${pictureSite}${path}`, undefined).then(
    ({ content, mimeType }) => [mimeType, Buffer.from(content).equals(png)],
    (error: Error) => error.message
  );
}

test('pictures download from public addresses only', async () => {
  servePictures(
    (path) => pages[path]?.() ?? new Response(null, { status: 404 })
  );

  expect({
    around: await download('/around'),
    inside: await download('/inside'),
    large: await download('/large.png'),
    local: await download('/local'),
    missing: await download('/baz.png'),
    moved: await download('/moved'),
    page: await download('/bar'),
  }).toEqual({
    around: 'The address redirects too many times.',
    inside: 'Lab can only reach public internet addresses',
    large: 'The image at http://192.0.2.1/large.png is too large to show.',
    local: 'Only http and https addresses can be opened.',
    missing: 'Unable to load http://192.0.2.1/baz.png (404).',
    moved: ['image/png', true],
    page: 'http://192.0.2.1/bar is not a PNG, JPEG, GIF, or WebP image.',
  });
});
