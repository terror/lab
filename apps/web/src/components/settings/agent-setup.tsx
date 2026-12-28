import { CopyAction } from '@/components/shared/copy-action';
import { LogoTile } from '@/components/shared/logo-tile';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { inDesktopApp, inPhoneApp } from '@/lib/native';
import { usePersistentState } from '@/lib/storage';
import amp from '@lobehub/icons-static-svg/icons/amp.svg';
import claudeCode from '@lobehub/icons-static-svg/icons/claudecode.svg';
import codex from '@lobehub/icons-static-svg/icons/codex.svg';
import cursor from '@lobehub/icons-static-svg/icons/cursor.svg';
import gemini from '@lobehub/icons-static-svg/icons/geminicli.svg';
import copilot from '@lobehub/icons-static-svg/icons/githubcopilot.svg';
import grok from '@lobehub/icons-static-svg/icons/grok.svg';
import mcp from '@lobehub/icons-static-svg/icons/mcp.svg';
import opencode from '@lobehub/icons-static-svg/icons/opencode.svg';
import { ChevronDown } from 'lucide-react';
import { z } from 'zod';

type Setup = {
  command?: (address: string) => string;
  link?: (address: string) => string;
  logo?: string;
  name: string;
  step: string;
};

const RUN = 'Run this in your terminal.';

const setups = {
  'claude-code': {
    command: (address) =>
      `claude mcp add --scope user --transport http lab ${address} && claude mcp login lab`,
    logo: claudeCode,
    name: 'Claude Code',
    step: RUN,
  },
  codex: {
    command: (address) => `codex mcp add lab --url ${address}`,
    logo: codex,
    name: 'Codex',
    step: RUN,
  },
  cursor: {
    link: (url) =>
      `cursor://anysphere.cursor-deeplink/mcp/install?${new URLSearchParams({
        config: btoa(JSON.stringify({ url })),
        name: 'lab',
      }).toString()}`,
    logo: cursor,
    name: 'Cursor',
    step: 'Add this address to Cursor as an MCP server, then sign in from there.',
  },
  'vs-code': {
    link: (url) =>
      `vscode:mcp/install?${encodeURIComponent(
        JSON.stringify({ name: 'lab', type: 'http', url })
      )}`,
    name: 'VS Code',
    step: 'Add this address to VS Code as an MCP server, then start it.',
  },
  gemini: {
    command: (address) =>
      `gemini mcp add --scope user --transport http lab ${address}`,
    logo: gemini,
    name: 'Gemini CLI',
    step: 'Run this in your terminal, then enter /mcp auth lab in Gemini CLI.',
  },
  copilot: {
    command: (address) => `copilot mcp add --transport http lab ${address}`,
    logo: copilot,
    name: 'Copilot CLI',
    step: 'Run this in your terminal, then start Copilot CLI.',
  },
  opencode: {
    command: (address) =>
      `opencode mcp add lab --global --url ${address} && opencode mcp auth lab`,
    logo: opencode,
    name: 'OpenCode',
    step: RUN,
  },
  amp: {
    command: (address) => `amp mcp add lab ${address}`,
    logo: amp,
    name: 'Amp',
    step: 'Run this in your terminal, then start Amp.',
  },
  grok: {
    command: (address) => `grok mcp add --transport http lab ${address}`,
    logo: grok,
    name: 'Grok Build',
    step: 'Run this in your terminal, then start Grok Build.',
  },
  other: {
    logo: mcp,
    name: 'Another agent',
    step: 'Add this address to your agent as a remote MCP server.',
  },
} satisfies Record<string, Setup>;

const agentSchema = z.enum(
  Object.keys(setups) as [keyof typeof setups, ...(keyof typeof setups)[]]
);

const agents = agentSchema.options.map((id): Setup & { id: typeof id } => ({
  ...setups[id],
  id,
}));

function AgentName({ logo, name }: Pick<Setup, 'logo' | 'name'>) {
  return (
    <>
      <LogoTile logo={logo} size='sm'>
        {name.charAt(0)}
      </LogoTile>
      {name}
    </>
  );
}

export function AgentSetup() {
  const [chosen, setChosen] = usePersistentState(
    'coding-agent',
    agentSchema,
    'claude-code'
  );

  const { command, link, logo, name, step }: Setup = setups[chosen];

  const address = `${window.location.origin}/api/mcp`;
  const text = command?.(address) ?? address;
  const opens = link && !inDesktopApp() && !inPhoneApp();

  return (
    <div className='flex flex-col gap-2 rounded-card bg-muted p-3'>
      <div className='flex items-center justify-between gap-2'>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              aria-label={`Coding agent: ${name}`}
              className='-ml-1.5 gap-2 px-1.5'
              size='sm'
              variant='ghost'
            >
              <AgentName logo={logo} name={name} />
              <ChevronDown aria-hidden='true' />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align='start' className='min-w-48'>
            <DropdownMenuRadioGroup
              aria-label='Coding agent'
              onValueChange={(value) => setChosen(agentSchema.parse(value))}
              value={chosen}
            >
              {agents.map((agent) => (
                <DropdownMenuRadioItem
                  key={agent.id}
                  className='gap-2'
                  value={agent.id}
                >
                  <AgentName logo={agent.logo} name={agent.name} />
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
        {opens && (
          <Button asChild size='sm' variant='outline'>
            <a href={link(address)}>Add to {name}</a>
          </Button>
        )}
      </div>
      <div className='flex items-start gap-2'>
        <code className='min-w-0 flex-1 py-1.5 font-mono text-xs wrap-anywhere'>
          {text}
        </code>
        <CopyAction key={chosen} size='icon-sm' text={text} />
      </div>
      <p className='text-xs text-muted-foreground'>
        {step} Lab opens in your browser so you can approve it.
      </p>
    </div>
  );
}
