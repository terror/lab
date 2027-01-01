import { Inflate } from 'fflate';

const DIRECTORY_END = 0x06054b50;

const DIRECTORY_END_BYTES = 22;

const DIRECTORY_ENTRY_BYTES = 46;

const FILE_HEADER_BYTES = 30;

const MAX_COMMENT_BYTES = 65_535;

const MAX_UNPACKED_BYTES = 200_000_000;

const PIECE_BYTES = 16_384;

export class UnpackedTooLargeError extends Error {}

type Entry = { method: number; offset: number; size: number };

function view(bytes: Uint8Array) {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}

function directoryEnd(tail: DataView) {
  for (
    let offset = tail.byteLength - DIRECTORY_END_BYTES;
    offset >= 0;
    offset -= 1
  ) {
    if (tail.getUint32(offset, true) === DIRECTORY_END) {
      return offset;
    }
  }

  throw new Error('Unable to find the zip directory');
}

function directory(file: Uint8Array) {
  const from = Math.max(
    0,
    file.byteLength - DIRECTORY_END_BYTES - MAX_COMMENT_BYTES
  );

  const tail = view(file.subarray(from));

  const end = directoryEnd(tail);
  const start = tail.getUint32(end + 16, true);

  const records = view(
    file.subarray(start, start + tail.getUint32(end + 12, true))
  );

  const entries = new Map<string, Entry>();

  let offset = 0;

  for (let left = tail.getUint16(end + 10, true); left > 0; left -= 1) {
    const nameLength = records.getUint16(offset + 28, true);

    const name = String.fromCodePoint(
      ...new Uint8Array(
        records.buffer,
        records.byteOffset + offset + DIRECTORY_ENTRY_BYTES,
        nameLength
      )
    );

    entries.set(name.toLowerCase(), {
      method: records.getUint16(offset + 10, true),
      offset: records.getUint32(offset + 42, true),
      size: records.getUint32(offset + 20, true),
    });

    offset +=
      DIRECTORY_ENTRY_BYTES +
      nameLength +
      records.getUint16(offset + 30, true) +
      records.getUint16(offset + 32, true);
  }

  return entries;
}

function* pieces(data: Uint8Array) {
  for (let start = 0; start < data.byteLength; start += PIECE_BYTES) {
    yield data.subarray(start, start + PIECE_BYTES);
  }
}

function* inflate(data: Uint8Array) {
  const chunks = new Array<Uint8Array>();
  const stream = new Inflate((chunk) => chunks.push(chunk));

  let left = data.byteLength;

  for (const piece of pieces(data)) {
    left -= piece.byteLength;
    stream.push(piece, left === 0);

    yield* chunks.splice(0);
  }
}

function unpack(data: Uint8Array, method: number) {
  if (method === 0) {
    return pieces(data);
  }

  if (method === 8) {
    return inflate(data);
  }

  throw new Error(`Unable to unpack zip method ${method}`);
}

export async function openZip(blob: Pick<Blob, 'arrayBuffer'>) {
  const file = new Uint8Array(await blob.arrayBuffer());

  const entries = directory(file);

  let unpacked = 0;

  return async function* read(path: string) {
    const entry = entries.get(path.toLowerCase());

    if (!entry) {
      return;
    }

    const header = view(
      file.subarray(entry.offset, entry.offset + FILE_HEADER_BYTES)
    );

    const start =
      entry.offset +
      FILE_HEADER_BYTES +
      header.getUint16(26, true) +
      header.getUint16(28, true);

    const decoder = new TextDecoder('utf-8', { fatal: true });

    for (const chunk of unpack(
      file.subarray(start, start + entry.size),
      entry.method
    )) {
      unpacked += chunk.byteLength;

      if (unpacked > MAX_UNPACKED_BYTES) {
        throw new UnpackedTooLargeError('Too much to unpack');
      }

      yield decoder.decode(chunk, { stream: true });
    }

    yield decoder.decode();
  };
}
