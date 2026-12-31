import { Hono } from 'hono';
import { z } from 'zod';

import { requireUser } from '../account/auth';
import { searchText, validator } from '../http/validator';
import { searchEverything } from './service';

const query = validator('query', z.object({ q: searchText }));

const search = new Hono()
  .use(requireUser)
  .get('/', query, async (c) =>
    c.json(await searchEverything(c.get('user').id, c.req.valid('query').q))
  );

export default search;
