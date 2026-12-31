import type { Context } from '@earendil-works/chord/context';
import type { ToolExecutionApi } from '@earendil-works/pi-durable';

import { requireOwner } from '../core/records';
import { workspaceOf } from '../core/workspaces';
import { attended } from '../transcript/attended';
import { requireProvider } from './active-provider';
import { placeOf } from './place';
import { networkMode } from './service';

const SITE =
  /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

export async function sitesToApprove(
  api: ToolExecutionApi,
  context: Context,
  sites: readonly string[]
) {
  if (sites.length === 0) {
    return [];
  }

  const { place } = await placeOf(api.conversationId);

  if (place === 'mac') {
    return [];
  }

  const ownerId = await requireOwner(api.conversationId);

  await requireProvider(await workspaceOf(api.conversationId), ownerId);

  const mode = await networkMode(ownerId);

  if (mode === 'any') {
    return [];
  }

  if (mode === 'none') {
    throw new Error(
      'Not run, because the user turned off internet access for this computer in Settings, under Computer.'
    );
  }

  const names = [...new Set(sites.map((site) => site.trim().toLowerCase()))];

  const wrong = names.find((name) => !SITE.test(name));

  if (wrong !== undefined) {
    throw new Error(
      `Not run, because ${wrong} isn't a site's name. Give names such as api.example.com, without https:// or a path.`
    );
  }

  if (!(await attended(api, context))) {
    throw new Error(
      'Not run, because nobody can approve these sites here. Work without them, or tell the user this needs full internet access in Settings, under Computer.'
    );
  }

  return names;
}
