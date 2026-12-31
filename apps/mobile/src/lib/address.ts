const THIS_COMPUTER = new Set(['127.0.0.1', '[::1]', 'localhost']);

function parse(text: string) {
  try {
    return new URL(text);
  } catch {
    return undefined;
  }
}

function withScheme(text: string) {
  if (text.includes('://')) {
    return parse(text);
  }

  const secure = parse(`https://${text}`);

  return secure && THIS_COMPUTER.has(secure.hostname)
    ? parse(`http://${text}`)
    : secure;
}

export function parseAddress(typed: string) {
  const url = withScheme(typed.trim());

  if (
    !url ||
    !/^https?:$/.test(url.protocol) ||
    !(url.hostname.includes('.') || THIS_COMPUTER.has(url.hostname))
  ) {
    throw new Error('Enter an address such as lab.example.com');
  }

  if (url.protocol === 'http:' && !THIS_COMPUTER.has(url.hostname)) {
    throw new Error('Lab needs an address that starts with https');
  }

  return url.origin;
}
