import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import type { ConversationId } from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import {
  type NetworkMode,
  type SavedFile,
  defaultNetwork,
  userDocs,
} from '@lab/harness';
import { APIError, type NetworkPolicy, Sandbox } from '@vercel/sandbox';
import { and, eq } from 'drizzle-orm';
import { posix } from 'node:path';
import { Writable } from 'node:stream';

import { db } from '../core/db';
import { harness } from '../core/harness';
import { policy } from '../core/policy';
import { requireChat, requireOwner } from '../core/records';
import { decodeText } from '../core/text';
import { env } from '../env';
import { storeUpload } from '../files/storage';
import { credentials } from '../models/credentials';
import { documentTypes } from '../schemas';

type ComputerState = {
  createdAt: string;
  state:
    | 'aborted'
    | 'failed'
    | 'pending'
    | 'running'
    | 'snapshotting'
    | 'stopped'
    | 'stopping';
};

export type SandboxProvider = {
  destroy(computer: string): Promise<void>;
  inspect(computer: string): Promise<ComputerState | undefined>;
  label: string;
  network(computer: string, mode: NetworkMode): Promise<void>;
  read(
    computer: string,
    path: string,
    limit: number
  ): Promise<Uint8Array | undefined>;
  run(
    computer: string,
    options: {
      command: string;
      cwd: string;
      onOutput: (chunk: string) => void;
      signal: AbortSignal | undefined;
      timeoutMs: number;
    }
  ): Promise<{ exitCode: number }>;
  remove(computer: string, path: string): Promise<void>;
  stop(computer: string): Promise<void>;
  write(computer: string, path: string, content: Uint8Array): Promise<void>;
};

const IDLE_TIMEOUT_MS = 10 * 60_000;

const COMMAND_GRACE_MS = 60_000;

const MIN_EXTENSION_MS = 1_000;

const retention = {
  keepLastSnapshots: { count: 1, expiration: 0 },
  snapshotExpiration: 0,
};

const registries = [
  '*.crates.io',
  '*.github.com',
  '*.githubusercontent.com',
  '*.npmjs.org',
  '*.pythonhosted.org',
  '*.ubuntu.com',
  'bun.sh',
  'crates.io',
  'files.pythonhosted.org',
  'github.com',
  'jsr.io',
  'proxy.golang.org',
  'pypi.org',
  'registry.npmjs.org',
  'registry.yarnpkg.com',
  'sum.golang.org',
];

const policies = {
  full: 'allow-all',
  none: 'deny-all',
  registries: { allow: registries },
} satisfies Record<NetworkMode, NetworkPolicy>;

type VercelCredentials = { projectId: string; teamId: string; token: string };

function quoted(value: string) {
  return `'${value.replaceAll("'", "'\\''")}'`;
}

const desired = new Map<string, NetworkMode>();

export async function readUpTo(
  stream: AsyncIterable<Uint8Array | string>,
  limit: number
) {
  const chunks: Uint8Array[] = [];

  let length = 0;

  for await (const chunk of stream) {
    const bytes = typeof chunk === 'string' ? Buffer.from(chunk) : chunk;

    const kept = bytes.subarray(0, limit - length);

    chunks.push(kept);
    length += kept.byteLength;

    if (length >= limit) {
      break;
    }
  }

  const content = new Uint8Array(length);

  let offset = 0;

  for (const chunk of chunks) {
    content.set(chunk, offset);
    offset += chunk.byteLength;
  }

  return content;
}

async function keepRunning(sandbox: Sandbox, needed: number) {
  const left = (sandbox.expiresAt?.getTime() ?? Date.now()) - Date.now();

  if (left >= needed) {
    return;
  }

  try {
    await sandbox.extendTimeout(Math.max(needed - left, MIN_EXTENSION_MS));
  } catch (error) {
    console.error(error);
  }
}

function vercel(auth: VercelCredentials): SandboxProvider {
  const open = async (computer: string) => {
    const sandbox = await Sandbox.getOrCreate({
      ...auth,
      ...retention,
      name: computer,
      networkPolicy: policies[desired.get(computer) ?? defaultNetwork],
      resume: true,
      timeout: IDLE_TIMEOUT_MS,
    });

    if (
      sandbox.keepLastSnapshots?.count !== retention.keepLastSnapshots.count
    ) {
      await sandbox.update(retention);
    }

    return sandbox;
  };

  const find = async (computer: string) => {
    try {
      return await Sandbox.get({ ...auth, name: computer });
    } catch (error) {
      if (error instanceof APIError && error.response.status === 404) {
        return undefined;
      }

      throw error;
    }
  };

  return {
    destroy: async (computer) => {
      await (await find(computer))?.delete({ deleteOrphanSnapshots: true });
    },
    inspect: async (computer) => {
      const sandbox = await find(computer);

      return (
        sandbox && {
          createdAt: sandbox.createdAt.toISOString(),
          state: sandbox.status,
        }
      );
    },
    label: 'Vercel Sandbox',
    network: async (computer, mode) => {
      desired.set(computer, mode);

      await (await find(computer))?.update({ networkPolicy: policies[mode] });
    },
    read: async (computer, path, limit) => {
      const stream = await (await open(computer)).readFile({ path });

      return stream ? readUpTo(stream, limit) : undefined;
    },
    run: async (computer, { command, cwd, onOutput, signal, timeoutMs }) => {
      const sandbox = await open(computer);

      await keepRunning(sandbox, timeoutMs + COMMAND_GRACE_MS);

      const sink = new Writable({
        write(chunk: Buffer, _encoding, done) {
          onOutput(chunk.toString('utf8'));
          done();
        },
      });

      const finished = await sandbox.runCommand({
        args: [
          '-lc',
          `mkdir -p ${quoted(cwd)} && cd ${quoted(cwd)} && ${command}`,
        ],
        cmd: 'bash',
        signal,
        stderr: sink,
        stdout: sink,
        timeoutMs,
      });

      return { exitCode: finished.exitCode };
    },
    remove: async (computer, path) => {
      await (await find(computer))?.runCommand('rm', ['-rf', path]);
    },
    stop: async (computer) => {
      await (await find(computer))?.stop();
    },
    write: async (computer, path, content) => {
      await (await open(computer)).writeFiles([{ content, path }]);
    },
  };
}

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

const applied = new Map<string, NetworkMode>();

export function useSandboxProvider(provider: SandboxProvider | undefined) {
  override.provider = provider;
  applied.clear();
}

function computerName(ownerId: string) {
  return `lab-${ownerId.toLowerCase().replaceAll(/[^a-z0-9-]/g, '-')}`;
}

export const MAX_READ_BYTES = 5_000_000;

const MAX_SAVE_BYTES = 100_000_000;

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
  const extension = name.split('.').at(-1)?.toLowerCase() ?? '';

  return mimeTypes[extension] ?? 'application/octet-stream';
}

type Computer = {
  chat: string;
  name: string;
  ownerId: string;
  provider: SandboxProvider;
};

async function applyNetwork(
  provider: SandboxProvider,
  computer: string,
  mode: NetworkMode
) {
  if (applied.get(computer) !== mode) {
    await provider.network(computer, mode);
    applied.set(computer, mode);
  }
}

async function providerFor(ownerId: string) {
  return (await policy(ownerId)).computer ? activeProvider() : undefined;
}

export async function networkMode(ownerId: string): Promise<NetworkMode> {
  return (
    (await harness().snapshot(userDocs.computer, ownerId, BACKGROUND_CONTEXT))
      ?.network ?? defaultNetwork
  );
}

async function computerFor(conversationId: ConversationId): Promise<Computer> {
  const { id, ownerId } = await requireChat(conversationId);

  const provider = await requireProvider(ownerId);

  const name = computerName(ownerId);

  await applyNetwork(provider, name, await networkMode(ownerId));

  return { chat: `chats/${id}`, name, ownerId, provider };
}

function resolvePath({ chat }: Computer, path: string) {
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
    computer.name,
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

  const { exitCode } = await computer.provider.run(computer.name, {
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

export async function computerAvailable(conversationId: ConversationId) {
  return (await providerFor(await requireOwner(conversationId))) !== undefined;
}

export async function runCommand(
  conversationId: ConversationId,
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
  const computer = await computerFor(conversationId);

  const started = Date.now();

  const { exitCode, output } = await run(computer, command, {
    onOutput,
    signal,
    timeoutMs,
  });

  return { durationMs: Date.now() - started, exitCode, output };
}

export async function listFiles(conversationId: ConversationId, path: string) {
  const computer = await computerFor(conversationId);

  const target = quoted(
    path.startsWith('/') ? posix.normalize(path) : `./${posix.normalize(path)}`
  );

  const { exitCode, output } = await run(
    computer,
    `[ -e ${target} ] && find ${target} -maxdepth 2 -not -path '*/.*' -printf '%y %s %P\\n' | sort -k3 | head -500`
  );

  if (exitCode !== 0) {
    throw new Error(`Unable to list ${path}.`);
  }

  return output
    .split('\n')
    .filter((line) => line.trim() && !line.endsWith(' '))
    .map((line) => {
      const [type, size, ...name] = line.split(' ');

      return type === 'd'
        ? `${name.join(' ')}/`
        : `${name.join(' ')} (${size} bytes)`;
    })
    .join('\n');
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
  conversationId: ConversationId,
  path: string
): Promise<ComputerFile | undefined> {
  const computer = await computerFor(conversationId);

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
  conversationId: ConversationId,
  {
    page,
    path,
    signal,
  }: { page: number; path: string; signal: AbortSignal | undefined }
): Promise<{ content: Uint8Array; pages: number } | { reason: string }> {
  const computer = await computerFor(conversationId);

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
  conversationId: ConversationId,
  path: string,
  name: string | undefined
): Promise<SavedFile> {
  const computer = await computerFor(conversationId);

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

  const type = mimeType(fileName);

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
  conversationId: ConversationId,
  libraryId: number,
  path: string | undefined
) {
  const computer = await computerFor(conversationId);

  const file = await libraryFile(computer.ownerId, libraryId);

  if (!file) {
    throw new Error(`No library file has the id ${libraryId}.`);
  }

  const target = resolvePath(computer, path ?? file.name);

  await computer.provider.write(
    computer.name,
    target,
    new Uint8Array(file.content)
  );

  return {
    path: shownPath(computer, target),
    size: file.content.byteLength,
  };
}

export async function writeFile(
  conversationId: ConversationId,
  path: string,
  content: string
) {
  const computer = await computerFor(conversationId);

  const target = resolvePath(computer, path);

  const bytes = new TextEncoder().encode(content);

  await computer.provider.write(computer.name, target, bytes);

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

export async function applyComputerNetwork(ownerId: string, mode: NetworkMode) {
  const provider = await providerFor(ownerId);

  if (provider) {
    await applyNetwork(provider, computerName(ownerId), mode);
  }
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
