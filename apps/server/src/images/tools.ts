import {
  type ConversationId,
  defineExtension,
  section,
} from '@earendil-works/pi-durable';
import {
  arr,
  int,
  obj,
  opt,
  str,
  caught,
  failure,
  labTool,
  text,
  templates,
} from '@lab/harness';

import { isShared, requireChat, requireOwner } from '../core/records';
import { workspaceOf } from '../core/workspaces';
import { flushLibrary } from '../library/items';
import { chatImages } from '../library/service';
import { preparePicture } from '../sandbox/pictures';
import { domain, mayOpen } from '../web/addresses';
import { downloadPicture } from './download';
import { generateImage, imagesAvailable, saveImage } from './service';

const LISTED_IMAGES = 20;

const UNSEEN =
  'Not shown, because this address didn’t come from the user, a search result, or a page read in this chat. Find one with web_search, or read a page with images set to true.';

const name = str({
  description: 'A short file name for the library, such as red-fox.',
  maxLength: 100,
  minLength: 1,
});

async function sources(conversationId: ConversationId) {
  const { id: chatId } = await requireChat(conversationId);

  if (!(await isShared(chatId))) {
    return { images: [], searchable: true };
  }

  await flushLibrary();

  return {
    images: await chatImages(chatId, LISTED_IMAGES),
    searchable: false,
  };
}

const imageGenerate = labTool({
  name: 'image_generate',
  callers: ['model'],
  parameters: obj({
    images: opt(
      arr(int({ minimum: 1 }), {
        description: 'Library ids of images to edit or combine.',
        maxItems: 4,
      })
    ),
    name,
    prompt: str({
      description: 'What to create, or how to change the images.',
      maxLength: 4_000,
      minLength: 1,
    }),
  }),
  execute: (args, api, context) =>
    caught(async () => {
      const { data, ...saved } = await generateImage(
        api.conversationId,
        {
          images: args.images ?? [],
          name: args.name,
          prompt: args.prompt,
        },
        context.abortSignal
      );

      return {
        details: saved,
        output: [
          ...text(
            `Saved ${saved.name} to the library as id ${saved.libraryId}.`
          ),
          { data, mimeType: saved.mimeType, type: 'image' as const },
        ],
      };
    }),
});

const imageShow = labTool({
  name: 'image_show',
  callers: ['model'],
  parameters: obj({
    name,
    url: str({
      description: 'The address of the image itself, not of a page it is on.',
      minLength: 1,
    }),
  }),
  replay: 'safe',
  execute: async (args, api, context) => {
    if (!(await mayOpen(api, args.url, context))) {
      return failure(UNSEEN);
    }

    return caught(async () => {
      const { content, mimeType, type } = await downloadPicture(
        args.url,
        context.abortSignal
      );

      const picture = await preparePicture(content, type, api, context);

      if (!picture) {
        return failure(`The image at ${args.url} is damaged.`);
      }

      const saved = await saveImage(await requireOwner(api.conversationId), {
        content,
        mimeType,
        name: args.name,
      });

      return {
        details: { ...saved, domain: domain(args.url) },
        output: [
          ...text(
            `Showed ${saved.name} and saved it to the library as id ${saved.libraryId}.`
          ),
          picture,
        ],
      };
    });
  },
});

export const images = defineExtension({
  name: 'lab.images',
  sections: [
    section('images', async ({ conversationId }) =>
      (await imagesAvailable(await workspaceOf(conversationId)))
        ? templates.images(await sources(conversationId))
        : templates.missing({
            ability: 'create or edit images',
            key: 'a Vercel AI Gateway key',
          })
    ),
  ],
  tools: [imageGenerate, imageShow],
});
