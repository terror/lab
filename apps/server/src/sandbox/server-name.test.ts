import { expect, test } from 'bun:test';

import { readServerName } from './server-name';

function vector(size: 1 | 2 | 3, ...parts: Uint8Array[]) {
  const body = Buffer.concat(parts);

  const length = Buffer.alloc(size);

  length.writeUIntBE(body.byteLength, 0, size);

  return Buffer.concat([length, body]);
}

function name(value: string) {
  return Buffer.concat([
    Buffer.from([0, 0]),
    vector(2, vector(2, Buffer.from([0]), vector(2, Buffer.from(value)))),
  ]);
}

function hello(...extensions: Uint8Array[]) {
  const body = [
    Buffer.alloc(34),
    vector(1),
    vector(2),
    vector(1),
    vector(2, ...extensions),
  ];

  return Buffer.concat([
    Buffer.from([22, 3, 1]),
    vector(2, Buffer.from([1]), vector(3, ...body)),
  ]);
}

test('a site is named once, in the open', () => {
  const encrypted = Buffer.concat([Buffer.from([0xfe, 0x0d]), vector(2)]);

  expect({
    encrypted: readServerName(hello(name('foo.com'), encrypted)),
    named: readServerName(hello(name('Foo.com'))),
    plain: readServerName(Buffer.from('GET / HTTP/1.1')),
    twice: readServerName(hello(name('foo.com'), name('bar.com'))),
    unnamed: readServerName(hello()),
  }).toEqual({
    encrypted: undefined,
    named: 'foo.com',
    plain: undefined,
    twice: undefined,
    unnamed: undefined,
  });
});
