import { Hono } from 'hono';

import { requireMember } from '../account/members';
import { readCapabilities } from './service';

const capabilities = new Hono()
  .use(requireMember)
  .get('/', async (c) => c.json(await readCapabilities(c.get('user').id)));

export default capabilities;
