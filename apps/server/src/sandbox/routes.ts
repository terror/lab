import { networkModes, userDocs } from '@lab/harness';
import { Hono } from 'hono';
import { z } from 'zod';

import { requireUser } from '../account/auth';
import { changeUserDoc } from '../core/user-docs';
import { rateLimit } from '../http/limits';
import { validator } from '../http/validator';
import { computersOf } from './chat-computer';
import { disconnectMac, macConnected, macOf } from './mac';
import macRoutes from './mac-routes';
import {
  applyComputerNetwork,
  inspectComputer,
  networkMode,
  resetComputer,
  stopComputer,
} from './service';

const settings = validator(
  'json',
  z.object({
    mac: z
      .object({
        ask: z.boolean(),
        folder: z.string().startsWith('/').max(4_096),
        id: z.uuid(),
        name: z.string().min(1).max(200),
      })
      .nullable()
      .optional(),
    network: z.enum(networkModes).optional(),
  })
);

async function status(ownerId: string) {
  const mac = await macOf(ownerId);

  return {
    ...(await inspectComputer(ownerId)),
    mac: mac ? { ...mac, connected: macConnected(ownerId, mac) } : null,
    network: await networkMode(ownerId),
  };
}

const computer = new Hono()
  .route('/mac', macRoutes)
  .use(requireUser)
  .get('/places', async (c) => {
    const { id } = c.get('user');

    const { cloud, mac } = await computersOf(id);

    return c.json({
      cloud,
      mac: mac
        ? {
            connected: macConnected(id, mac),
            folder: mac.folder,
            name: mac.name,
          }
        : null,
    });
  })
  .use(rateLimit('computer'))
  .get('/', async (c) => c.json(await status(c.get('user').id)))
  .patch('/', settings, async (c) => {
    const { mac, network } = c.req.valid('json');

    const { id } = c.get('user');

    const before = await macOf(id);

    await changeUserDoc(userDocs.computer, id, (doc) => {
      if (mac) {
        doc.mac = mac;
      } else if (mac === null) {
        delete doc.mac;
      }

      if (network) {
        doc.network = network;
      }
    });

    if (mac !== undefined && mac?.id !== before?.id) {
      disconnectMac(id);
    }

    if (network) {
      await applyComputerNetwork(id);
    }

    return c.json(await status(id));
  })
  .post('/stop', async (c) => {
    await stopComputer(c.get('user').id);

    return c.body(null, 204);
  })
  .delete('/', async (c) => {
    await resetComputer(c.get('user').id);

    return c.body(null, 204);
  });

export default computer;
