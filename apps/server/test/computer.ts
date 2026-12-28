import {
  type FauxResponseFactory,
  fauxAssistantMessage,
} from '@earendil-works/pi-ai';

import type { SandboxProvider } from '../src/sandbox/provider';

export function memoryProvider(): SandboxProvider & {
  computers: Map<string, string>;
  files: Map<string, Uint8Array>;
  networks: string[];
} {
  const networks: string[] = [];

  const files = new Map<string, Uint8Array>();

  const computers = new Map<string, string>();

  return {
    computers,
    destroy: async (computer) => {
      computers.delete(computer);
      files.clear();
    },
    files,
    inspect: async (computer) => {
      const state = computers.get(computer);

      return state === 'running' || state === 'stopped'
        ? { createdAt: '2026-01-01T00:00:00.000Z', state }
        : undefined;
    },
    label: 'Foo',
    network: async ({ networkMode }) => {
      networks.push(await networkMode());
    },
    networks,
    read: async (_computer, path) => files.get(path),
    remove: async (_computer, path) => {
      for (const key of files.keys()) {
        if (key.startsWith(`${path}/`)) {
          files.delete(key);
        }
      }
    },
    run: async ({ name }, { command, onOutput }) => {
      computers.set(name, 'running');

      if (command.includes('find ')) {
        onOutput(
          [...files]
            .map(
              ([path, content]) =>
                `f ${content.byteLength} ${path.split('/').slice(2).join('/')}\n`
            )
            .join('')
        );
      }

      return { exitCode: 0 };
    },
    stop: async (computer) => {
      computers.set(computer, 'stopped');
    },
    write: async ({ name }, path, content) => {
      computers.set(name, 'running');
      files.set(path, content);
    },
  };
}

export const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64'
);

export function shownImages(seen: string[]): FauxResponseFactory {
  return ({ messages }) => {
    const parts = messages.flatMap((message) =>
      message.role === 'toolResult' ? message.content : []
    );

    seen.push(
      ...parts.flatMap((part) =>
        part.type === 'image' ? [`${part.mimeType} ${part.data}`] : []
      )
    );

    return fauxAssistantMessage('baz');
  };
}
