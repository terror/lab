import { expect, test } from 'bun:test';

import { parseAddress } from './address';

test.each([
  ['lab.example.com', 'https://lab.example.com'],
  [' https://lab.example.com/c/4?foo=bar ', 'https://lab.example.com'],
  ['localhost:3000', 'http://localhost:3000'],
  ['192.168.1.20:3000', 'https://192.168.1.20:3000'],
  ['https://foo.local', 'https://foo.local'],
])('%s opens %s', (typed, origin) => {
  expect(parseAddress(typed)).toBe(origin);
});

test.each(['', 'lab', '[::1]:3000', 'ftp://lab.example.com', 'a b.com'])(
  '“%s” is no address',
  (typed) => {
    expect(() => parseAddress(typed)).toThrow('such as lab.example.com');
  }
);

test.each([
  'http://lab.example.com',
  'http://192.168.1.20',
  'http://foo.local',
])('%s would send the session unencrypted', (typed) => {
  expect(() => parseAddress(typed)).toThrow('starts with https');
});
