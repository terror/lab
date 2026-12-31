import { mock } from 'bun:test';
import dns from 'node:dns/promises';

const { lookup } = dns;

void mock.module('node:dns/promises', () => ({
  ...dns,
  lookup: (host: string, options: { all: true }) =>
    host === 'localhost'
      ? lookup(host, options)
      : Promise.reject(new Error(`${host} is not looked up in tests`)),
}));
