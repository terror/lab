import { modelKeySchema, modelSchema } from '@lab/protocol/schemas';
import { Hono } from 'hono';
import { z } from 'zod';

import { requireAdmin, requireUser } from '../account/auth';
import { commands } from '../http/command';
import { table } from '../http/table';
import { validator } from '../http/validator';
import { imageModelChoices, setImageModel } from '../images/service';
import { modelName, modelText } from '../models/key';
import {
  allowModel,
  modelChoices,
  sameModel,
  setAllowedModels,
  setDefaultModel,
} from '../models/models';
import { recentlyUsedModels } from '../usage/service';

const allowing = validator(
  'json',
  z.object({ allowed: z.array(modelKeySchema).min(1).max(5000).nullable() })
);

const oneAllowed = validator(
  'json',
  z.object({
    allowed: z.boolean(),
    model: modelText.describe(
      'Its provider and id, such as openai/gpt-5.5, from `lab models all`'
    ),
  })
);

const choosingImages = validator(
  'json',
  z.object({
    id: z
      .string()
      .min(1)
      .max(200)
      .describe('Its name, from `lab models images`'),
  })
);

const choices = commands(
  'See every model people could use',
  z.object({
    allowed: z.array(modelKeySchema).nullable(),
    models: z.array(
      modelKeySchema.extend({
        contextWindow: z.number(),
        maker: z.string(),
        name: z.string(),
        price: z.object({ input: z.number(), output: z.number() }),
        providerName: z.string(),
      })
    ),
    used: z.array(modelKeySchema),
  }),
  {
    about: 'See every model and whether people may use it',
    name: 'model_all',
    show: ({ allowed, models }) =>
      table(
        ['Model', 'Name', ''],
        models.map((model) => [
          modelName(model),
          model.name,
          allowed && !allowed.some((one) => sameModel(one, model))
            ? 'Not allowed'
            : '',
        ]),
        'No models yet'
      ),
  }
);

const allowance = commands(
  'Choose whether people may use a model',
  z.undefined(),
  {
    about: 'Let people use a model',
    name: 'model_allow',
    set: { allowed: true },
    show: () => 'People can use this model',
    takes: { model: 'model' },
  },
  {
    about: 'Stop people from using a model',
    name: 'model_block',
    set: { allowed: false },
    show: () =>
      'People can’t use this model any more. Models you connect later stay blocked until you allow them.',
    takes: { model: 'model' },
  }
);

const allAllowed = commands('Choose the models people may use', z.undefined(), {
  about: 'Let people use every model, also ones added later',
  name: 'model_allow_all',
  set: { allowed: null },
  show: () => 'People can use every model',
});

const imageChoices = commands(
  'See the models that make pictures',
  z.object({
    chosen: z.string(),
    models: z.array(
      z.object({
        id: z.string(),
        name: z.string(),
        price: z.number().optional(),
      })
    ),
  }),
  {
    about: 'See the models that can make pictures',
    name: 'model_images',
    show: ({ chosen, models }) =>
      table(
        ['Model', 'Name', ''],
        models.map(({ id, name }) => [id, name, id === chosen ? 'In use' : '']),
        'No models can make pictures yet'
      ),
  }
);

const imageChoice = commands('Choose the model for pictures', z.undefined(), {
  about: 'Choose the model that makes pictures',
  name: 'model_use_for_images',
  show: () => 'Lab makes pictures with this model now',
  takes: { id: 'model' },
});

const workspace = new Hono()
  .use(requireUser)
  .use(requireAdmin)
  .put('/default-model', validator('json', modelSchema), async (c) => {
    await setDefaultModel(c.req.valid('json'));

    return c.body(null, 204);
  })
  .get('/image-models', imageChoices, async (c) =>
    c.json(await imageModelChoices())
  )
  .put('/image-model', imageChoice, choosingImages, async (c) => {
    await setImageModel(c.req.valid('json').id);

    return c.body(null, 204);
  })
  .get('/models', choices, async (c) =>
    c.json({
      ...(await modelChoices()),
      used: await recentlyUsedModels(),
    })
  )
  .patch('/models', allowance, oneAllowed, async (c) => {
    const { allowed, model } = c.req.valid('json');

    await allowModel(model, allowed);

    return c.body(null, 204);
  })
  .put('/models', allAllowed, allowing, async (c) => {
    await setAllowedModels(c.req.valid('json').allowed);

    return c.body(null, 204);
  });

export default workspace;
