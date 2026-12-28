import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import type { ConversationId } from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import {
  type NetworkMode,
  type SavedFile,
  defaultNetwork,
  userDocs,
} from '@lab/harness';
import { and, eq } from 'drizzle-orm';
import { posix } from 'node:path';

import { db } from '../core/db';
import { harness } from '../core/harness';
import { policy } from '../core/policy';
import { requireChat } from '../core/records';
import { decodeText } from '../core/text';
import { env } from '../env';
import { storeUpload } from '../files/storage';
import { credentials } from '../models/credentials';
import { documentTypes } from '../schemas';
import { type SearchOptions, macOf, macTools } from './mac';
import { type SandboxComputer, type SandboxProvider, quoted } from './provider';
import { vercel } from './vercel';

export const sandboxProviders = [
  {
    fields: [
      { id: 'apiKey', label: 'Access token', secret: true },
      { id: 'teamId', label: 'Team ID', secret: false },
      { id: 'projectId', label: 'Project ID', secret: false },
    ],
    id: 'vercel-sandbox',
    name: 'Vercel Sandbox',
  },
];

async function configuredVercel() {
  const credential = await credentials.read('vercel-sandbox');

  const token =
    credential?.type === 'api_key' ? credential.key : env.VERCEL_TOKEN;

  const settings = credential?.type === 'api_key' ? credential.env : undefined;

  const teamId = settings?.teamId ?? env.VERCEL_TEAM_ID;

  const projectId = settings?.projectId ?? env.VERCEL_PROJECT_ID;

  if (!credential && env.LAB_SANDBOX_PROVIDER !== 'vercel') {
    return undefined;
  }

  return token && teamId && projectId
    ? vercel({ projectId, teamId, token })
    : undefined;
}

const override: { provider?: SandboxProvider } = {};

async function activeProvider() {
  return override.provider ?? configuredVercel();
}

export function useSandboxProvider(provider: SandboxProvider | undefined) {
  override.provider = provider;
}

function computerName(ownerId: string) {
  return `lab-${ownerId.toLowerCase().replaceAll(/[^a-z0-9-]/g, '-')}`;
}

export const MAX_READ_BYTES = 5_000_000;

export const MAX_SAVE_BYTES = 100_000_000;

const OUTPUT_LIMIT = 4_000_000;

const mimeTypes: Record<string, string> = {
  csv: 'text/csv',
  docx: documentTypes.docx,
  gif: 'image/gif',
  html: 'text/html',
  jpeg: 'image/jpeg',
  jpg: 'image/jpeg',
  json: 'application/json',
  md: 'text/markdown',
  pdf: documentTypes.pdf,
  png: 'image/png',
  svg: 'image/svg+xml',
  txt: 'text/plain',
  webp: 'image/webp',
  xlsx: documentTypes.xlsx,
  zip: 'application/zip',
};

function mimeType(name: string) {
  return mimeTypes[name.split('.').at(-1)?.toLowerCase() ?? ''];
}

type CloudComputer = SandboxComputer & {
  chat: string;
  mac?: undefined;
  ownerId: string;
  provider: SandboxProvider;
};

type MacComputer = SandboxComputer & {
  chat: string;
  mac: ReturnType<typeof macTools>;
  ownerId: string;
  provider: ReturnType<typeof macTools>['provider'];
};

type Computer = CloudComputer | MacComputer;

async function providerFor(ownerId: string) {
  return (await policy(ownerId)).computer ? activeProvider() : undefined;
}

export async function networkMode(ownerId: string): Promise<NetworkMode> {
  return (
    (await harness().snapshot(userDocs.computer, ownerId, BACKGROUND_CONTEXT))
      ?.network ?? defaultNetwork
  );
}

function computerOf(ownerId: string): SandboxComputer {
  return {
    name: computerName(ownerId),
    networkMode: () => networkMode(ownerId),
  };
}

export const places = ['cloud', 'mac'] as const;

export type Place = (typeof places)[number];

type Where = { conversationId: ConversationId; place: Place | undefined };

export async function computersOf(ownerId: string) {
  const [mac, provider] = await Promise.all([
    macOf(ownerId),
    providerFor(ownerId),
  ]);

  return { cloud: provider !== undefined, mac };
}

export async function chosenMac(ownerId: string, place: Place | undefined) {
  const { cloud, mac } = await computersOf(ownerId);

  if (place === undefined && cloud && mac) {
    throw new Error(
      'The user has two computers. Set computer to cloud or mac to say which one to use.'
    );
  }

  if (place === 'mac' && !mac) {
    throw new Error(
      "The user hasn't let Lab use their Mac. They can turn it on in the Lab app on it, in Settings, under Computer."
    );
  }

  return place === 'cloud' ? undefined : mac;
}

async function computerFor({
  conversationId,
  place,
}: Where): Promise<Computer> {
  const { id, ownerId } = await requireChat(conversationId);

  const computer = computerOf(ownerId);

  const mac = await chosenMac(ownerId, place);

  if (mac) {
    const tools = macTools(ownerId, mac);

    return {
      ...computer,
      chat: mac.folder,
      mac: tools,
      ownerId,
      provider: tools.provider,
    };
  }

  const provider = await requireProvider(ownerId);

  await provider.network(computer);

  return { ...computer, chat: `chats/${id}`, ownerId, provider };
}

function resolvePath({ chat, mac }: Computer, path: string) {
  if (mac && path.startsWith('~/')) {
    return path;
  }

  return path.startsWith('/') ? posix.normalize(path) : posix.join(chat, path);
}

function shownPath({ chat }: Computer, path: string) {
  const relative = posix.relative(chat, path);

  return relative.startsWith('..') || posix.isAbsolute(relative)
    ? path
    : relative;
}

function readFile(computer: Computer, path: string, limit: number) {
  return computer.provider.read(
    computer,
    resolvePath(computer, path),
    limit + 1
  );
}

async function libraryFile(ownerId: string, id: number) {
  const [row] = await db
    .select({
      content: schema.libraryItem.content,
      name: schema.libraryItem.name,
      original: schema.upload.content,
    })
    .from(schema.libraryItem)
    .leftJoin(schema.upload, eq(schema.upload.id, schema.libraryItem.uploadId))
    .where(
      and(
        eq(schema.libraryItem.id, id),
        eq(schema.libraryItem.ownerId, ownerId)
      )
    );

  return row && { content: row.original ?? row.content, name: row.name };
}

async function run(
  computer: Computer,
  command: string,
  {
    onOutput,
    signal,
    timeoutMs = 120_000,
  }: {
    onOutput?: (chunk: string) => void;
    signal?: AbortSignal;
    timeoutMs?: number;
  } = {}
) {
  const chunks: string[] = [];

  let length = 0;

  const { exitCode } = await computer.provider.run(computer, {
    command,
    cwd: computer.chat,
    onOutput: (chunk) => {
      if (length < OUTPUT_LIMIT) {
        chunks.push(chunk.slice(0, OUTPUT_LIMIT - length));
      }

      length += chunk.length;
      onOutput?.(chunk);
    },
    signal,
    timeoutMs,
  });

  const output = chunks.join('');

  return {
    exitCode,
    output:
      length > OUTPUT_LIMIT
        ? `${output}\n\n[Output cut at ${OUTPUT_LIMIT} characters.]`
        : output,
  };
}

export async function runCommand(
  where: Where,
  {
    command,
    onOutput,
    signal,
    timeoutMs,
  }: {
    command: string;
    onOutput: (chunk: string) => void;
    signal: AbortSignal | undefined;
    timeoutMs: number;
  }
) {
  const computer = await computerFor(where);

  const started = Date.now();

  const { exitCode, output } = await run(computer, command, {
    onOutput,
    signal,
    timeoutMs,
  });

  return { durationMs: Date.now() - started, exitCode, output };
}

const LIST_LIMIT = 500;

const SEARCH_LIMIT = 200;

function shellPath(path: string) {
  return quoted(
    path.startsWith('/') ? posix.normalize(path) : `./${posix.normalize(path)}`
  );
}

function searchCommand({ glob, path, pattern }: Omit<SearchOptions, 'limit'>) {
  const target = shellPath(path);

  const skipped = ['.git', 'node_modules'];

  if (pattern === undefined) {
    const pruned = skipped.map((name) => `-name ${name}`).join(' -o ');

    return `find -H ${target} \\( ${pruned} \\) -prune -o -type f -name ${quoted(glob ?? '*')} -print | sort`;
  }

  const flags = [
    ...skipped.map((name) => `--exclude-dir=${name}`),
    ...(glob === undefined ? [] : [`--include=${quoted(glob)}`]),
  ];

  return `grep -HrnIP ${flags.join(' ')} -e ${quoted(pattern)} -- ${target} | cut -c1-500`;
}

export async function searchFiles(
  where: Where,
  options: Omit<SearchOptions, 'limit'>
) {
  const computer = await computerFor(where);

  if (computer.mac) {
    return computer.mac.search({ ...options, limit: SEARCH_LIMIT });
  }

  const { output } = await run(
    computer,
    `${searchCommand(options)} | head -${SEARCH_LIMIT + 1}`
  );

  const lines = output
    .split('\n')
    .filter(Boolean)
    .map((line) => line.replace(/^(\.\/)+/, ''));

  return {
    lines: lines.slice(0, SEARCH_LIMIT),
    more: lines.length > SEARCH_LIMIT,
  };
}

function shownList(lines: readonly string[], more: boolean) {
  const listed = lines.join('\n');

  return more
    ? `${listed}\n\n[Only the first ${LIST_LIMIT} are listed. Pass the path of a folder to list what is in it.]`
    : listed;
}

export async function listFiles(where: Where, path: string) {
  const computer = await computerFor(where);

  if (computer.mac) {
    const { lines, more } = await computer.mac.list(path, LIST_LIMIT);

    return shownList(lines, more);
  }

  const target = shellPath(path);

  const { exitCode, output } = await run(
    computer,
    `[ -r ${target} ] && find -H ${target} -mindepth 1 -maxdepth 2 -name '.*' -prune -o -printf '%y %s %P\\n' 2>/dev/null | sort -k3 | head -${LIST_LIMIT + 1}`
  );

  if (exitCode !== 0) {
    throw new Error(`Unable to list ${path}.`);
  }

  const lines = output.split('\n').filter(Boolean);

  const listed = lines.slice(0, LIST_LIMIT).map((line) => {
    const [type, size, ...name] = line.split(' ');

    return type === 'd'
      ? `${name.join(' ')}/`
      : `${name.join(' ')} (${size} bytes)`;
  });

  return shownList(listed, lines.length > LIST_LIMIT);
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

type ComputerFile =
  | UnreadableFile
  | { kind: 'text'; mark: string; text: string };

export async function readComputerFile(
  where: Where,
  path: string
): Promise<ComputerFile | undefined> {
  const computer = await computerFor(where);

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

const PAGE_SCRIPT = `
import sys
import pymupdf

path, number, target = sys.argv[1:]
document = pymupdf.open(path, filetype="pdf")

if document.needs_pass:
    sys.exit(5)

print(f"\\npages={document.page_count}")

if int(number) <= document.page_count:
    page = document[int(number) - 1]
    scale = min(2, 2000 / max(page.rect.width, page.rect.height))
    page.get_pixmap(matrix=pymupdf.Matrix(scale, scale)).save(target)
`;

const PAGE_SETUP = `command -v python3 >/dev/null || exit 3
export PIP_BREAK_SYSTEM_PACKAGES=1 PIP_RETRIES=1 PYTHONSAFEPATH=1
if ! python3 -c 'import pymupdf' 2>/dev/null; then
  python3 -m pip --version || python3 -m ensurepip --user
  python3 -m pip install --user --upgrade --only-binary=:all: pymupdf || exit 4
fi`;

const pageFailures = new Map([
  [3, 'the computer has no Python'],
  [4, 'PyMuPDF could not be installed'],
  [5, 'the PDF needs a password'],
]);

export async function renderPage(
  where: Where,
  {
    page,
    path,
    signal,
  }: { page: number; path: string; signal: AbortSignal | undefined }
): Promise<{ content: Uint8Array; pages: number } | { reason: string }> {
  const computer = await computerFor(where);

  if (computer.mac) {
    return { reason: "PDF pages can't be drawn on the user's Mac" };
  }

  const target = `/tmp/lab-${crypto.randomUUID()}.png`;

  try {
    const { exitCode, output } = await run(
      computer,
      `${PAGE_SETUP}
python3 -c ${quoted(PAGE_SCRIPT)} ${quoted(posix.normalize(path))} ${page} ${quoted(target)}`,
      { signal }
    );

    if (exitCode !== 0) {
      return {
        reason: pageFailures.get(exitCode) ?? 'the PDF could not be opened',
      };
    }

    const pages = Number(/^pages=(\d+)$/m.exec(output)?.[1]);

    if (page > pages) {
      return { reason: `the last page is ${pages}` };
    }

    const content = await readFile(computer, target, MAX_SAVE_BYTES);

    if (!content) {
      return { reason: 'the PDF could not be opened' };
    }

    return { content, pages };
  } finally {
    await computer.provider.remove(computer.name, target);
  }
}

export async function saveFile(
  where: Where,
  path: string,
  name: string | undefined
): Promise<SavedFile> {
  const computer = await computerFor(where);

  const content = await readFile(computer, path, MAX_SAVE_BYTES);

  if (!content) {
    throw new Error(`No file at ${path}.`);
  }

  if (content.byteLength > MAX_SAVE_BYTES) {
    throw new Error(
      `${path} is over ${MAX_SAVE_BYTES} bytes, too large to save to the library.`
    );
  }

  const fileName = name ?? posix.basename(path);

  const type =
    mimeType(fileName) ?? mimeType(path) ?? 'application/octet-stream';

  const uploadId = await storeUpload(computer.ownerId, {
    content,
    mimeType: type,
  });

  return {
    mimeType: type,
    name: fileName,
    size: content.byteLength,
    uploadId,
  };
}

export async function uploadFile(
  where: Where,
  libraryId: number,
  path: string | undefined
) {
  const computer = await computerFor(where);

  const file = await libraryFile(computer.ownerId, libraryId);

  if (!file) {
    throw new Error(`No library file has the id ${libraryId}.`);
  }

  const target = resolvePath(computer, path ?? file.name);

  await computer.provider.write(computer, target, new Uint8Array(file.content));

  return {
    path: shownPath(computer, target),
    size: file.content.byteLength,
  };
}

export async function writeFile(where: Where, path: string, content: string) {
  const computer = await computerFor(where);

  const target = resolvePath(computer, path);

  const bytes = new TextEncoder().encode(content);

  await computer.provider.write(computer, target, bytes);

  return { path: shownPath(computer, target), size: bytes.byteLength };
}

export async function inspectComputer(ownerId: string) {
  const provider = await providerFor(ownerId);

  return {
    computer: provider
      ? ((await provider.inspect(computerName(ownerId))) ?? null)
      : null,
    provider: provider?.label ?? null,
  };
}

export async function applyComputerNetwork(ownerId: string) {
  const provider = await providerFor(ownerId);

  await provider?.network(computerOf(ownerId));
}

async function requireProvider(ownerId: string) {
  const provider = await providerFor(ownerId);

  if (!provider) {
    throw new Error("The user's computer isn't set up.");
  }

  return provider;
}

export async function stopComputer(ownerId: string) {
  await (await requireProvider(ownerId)).stop(computerName(ownerId));
}

export async function resetComputer(ownerId: string) {
  await (await requireProvider(ownerId)).destroy(computerName(ownerId));
}

export async function destroyComputer(ownerId: string) {
  await (await activeProvider())?.destroy(computerName(ownerId));
}

export async function removeChatFolder(
  ownerId: string,
  conversationId: ConversationId
) {
  await (
    await activeProvider()
  )?.remove(computerName(ownerId), `chats/${conversationId}`);
}
