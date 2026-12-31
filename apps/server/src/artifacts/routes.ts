import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import { setTweaks } from '@lab/app-kit/tweaks';
import { changeArtifact } from '@lab/harness';
import { ARTIFACT_TITLE_LENGTH } from '@lab/protocol/details';
import { APP_ERROR_LENGTH, APP_ERROR_LIMIT } from '@lab/protocol/lengths';
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';

import { requireUser } from '../account/auth';
import { sharing } from '../chats/sharing';
import { canOpen } from '../core/records';
import { fileHeaders } from '../files/headers';
import { commands } from '../http/command';
import { found } from '../http/found';
import { rateLimit } from '../http/limits';
import { table } from '../http/table';
import {
  appFields,
  appId,
  appParams,
  positiveId,
  validator,
} from '../http/validator';
import {
  artifact,
  changeableApp,
  ownedChat,
  readableApp,
  readableChat,
} from '../transcript/gates';
import { checkSpend } from '../usage/spend';
import { deleteApp } from './apps';
import { ASK_PROMPT_LENGTH, askModel } from './ask';
import { appImage, copyArtifact } from './copy';
import { addToHome, removeFromHome } from './home';
import { appPeople, isGuest, leaveApp, setAppPeople } from './people';
import { pinArtifact, seeArtifact, unpinArtifact } from './pins';
import { reportTrial } from './trial';
import { restoreVersion, versionsOf } from './versions';

const versionParams = validator(
  'param',
  appFields.extend({
    version: positiveId.describe(
      'Number of the version, from `lab apps versions`'
    ),
  })
);

const imageParams = validator(
  'param',
  z.object({
    artifactId: appId,
    id: positiveId,
    image: positiveId,
  })
);

const changing = validator(
  'json',
  z.object({
    title: z
      .string()
      .trim()
      .min(1)
      .max(ARTIFACT_TITLE_LENGTH)
      .optional()
      .describe('What the app is called'),
    tweaks: z.record(z.string(), z.union([z.number(), z.string()])).optional(),
  })
);

const asking = validator(
  'json',
  z.object({ prompt: z.string().trim().min(1).max(ASK_PROMPT_LENGTH) })
);

const trying = validator(
  'json',
  z.object({
    blank: z.boolean(),
    errors: z.array(z.string().max(APP_ERROR_LENGTH)).max(APP_ERROR_LIMIT),
    tested: z.boolean().default(false),
    version: positiveId,
  })
);

const pinning = validator(
  'json',
  z.object({ projectId: z.number().int().positive().nullable() })
);

const takes = { id: 'chat', artifactId: 'app' };

const versionTakes = { ...takes, version: 'version' };

const versionList = commands(
  'See earlier versions of an app',
  z.object({
    versions: z.array(
      z.object({ at: z.string(), title: z.string(), version: z.number() })
    ),
  }),
  {
    about: 'See earlier versions of an app',
    name: 'app_versions',
    show: ({ versions }) =>
      table(
        ['Version', 'Made', 'Name'],
        versions.map(({ at, title, version }, i) => [
          String(version),
          `${at.slice(0, 16).replace('T', ' ')} UTC`,
          i === 0 ? `${title} (now)` : title,
        ]),
        'No versions yet'
      ),
    takes,
  }
);

const versionRestoring = commands(
  'Go back to an earlier version of an app',
  z.undefined(),
  {
    about: 'Go back to an earlier version of an app',
    name: 'app_go_back',
    show: (_, { artifactId, version }) =>
      `${artifactId} is back to version ${version}`,
    takes: versionTakes,
  }
);

const appCopying = commands(
  'Copy an app into a new chat',
  z.object({ id: z.number() }),
  {
    about: 'Copy an app into a new chat of yours',
    name: 'app_copy',
    show: ({ id }, { artifactId }) =>
      `Copied ${artifactId} into the new chat ${id}`,
    takes,
  }
);

const homeAdding = commands('Add an app to your home screen', z.undefined(), {
  about: 'Add an app to your home screen',
  name: 'app_add_home',
  show: (_, { artifactId }) => `Added ${artifactId} to your home screen`,
  takes,
});

const homeRemoval = commands(
  'Take an app off your home screen',
  z.undefined(),
  {
    about: 'Take an app off your home screen',
    name: 'app_remove_home',
    show: (_, { artifactId }) => `Took ${artifactId} off your home screen`,
    takes,
  }
);

const appLeaving = commands('Leave a shared app', z.undefined(), {
  about: 'Leave an app someone shared with you',
  asks: 'You can’t open it again unless they share it with you again.',
  name: 'app_leave',
  show: (_, { artifactId }) => `Left ${artifactId}`,
  takes,
});

const appChange = commands('Change an app', z.undefined(), {
  about: 'Rename an app',
  name: 'app_rename',
  show: (_, { artifactId }) => `Renamed ${artifactId}`,
  takes: { ...takes, title: 'title' },
});

const appDeletion = commands('Delete an app', z.undefined(), {
  about: 'Delete an app',
  asks: 'Everything saved in it will be permanently deleted too, for everyone who uses it. This can’t be undone.',
  name: 'app_delete',
  show: (_, { artifactId }) => `Deleted ${artifactId}`,
  takes,
});

const artifacts = new Hono()
  .use(requireUser)
  .get('/:artifactId', appParams, readableApp, artifact, async (c) => {
    const { content, kit, title, version } = c.var.artifact;

    const { id: userId } = c.get('user');

    const { id } = c.var.conversation;

    const chat = await canOpen(userId, id);

    return c.json({
      chat,
      content,
      guest:
        !chat && (await isGuest(userId, id, c.req.valid('param').artifactId)),
      kit,
      owned: c.var.ownerId === userId,
      title,
      version,
    });
  })
  .get(
    '/:artifactId/images/:image',
    imageParams,
    readableApp,
    artifact,
    async (c) => {
      const { content, mimeType } = found(
        await appImage(
          c.var.ownerId,
          c.var.conversation.id,
          c.var.artifact.content,
          c.req.valid('param').image
        ),
        'Image not found'
      );

      return c.body(new Uint8Array(content), 200, fileHeaders(mimeType));
    }
  )
  .get('/:artifactId/people', appParams, changeableApp, artifact, async (c) =>
    c.json({
      people: await appPeople(
        c.var.conversation.id,
        c.req.valid('param').artifactId
      ),
    })
  )
  .put(
    '/:artifactId/people',
    appParams,
    changeableApp,
    artifact,
    sharing,
    async (c) => {
      await setAppPeople(
        c.get('user').id,
        c.var.conversation.id,
        c.req.valid('param').artifactId,
        c.req.valid('json').people
      );

      return c.body(null, 204);
    }
  )
  .put(
    '/:artifactId/home',
    homeAdding,
    appParams,
    readableApp,
    artifact,
    async (c) => {
      await addToHome(
        c.get('user').id,
        c.var.conversation.id,
        c.req.valid('param').artifactId
      );

      return c.body(null, 204);
    }
  )
  .delete(
    '/:artifactId/home',
    homeRemoval,
    appParams,
    readableApp,
    async (c) => {
      found(
        await removeFromHome(
          c.get('user').id,
          c.var.conversation.id,
          c.req.valid('param').artifactId
        ),
        'This app isn’t on your home screen'
      );

      return c.body(null, 204);
    }
  )
  .post('/:artifactId/leave', appLeaving, appParams, readableApp, async (c) => {
    found(
      await leaveApp(
        c.get('user').id,
        c.var.conversation.id,
        c.req.valid('param').artifactId
      ),
      'You can only leave an app someone shared with you on its own'
    );

    return c.body(null, 204);
  })
  .patch(
    '/:artifactId',
    appChange,
    appParams,
    changeableApp,
    artifact,
    changing,
    async (c) => {
      const { conversation } = c.var;

      const { title, tweaks } = c.req.valid('json');

      if (tweaks && !setTweaks(c.var.artifact.content, tweaks)) {
        throw new HTTPException(400, {
          message: 'The app doesn’t have those tweaks',
        });
      }

      await conversation.commit(
        (tx) =>
          changeArtifact(
            tx,
            conversation.id,
            c.req.valid('param').artifactId,
            (current) => ({
              ...current,
              content:
                (tweaks && setTweaks(current.content, tweaks)) ??
                current.content,
              title: title ?? current.title,
            })
          ),
        BACKGROUND_CONTEXT
      );

      return c.body(null, 204);
    }
  )
  .delete(
    '/:artifactId',
    appDeletion,
    appParams,
    changeableApp,
    artifact,
    async (c) => {
      await deleteApp(c.var.conversation, c.req.valid('param').artifactId);

      return c.body(null, 204);
    }
  )
  .post(
    '/:artifactId/copy',
    appCopying,
    rateLimit('messages'),
    appParams,
    readableApp,
    artifact,
    async (c) => {
      const { conversation, ownerId, shared } = c.var;

      const id = await copyArtifact(
        c.get('user').id,
        { id: conversation.id, ownerId, shared },
        c.req.valid('param').artifactId,
        c.var.artifact
      );

      return c.json({ id }, 201);
    }
  )
  .get(
    '/:artifactId/versions',
    versionList,
    appParams,
    readableChat,
    artifact,
    async (c) => {
      const versions = await versionsOf(
        c.var.conversation,
        c.req.valid('param').artifactId
      );

      return c.json({
        versions: versions
          .map(({ at, title, version }) => ({
            at: new Date(at).toISOString(),
            title,
            version,
          }))
          .toReversed(),
      });
    }
  )
  .get(
    '/:artifactId/versions/:version',
    versionParams,
    readableChat,
    artifact,
    async (c) => {
      const { artifactId, version } = c.req.valid('param');

      const versions = await versionsOf(c.var.conversation, artifactId);

      const { content, kit, title } = found(
        versions.find((item) => item.version === version),
        'Version not found'
      );

      return c.json({ content, kit, title, version });
    }
  )
  .post(
    '/:artifactId/versions/:version/restore',
    versionRestoring,
    versionParams,
    ownedChat,
    artifact,
    async (c) => {
      const { artifactId, version } = c.req.valid('param');

      found(
        await restoreVersion(c.var.conversation, artifactId, version),
        'Version not found'
      );

      return c.body(null, 204);
    }
  )
  .put(
    '/:artifactId/pin',
    appParams,
    changeableApp,
    artifact,
    pinning,
    async (c) => {
      found(
        await pinArtifact(
          c.get('user').id,
          c.var.conversation.id,
          c.req.valid('param').artifactId,
          c.req.valid('json').projectId,
          c.var.artifact.version
        ),
        'Project not found'
      );

      return c.body(null, 204);
    }
  )
  .post(
    '/:artifactId/pin/seen',
    appParams,
    changeableApp,
    artifact,
    async (c) => {
      await seeArtifact(
        c.var.conversation.id,
        c.req.valid('param').artifactId,
        c.var.artifact.version
      );

      return c.body(null, 204);
    }
  )
  .delete('/:artifactId/pin', appParams, changeableApp, async (c) => {
    await unpinArtifact(c.var.conversation.id, c.req.valid('param').artifactId);

    return c.body(null, 204);
  })
  .post('/:artifactId/trial', appParams, readableChat, trying, (c) => {
    const { version, ...trial } = c.req.valid('json');

    reportTrial(
      c.var.conversation.id,
      c.req.valid('param').artifactId,
      version,
      trial
    );

    return c.body(null, 204);
  })
  .post(
    '/:artifactId/ask',
    rateLimit('asks'),
    appParams,
    changeableApp,
    artifact,
    asking,
    async (c) => {
      const { id } = c.get('user');

      await checkSpend(id);

      return c.json({
        text: await askModel(
          id,
          c.var.conversation.id,
          c.req.valid('json').prompt,
          c.req.raw.signal
        ),
      });
    }
  );

export default artifacts;
