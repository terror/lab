import { type Mac, networkModes, userDocs } from '@lab/harness';
import { Hono } from 'hono';
import { z } from 'zod';

import { requireMember } from '../account/members';
import { changeUserDoc } from '../core/user-docs';
import { LEGACY_PATH_WORKSPACE } from '../core/workspaces';
import { rateLimit } from '../http/limits';
import { validator } from '../http/validator';
import { providerFor } from './active-provider';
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

function macStatus(ownerId: string, mac: Mac | undefined) {
  return mac ? { ...mac, connected: macConnected(ownerId, mac) } : null;
}

async function saved(ownerId: string) {
  return {
    mac: macStatus(ownerId, await macOf(ownerId)),
    network: await networkMode(ownerId),
  };
}

const computer = new Hono()
  .route('/mac', macRoutes)
  .use(requireMember)
  .get('/places', async (c) => {
    const { id } = c.get('user');

    const { cloud, mac } = await computersOf(LEGACY_PATH_WORKSPACE, id);

    return c.json({ cloud, mac: macStatus(id, mac) });
  })
  .get('/', async (c) => {
    const { id } = c.get('user');

    const provider = await providerFor(LEGACY_PATH_WORKSPACE, id);

    return c.json({
      ...(await saved(id)),
      provider: provider?.label ?? null,
    });
  })
  .use(rateLimit('computer'))
  .get('/cloud', async (c) =>
    c.json({ computer: (await inspectComputer(c.get('user').id)) ?? null })
  )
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

    return c.json(await saved(id));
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
