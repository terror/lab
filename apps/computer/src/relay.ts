import { type Socket, connect, createServer } from 'node:net';

function pass(from: Socket, to: Socket) {
  from.on('close', () => to.end());
  from.on('error', () => to.destroy());
  from.pipe(to);
}

export function openRelay(path: string) {
  return createServer((client) => {
    const gateway = connect(path);

    pass(client, gateway);
    pass(gateway, client);
  });
}
