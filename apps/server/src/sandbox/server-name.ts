const HANDSHAKE = 22;

const CLIENT_HELLO = 1;

const SESSION_AT = 43;

const extension = { encrypted: 0xfe_0d, serverName: 0 };

function readVector(bytes: Buffer, at: number, size: 1 | 2) {
  const start = at + size;

  const end = start + bytes.readUIntBE(at, size);

  if (end > bytes.byteLength) {
    throw new Error('The greeting is cut off');
  }

  return { body: bytes.subarray(start, end), end };
}

export function isWhole(hello: Buffer) {
  if (hello.byteLength < 5) {
    return false;
  }

  return (
    hello[0] !== HANDSHAKE || hello.byteLength >= 5 + hello.readUInt16BE(3)
  );
}

export function readServerName(hello: Buffer) {
  const record = hello.subarray(0, 5 + hello.readUInt16BE(3));

  if (
    record[0] !== HANDSHAKE ||
    record[5] !== CLIENT_HELLO ||
    record.readUIntBE(6, 3) !== record.byteLength - 9
  ) {
    return undefined;
  }

  const session = readVector(record, SESSION_AT, 1);

  const ciphers = readVector(record, session.end, 2);

  const compression = readVector(record, ciphers.end, 1);

  const { body } = readVector(record, compression.end, 2);

  const extensions = new Map<number, Buffer>();

  for (let at = 0; at < body.byteLength;) {
    const type = body.readUInt16BE(at);

    const value = readVector(body, at + 2, 2);

    if (extensions.has(type)) {
      return undefined;
    }

    extensions.set(type, value.body);

    at = value.end;
  }

  const names = extensions.get(extension.serverName);

  if (!names || extensions.has(extension.encrypted)) {
    return undefined;
  }

  const list = readVector(names, 0, 2).body;

  const name = readVector(list, 1, 2);

  return list[0] === 0 && name.end === list.byteLength
    ? name.body.toString('latin1').toLowerCase()
    : undefined;
}
