import { Hono } from 'hono';

import { requireUser } from '../account/auth';
import { readCapabilities } from './service';

const capabilities = new Hono()
  .use(requireUser)
  .get('/', async (c) => c.json(await readCapabilities(c.get('user').id)));

export default capabilities;
