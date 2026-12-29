import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { Button } from '@/components/ui/button';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '@/components/ui/input-group';
import { ListRow } from '@/components/ui/list-row';
import {
  commonChoice,
  countChoices,
  describeChoices,
  differentFirst,
  searchTools,
} from '@/lib/data/connector-tools';
import {
  type Connector,
  type ConnectorTool,
  chooseTools,
  useConnectorsUpdate,
} from '@/lib/data/connectors';
import { undoToast } from '@/lib/feel/notify';
import { plural } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { ToolChoice } from '@lab/protocol/connectors';
import { ChevronRight, Search } from 'lucide-react';
import { useState } from 'react';

import { ChoiceMenu } from './choice-menu';

const SHORT = 8;

const groups = [
  { label: 'May make changes', readOnly: false },
  { label: 'Read-only', readOnly: true },
];

type Group = (typeof groups)[number];

function ToolRow({
  connector,
  tool,
}: {
  connector: Connector;
  tool: ConnectorTool;
}) {
  const choose = useConnectorsUpdate(chooseTools);

  const [open, setOpen] = useState(false);

  return (
    <ListRow className='pr-1.5'>
      <Button
        aria-expanded={open}
        className='h-auto min-w-0 flex-1 flex-col items-start gap-0 border-0 p-0 text-left font-normal whitespace-normal hover:bg-transparent aria-expanded:bg-transparent'
        onClick={() => setOpen(!open)}
        variant='ghost'
      >
        <span
          className={cn(
            'w-full font-mono text-xs',
            open ? 'wrap-anywhere' : 'truncate',
            tool.choice === 'off' && 'text-muted-foreground'
          )}
        >
          {tool.name}
        </span>{' '}
        <span
          className={cn(
            'w-full text-muted-foreground',
            open ? 'wrap-anywhere whitespace-pre-wrap' : 'truncate'
          )}
        >
          {tool.description}
        </span>
      </Button>
      <ChoiceMenu
        label={tool.name}
        onChange={(choice) =>
          choose.mutate({ choices: { [tool.name]: choice }, id: connector.id })
        }
        value={tool.choice}
        variant={tool.choice === 'allow' ? 'ghost' : 'quiet'}
      />
    </ListRow>
  );
}

function ToolList({
  connector,
  tools,
}: {
  connector: Connector;
  tools: readonly ConnectorTool[];
}) {
  return (
    <ul className='flex flex-col'>
      {tools.map((tool) => (
        <ToolRow key={tool.name} connector={connector} tool={tool} />
      ))}
    </ul>
  );
}

function OrderedTools({
  connector,
  tools,
}: {
  connector: Connector;
  tools: readonly ConnectorTool[];
}) {
  const [order] = useState(
    () => new Map(differentFirst(tools).map(({ name }, index) => [name, index]))
  );

  const place = ({ name }: ConnectorTool) => order.get(name) ?? order.size;

  return (
    <ToolList
      connector={connector}
      tools={tools.toSorted((a, b) => place(a) - place(b))}
    />
  );
}

function StopAsking({
  connector,
  group,
  onConfirm,
  onOpenChange,
  open,
  tools,
}: {
  connector: Connector;
  group: Group;
  onConfirm: () => void;
  onOpenChange: (open: boolean) => void;
  open: boolean;
  tools: readonly ConnectorTool[];
}) {
  const { name } = connector;

  const { off } = countChoices(tools);

  const effect = group.readOnly
    ? `Lab will use the tools ${name} marks as read-only without asking you first, including new ones. ${name} decides which of its tools are read-only.`
    : `Lab will make changes in ${name} without asking you first, also in scheduled tasks. Something Lab reads could trick it into making one. New tools that may make changes still ask first.`;

  return (
    <ConfirmDialog
      action='Stop asking'
      description={
        off > 0
          ? `${effect} This also turns on ${plural(off, 'tool')}.`
          : effect
      }
      onConfirm={onConfirm}
      onOpenChange={onOpenChange}
      open={open}
      title={
        group.readOnly
          ? `Stop asking before ${name}’s read-only tools?`
          : `Stop asking before changes in ${name}?`
      }
      variant='default'
    />
  );
}

function ToolGroup({
  connector,
  folds,
  group,
  tools,
}: {
  connector: Connector;
  folds: boolean;
  group: Group;
  tools: readonly ConnectorTool[];
}) {
  const choose = useConnectorsUpdate(chooseTools);

  const [confirming, setConfirming] = useState(false);
  const [open, setOpen] = useState(!folds);

  const { id, trustReadOnly } = connector;

  const { label, readOnly } = group;

  const set = (choice: ToolChoice) =>
    choose.mutateAsync({
      choices: Object.fromEntries(tools.map(({ name }) => [name, choice])),
      id,
      trustReadOnly: readOnly ? choice === 'allow' : undefined,
    });

  const undo = () =>
    choose.mutate({
      choices: Object.fromEntries(
        tools.map(({ choice, name }) => [name, choice])
      ),
      id,
      trustReadOnly: readOnly ? trustReadOnly : undefined,
    });

  const change = async (choice: ToolChoice) => {
    if (choice === 'allow') {
      setConfirming(true);
      return;
    }

    await set(choice);

    const effect = choice === 'off' ? 'turned off' : 'set to ask first';

    undoToast(`${plural(tools.length, 'tool')} ${effect}.`, undo);
  };

  const text = (
    <span className='flex min-w-0 flex-col'>
      <span className='font-medium'>{label}</span>{' '}
      <span className='font-normal text-muted-foreground tabular-nums'>
        {describeChoices(tools)}
      </span>
    </span>
  );

  return (
    <section aria-label={label} className='flex flex-col'>
      <div className='-mx-3 flex min-h-11 items-center gap-3 rounded-menu px-3 py-1.5 text-sm'>
        <h2 className='min-w-0 flex-1'>
          {folds ? (
            <Button
              aria-expanded={open}
              className='h-auto w-full justify-start gap-2 border-0 p-0 text-left hover:bg-transparent aria-expanded:bg-transparent'
              onClick={() => setOpen(!open)}
              variant='ghost'
            >
              <ChevronRight
                aria-hidden='true'
                className={cn(
                  'size-3.5 shrink-0 text-muted-foreground transition-transform',
                  open && 'rotate-90'
                )}
              />
              {text}
            </Button>
          ) : (
            text
          )}
        </h2>
        {tools.length > 1 && (
          <ChoiceMenu
            label={label}
            onChange={(choice) => void change(choice).catch(() => undefined)}
            value={commonChoice(tools)}
            variant='outline'
          />
        )}
      </div>
      {open && (
        <div className={cn(folds && 'pl-5.5')}>
          <OrderedTools connector={connector} tools={tools} />
        </div>
      )}
      <StopAsking
        connector={connector}
        group={group}
        onConfirm={() => void set('allow').catch(() => undefined)}
        onOpenChange={setConfirming}
        open={confirming}
        tools={tools}
      />
    </section>
  );
}

function FoundTools({
  connector,
  search,
}: {
  connector: Connector;
  search: string;
}) {
  const found = searchTools(connector, search);

  if (found.length === 0) {
    return (
      <p className='py-6 text-center text-sm text-muted-foreground'>
        No matches
      </p>
    );
  }

  return groups.map(({ label, readOnly }) => {
    const tools = found.filter((tool) => tool.readOnly === readOnly);

    return (
      tools.length > 0 && (
        <section key={label} aria-label={label} className='flex flex-col'>
          <h2 className='py-1.5 text-sm font-medium'>{label}</h2>
          <ToolList connector={connector} tools={tools} />
        </section>
      )
    );
  });
}

export function ConnectorTools({ connector }: { connector: Connector }) {
  const [search, setSearch] = useState('');

  const { tools } = connector;

  const long = tools.length > SHORT;

  const kinds = groups
    .map((group) => ({
      group,
      tools: tools.filter(({ readOnly }) => readOnly === group.readOnly),
    }))
    .filter((kind) => kind.tools.length > 0);

  return (
    <div className='flex flex-col gap-4'>
      {long && (
        <InputGroup>
          <InputGroupAddon>
            <Search aria-hidden='true' />
          </InputGroupAddon>
          <InputGroupInput
            aria-label='Search tools'
            onChange={(event) => setSearch(event.target.value)}
            placeholder={`Search ${tools.length} tools`}
            value={search}
          />
        </InputGroup>
      )}
      {search.trim() ? (
        <FoundTools connector={connector} search={search} />
      ) : (
        kinds.map((kind) => (
          <ToolGroup
            key={kind.group.label}
            connector={connector}
            folds={long && kinds.length > 1}
            {...kind}
          />
        ))
      )}
    </div>
  );
}
