import type { ConnectorTool } from '@/lib/data/connectors';
import { plural } from '@/lib/format';
import { TOOL_CHOICES, type ToolChoice } from '@lab/protocol/connectors';

type Tools = { name: string; tools: readonly ConnectorTool[] };

const choiceLabels: Record<ToolChoice, string> = {
  allow: 'Without asking',
  ask: 'Ask first',
  off: 'Off',
};

export const toolChoices = TOOL_CHOICES.map((value) => ({
  label: choiceLabels[value],
  value,
}));

const fillers = new Set(
  'a an the it its can could does do to my i lab is there you me for of in on with'.split(
    ' '
  )
);

const synonyms = [
  ['delete', 'remove'],
  ['create', 'add', 'new'],
  ['update', 'edit', 'change', 'set'],
  ['get', 'read', 'view', 'show'],
];

function words(text: string) {
  return text
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
}

function singular(word: string) {
  return word.length > 3 ? word.replace(/s$/, '') : word;
}

export function searchTools({ name: connector, tools }: Tools, query: string) {
  const own = new Set(words(connector));

  const wanted = words(query)
    .filter((word) => !fillers.has(word) && !own.has(word))
    .map(singular)
    .map((word) => synonyms.find((group) => group.includes(word)) ?? [word]);

  const matches = (text: string) => {
    const found = words(text);

    return wanted.every((starts) =>
      starts.some((start) => found.some((word) => word.startsWith(start)))
    );
  };

  const named = tools.filter(({ name }) => matches(name));

  const described = tools.filter(
    (tool) =>
      !named.includes(tool) && matches(`${tool.name} ${tool.description}`)
  );

  return [...named, ...described];
}

export function countChoices(tools: readonly ConnectorTool[]) {
  const counts: Record<ToolChoice, number> = { allow: 0, ask: 0, off: 0 };

  for (const { choice } of tools) {
    counts[choice] += 1;
  }

  return counts;
}

export function commonChoice(tools: readonly ConnectorTool[]) {
  const [first] = tools;

  return tools.every(({ choice }) => choice === first?.choice)
    ? first?.choice
    : undefined;
}

export function differentFirst(tools: readonly ConnectorTool[]) {
  const counts = countChoices(tools);

  const usual = Math.max(...Object.values(counts));

  return tools.toSorted(
    (a, b) =>
      Number(counts[a.choice] === usual) - Number(counts[b.choice] === usual)
  );
}

export function describeChoices(tools: readonly ConnectorTool[]) {
  if (commonChoice(tools)) {
    return plural(tools.length, 'tool');
  }

  const { allow, ask, off } = countChoices(tools);

  return [
    ask > 0 && `${ask} ask first`,
    allow > 0 && `${allow} without asking`,
    off > 0 && `${off} off`,
  ]
    .filter(Boolean)
    .join(', ');
}

export function describeAccess({ name, tools }: Tools) {
  const change = countChoices(tools.filter(({ readOnly }) => !readOnly));

  const read = countChoices(tools.filter(({ readOnly }) => readOnly));

  if (tools.length === 0) {
    return 'This connector has no tools.';
  }

  if (change.allow > 0) {
    return `Lab uses ${plural(change.allow, 'tool')} that may make changes without asking. Something Lab reads could trick it into making one.`;
  }

  if (change.ask + read.allow + read.ask === 0) {
    return 'All of these tools are off.';
  }

  if (read.allow === 0) {
    return 'Lab asks before using any of these tools.';
  }

  if (read.ask > 0) {
    return `Lab uses ${plural(read.allow, 'read-only tool')} without asking, and asks before the rest.`;
  }

  return change.ask === 0
    ? `Lab can only read from ${name}, and does it without asking.`
    : 'Lab asks before using tools that may make changes.';
}
