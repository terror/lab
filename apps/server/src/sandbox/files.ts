import { assertNever } from '@lab/protocol/assert';

import { decodeText } from '../core/text';
import { inOrder } from '../core/turns';
import { type Computer, resolvePath, shownPath } from './chat-computer';

export const MAX_READ_BYTES = 5_000_000;

export const MAX_SAVE_BYTES = 100_000_000;

export function readFile(computer: Computer, path: string, limit: number) {
  return computer.provider.read(
    computer,
    resolvePath(computer, path),
    limit + 1
  );
}

const BYTE_ORDER_MARK = '\uFEFF';

function byteOrderMark(content: Uint8Array) {
  const start = Buffer.from(content.subarray(0, 3)).toString('utf8');

  return start === BYTE_ORDER_MARK ? BYTE_ORDER_MARK : '';
}

export function isPdf(content: Uint8Array) {
  return Buffer.from(content.subarray(0, 5)).toString('latin1') === '%PDF-';
}

export type UnreadableFile =
  | { content: Uint8Array; kind: 'binary'; size: number }
  | { content: Uint8Array; kind: 'large'; limit: number };

export function missing(target: string) {
  return `No file at ${target}.`;
}

export function unreadable(target: string, file: UnreadableFile) {
  switch (file.kind) {
    case 'binary':
      return `${target} is a binary file of ${file.size} bytes. Save it to the library with sandbox_save to share it.`;
    case 'large':
      return `${target} is over ${file.limit} bytes, too large to read. Look at parts of it with sandbox_exec, for example with head or grep.`;
    default:
      return assertNever(file);
  }
}

type ComputerFile =
  | UnreadableFile
  | { kind: 'text'; mark: string; text: string };

export async function readComputerFile(
  computer: Computer,
  path: string
): Promise<ComputerFile | undefined> {
  const content = await readFile(computer, path, MAX_READ_BYTES);

  if (!content) {
    return undefined;
  }

  if (content.byteLength > MAX_READ_BYTES) {
    return { content, kind: 'large', limit: MAX_READ_BYTES };
  }

  const text = isPdf(content) ? undefined : decodeText(content);

  return text === undefined
    ? { content, kind: 'binary', size: content.byteLength }
    : { kind: 'text', mark: byteOrderMark(content), text };
}

export function changingFile<T>(
  computer: Computer,
  path: string,
  signal: AbortSignal | undefined,
  change: () => Promise<T>
) {
  const place = computer.mac ? 'mac' : 'cloud';

  const target = resolvePath(computer, path);

  return inOrder(`${place} ${computer.ownerId} ${target}`, () => {
    signal?.throwIfAborted();

    return change();
  });
}

export async function writeFile(
  computer: Computer,
  path: string,
  content: string
) {
  const target = resolvePath(computer, path);

  const bytes = new TextEncoder().encode(content);

  await computer.provider.write(computer, target, bytes);

  return { path: shownPath(computer, target), size: bytes.byteLength };
}
