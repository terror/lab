import {
  type ToolName,
  isToolName,
  readApproval,
  readArgs,
  readDetails,
} from '@lab/protocol/details';
import { Cable, PackageSearch, Wrench } from 'lucide-react';

import { artifactRenderers } from './artifacts';
import { askRenderers } from './ask';
import { chatRenderers } from './chats';
import { codemodeRenderers } from './codemode';
import { connectorRenderers } from './connectors';
import { delegateRenderers } from './delegate';
import { docsRenderers } from './docs';
import { declinedTitle, failedTitle } from './format';
import { connectorImages, imageRenderers } from './images';
import { libraryRenderers } from './library';
import { manageRenderers } from './manage';
import { memoryRenderers } from './memory';
import { outputRenderers } from './output';
import { placeRenderers } from './places';
import { planRenderers } from './plan';
import { preferencesRenderers } from './preferences';
import { projectRenderers } from './project';
import { sandboxRenderers } from './sandbox';
import { scheduleRenderers } from './schedule';
import { skillRenderers } from './skills';
import type {
  CallStatus,
  FallbackRenderer,
  ToolRenderers,
  ToolView,
} from './types';
import { webRenderers } from './web';

const renderers: ToolRenderers = {
  ...artifactRenderers,
  ...askRenderers,
  ...chatRenderers,
  ...codemodeRenderers(stepTitle),
  ...connectorRenderers,
  ...delegateRenderers,
  ...docsRenderers,
  ...imageRenderers,
  ...libraryRenderers,
  ...manageRenderers,
  ...memoryRenderers,
  ...outputRenderers,
  ...placeRenderers,
  ...planRenderers,
  ...preferencesRenderers,
  ...projectRenderers,
  ...sandboxRenderers,
  ...scheduleRenderers,
  ...skillRenderers,
  ...webRenderers,
};

function typed<Name extends ToolName>(
  name: Name,
  { [name]: renderer }: Pick<ToolRenderers, Name>
): FallbackRenderer {
  const { approved, inline, preview, summary, title } = renderer;

  const read = ({ status, ...view }: ToolView) => ({
    ...view,
    active: status === 'running',
    args: readArgs(name, view.args),
    details: readDetails(name, view.details),
  });

  return {
    ...renderer,
    approved: approved && ((view, live) => approved(read(view), live)),
    inline: inline && ((view) => inline(read(view))),
    preview: preview && ((view) => preview(read(view))),
    summary: summary && ((view) => summary(read(view))),
    title: (view) => title(read(view)),
  };
}

const connectorTool = /^mcp__(.+?)__(.+)$/;

function fallback(name: string): FallbackRenderer {
  if (name === 'tool_search') {
    return {
      icon: PackageSearch,
      title: ({ status }) =>
        status === 'running' ? 'Finding tools' : 'Found tools',
      work: 'thinking',
    };
  }

  const [, connector, tool] = connectorTool.exec(name) ?? [];

  if (connector && tool) {
    return {
      icon: Cable,
      inline: connectorImages,
      title: ({ status }) =>
        `${status === 'running' ? 'Using' : 'Used'} ${tool} from ${connector}`,
      work: 'thinking',
    };
  }

  return {
    icon: Wrench,
    title: ({ status }) =>
      `${status === 'running' ? 'Running' : 'Ran'} ${name}`,
    work: 'thinking',
  };
}

export function toolRenderer(name: string): FallbackRenderer {
  return isToolName(name) ? typed(name, renderers) : fallback(name);
}

export function stepTitle(name: string, view: ToolView) {
  const renderer = toolRenderer(name);

  const active = renderer.title({ ...view, status: 'running' });

  if (readApproval(view.details)?.decision === 'denied') {
    return renderer.declined ?? declinedTitle(active);
  }

  const titles: Record<CallStatus, string> = {
    done: renderer.title({ ...view, status: 'done' }),
    failed: failedTitle(active),
    running: active,
    stopped: active,
  };

  return titles[view.status];
}
