import {
  type ToolName,
  isToolName,
  readApproval,
  readDetails,
} from '@lab/server/schemas';
import { Cable, PackageSearch, Wrench } from 'lucide-react';

import { artifactRenderers } from './artifacts';
import { askRenderers } from './ask';
import { chatRenderers } from './chats';
import { codemodeRenderers } from './codemode';
import { connectorRenderers } from './connectors';
import { delegateRenderers } from './delegate';
import { imageRenderers } from './images';
import { libraryRenderers } from './library';
import { manageRenderers } from './manage';
import { memoryRenderers } from './memory';
import { outputRenderers } from './output';
import { planRenderers } from './plan';
import { preferencesRenderers } from './preferences';
import { projectRenderers } from './project';
import { sandboxRenderers } from './sandbox';
import { scheduleRenderers } from './schedule';
import { skillRenderers } from './skills';
import type { FallbackRenderer, ToolRenderers, ToolView } from './types';
import { webRenderers } from './web';

const renderers: ToolRenderers = {
  ...artifactRenderers,
  ...askRenderers,
  ...chatRenderers,
  ...codemodeRenderers((name, view) => toolRenderer(name).title(view)),
  ...connectorRenderers,
  ...delegateRenderers,
  ...imageRenderers,
  ...libraryRenderers,
  ...manageRenderers,
  ...memoryRenderers,
  ...outputRenderers,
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

  const read = (view: ToolView) => ({
    ...view,
    approval: readApproval(view.details),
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
      title: ({ active }) => (active ? 'Finding tools' : 'Found tools'),
    };
  }

  const [, connector, tool] = connectorTool.exec(name) ?? [];

  if (connector && tool) {
    return {
      icon: Cable,
      title: ({ active }) =>
        `${active ? 'Using' : 'Used'} ${tool} from ${connector}`,
    };
  }

  return {
    icon: Wrench,
    title: ({ active }) => `${active ? 'Running' : 'Ran'} ${name}`,
  };
}

export function toolRenderer(name: string): FallbackRenderer {
  return isToolName(name) ? typed(name, renderers) : fallback(name);
}
