import { type Mac, networkModes, userDocs } from '@lab/harness';
import { Hono } from 'hono';
import { z } from 'zod';

import { requireUser } from '../account/auth';
import { changeUserDoc } from '../core/user-docs';
import { commands } from '../http/command';
import { rateLimit } from '../http/limits';
import { table } from '../http/table';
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
    network: z.enum(networkModes).optional().describe('ask, any or none'),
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

const networkWords = {
  any: 'Any website, without asking. Something Lab reads could trick it into sending your files there',
  ask: 'Packages, and Lab asks before reaching any other website',
  none: 'No websites',
};

const computerShown = commands(
  'See the computer',
  z.object({
    mac: z.object({ connected: z.boolean(), name: z.string() }).nullable(),
    network: z.enum(networkModes),
    provider: z.string().nullable(),
  }),
  {
    about: 'See Lab’s computer and what it may reach',
    name: 'setting_computer',
    show: ({ mac, network, provider }) =>
      table(
        ['Setting', 'Now'],
        [
          ['Computer', provider ?? 'None yet'],
          ['May reach', networkWords[network]],
          ...(mac
            ? [['Mac', `${mac.name}${mac.connected ? '' : ', not connected'}`]]
            : []),
        ],
        ''
      ),
  }
);

const networkChange = commands(
  'Change what the computer can reach',
  z.object({ network: z.enum(networkModes) }),
  {
    about: 'Set which websites Lab’s computer can reach',
    name: 'setting_network',
    show: ({ network }) => `Lab’s computer may reach: ${networkWords[network]}`,
    takes: { network: 'choice' },
  }
);

const computerStop = commands('Stop the computer', z.undefined(), {
  about: 'Stop Lab’s computer until it needs it again',
  name: 'setting_stop_computer',
  show: () => 'Stopped the computer',
});

const computerReset = commands('Reset the computer', z.undefined(), {
  about: 'Start over with a fresh computer',
  asks: 'Every file and installed package on Lab’s computer will be deleted. This can’t be undone.',
  name: 'setting_reset_computer',
  show: () => 'Reset the computer',
});

const computer = new Hono()
  .route('/mac', macRoutes)
  .use(requireUser)
  .get('/places', async (c) => {
    const { id } = c.get('user');

    const { cloud, mac } = await computersOf(id);

    return c.json({ cloud, mac: macStatus(id, mac) });
  })
  .get('/', computerShown, async (c) => {
    const { id } = c.get('user');

    const provider = await providerFor(id);

    return c.json({
      ...(await saved(id)),
      provider: provider?.label ?? null,
    });
  })
  .use(rateLimit('computer'))
  .get('/cloud', async (c) =>
    c.json({ computer: (await inspectComputer(c.get('user').id)) ?? null })
  )
  .patch('/', networkChange, settings, async (c) => {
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
  .post('/stop', computerStop, async (c) => {
    await stopComputer(c.get('user').id);

    return c.body(null, 204);
  })
  .delete('/', computerReset, async (c) => {
    await resetComputer(c.get('user').id);

    return c.body(null, 204);
  });

export default computer;
