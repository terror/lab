import { expect, test } from 'bun:test';

import { png } from '../../test/computer';
import { previewPicture } from './pictures';

const padding = Buffer.alloc(1_000);

const gif = Buffer.from(
  'R0lGODlhAQABAPAAAP8AAAAAACH5BAAAAAAALAAAAAABAAEAAAICRAEAOw==',
  'base64'
);

const animatedWebp = Buffer.from(
  'UklGRoQAAABXRUJQVlA4WAoAAAACAAAAAQAAAQAAQU5JTQYAAAD/////AABBTk1GKAAAAAAAAAAAAAEAAAEAAMgAAAJWUDhMDwAAAC8BQAAABxD9j/4HIqL/AQBBTk1GKAAAAAAAAAAAAAEAAAEAAMgAAABWUDhMDwAAAC8BQAAABxDR//4HIqL/AQA=',
  'base64'
);

const animationControl = Buffer.from(
  '000000086163544c0000000100000000b42de9a0',
  'hex'
);

const sideways = Buffer.from(
  'ffe1002245786966000049492a0008000000010012010300010000000600000000000000',
  'hex'
);

function sized(width: number, height: number) {
  return new Bun.Image(png).resize(width, height);
}

async function size(content: Uint8Array) {
  const { height, width } = await new Bun.Image(content).metadata();

  return [width, height];
}

function pixel(content: Uint8Array) {
  return new Bun.Image(content).resize(1, 1).png().buffer();
}

test('previews are upright, see-through and never larger than the picture', async () => {
  const jpeg = await sized(1536, 1024).jpeg().buffer();

  const rotated = Buffer.concat([
    jpeg.subarray(0, 2),
    sideways,
    jpeg.subarray(2),
  ]);

  const large = await sized(3072, 1024).png().buffer();
  const little = await sized(600, 400).png().buffer();

  const [wide, small, upright] = await Promise.all([
    previewPicture(large, 'image/png'),
    previewPicture(little, 'image/png'),
    previewPicture(rotated, 'image/jpeg'),
  ]);

  expect({
    pixel: await pixel(wide.content),
    sizes: await Promise.all(
      [wide, small, upright].map(({ content }) => size(content))
    ),
    types: [wide.type, small.type, upright.type],
  }).toEqual({
    pixel: await pixel(png),
    sizes: [
      [1536, 512],
      [600, 400],
      [512, 768],
    ],
    types: ['image/webp', 'image/webp', 'image/webp'],
  });
});

test('pictures that move, can’t be read or are already small stay as they are', async () => {
  const still = await sized(600, 400).png().buffer();

  const pictures = [
    { content: Buffer.concat([gif, padding]), type: 'image/gif' },
    { content: Buffer.concat([animatedWebp, padding]), type: 'image/webp' },
    {
      content: Buffer.concat([
        still.subarray(0, 33),
        animationControl,
        still.subarray(33),
      ]),
      type: 'image/png',
    },
    { content: still.subarray(0, 60), type: 'image/png' },
    { content: Buffer.from('foo'), type: 'image/png' },
    { content: png, type: 'image/png' },
  ];

  expect(
    await Promise.all(
      pictures.map(({ content, type }) => previewPicture(content, type))
    )
  ).toEqual(pictures);
});
