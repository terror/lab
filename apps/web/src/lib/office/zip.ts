const DIRECTORY_END = 0x06054b50;

const DIRECTORY_END_BYTES = 22;

const DIRECTORY_ENTRY_BYTES = 46;

const FILE_HEADER_BYTES = 30;

const MAX_COMMENT_BYTES = 65_535;

const MAX_UNPACKED_BYTES = 200_000_000;

const PIECE_BYTES = 16_384;

export class UnpackedTooLargeError extends Error {}

type Entry = { method: number; offset: number; size: number };

async function view(blob: Blob) {
  return new DataView(await blob.arrayBuffer());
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

async function directory(file: Blob) {
  const tail = await view(
    file.slice(-(DIRECTORY_END_BYTES + MAX_COMMENT_BYTES))
  );

  const end = directoryEnd(tail);
  const start = tail.getUint32(end + 16, true);

  const records = await view(
    file.slice(start, start + tail.getUint32(end + 12, true))
  );

  const entries = new Map<string, Entry>();

  let offset = 0;

  for (let left = tail.getUint16(end + 10, true); left > 0; left -= 1) {
    const nameLength = records.getUint16(offset + 28, true);

    const name = new TextDecoder('latin1').decode(
      new Uint8Array(records.buffer, offset + DIRECTORY_ENTRY_BYTES, nameLength)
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

function smallPieces() {
  return new TransformStream<Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>>({
    transform: (chunk, controller) => {
      for (let start = 0; start < chunk.byteLength; start += PIECE_BYTES) {
        controller.enqueue(chunk.subarray(start, start + PIECE_BYTES));
      }
    },
  });
}

function unpack(data: Blob, method: number) {
  if (method === 0) {
    return data.stream();
  }

  if (method === 8) {
    return data
      .stream()
      .pipeThrough(smallPieces())
      .pipeThrough(new DecompressionStream('deflate-raw'));
  }

  throw new Error(`Unable to unpack zip method ${method}`);
}

export async function openZip(file: Blob) {
  const entries = await directory(file);

  let unpacked = 0;

  return async function* read(path: string) {
    const entry = entries.get(path.toLowerCase());

    if (!entry) {
      return;
    }

    const header = await view(
      file.slice(entry.offset, entry.offset + FILE_HEADER_BYTES)
    );

    const start =
      entry.offset +
      FILE_HEADER_BYTES +
      header.getUint16(26, true) +
      header.getUint16(28, true);

    const reader = unpack(
      file.slice(start, start + entry.size),
      entry.method
    ).getReader();

    const decoder = new TextDecoder('utf-8', { fatal: true });

    try {
      for (
        let chunk = await reader.read();
        !chunk.done;
        chunk = await reader.read()
      ) {
        unpacked += chunk.value.byteLength;

        if (unpacked > MAX_UNPACKED_BYTES) {
          throw new UnpackedTooLargeError('Too much to unpack');
        }

        yield decoder.decode(chunk.value, { stream: true });
      }

      yield decoder.decode();
    } finally {
      await reader.cancel().catch(() => undefined);
    }
  };
}
