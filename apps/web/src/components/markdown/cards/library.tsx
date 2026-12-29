import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Meter } from '@/components/ui/meter';
import { Choose } from '@/lib/chat/choose';
import {
  type ElementNode,
  type Library,
  createLibrary,
  defineComponent,
  isElementNode,
} from '@openuidev/lang-core';
import { type ComponentType, use } from 'react';
import { z } from 'zod';

type Part = ComponentType<{ props: Record<string, unknown> }>;

function group<T extends z.ZodObject>(name: string, props: T, component: Part) {
  return defineComponent({ component, description: name, name, props });
}

function leaf<T extends z.ZodObject>(
  name: string,
  schema: T,
  Leaf: ComponentType<{ value: z.infer<T> }>
) {
  return group(name, schema, ({ props }) => {
    const { data, success } = schema.safeParse(props);

    return success ? <Leaf value={data} /> : null;
  });
}

function elements(items: unknown) {
  return Array.isArray(items) ? items.filter(isElementNode) : [];
}

function Parts({ items }: { items: unknown }) {
  return elements(items).map((node, index) => (
    <CardPart key={node.componentId ?? index} node={node} />
  ));
}

const Stat = leaf(
  'Stat',
  z.object({
    label: z.string(),
    value: z.string(),
    note: z.string().optional(),
  }),
  ({ value: { label, note, value } }) => (
    <Card className='min-w-32 flex-1 gap-1 px-4 py-3' variant='inset'>
      <span className='text-xs text-muted-foreground'>{label}</span>
      <span className='text-2xl font-semibold tracking-tight tabular-nums'>
        {value}
      </span>
      {note && <span className='text-xs text-muted-foreground'>{note}</span>}
    </Card>
  )
);

const Stats = group(
  'Stats',
  z.object({ items: z.array(Stat.ref) }),
  ({ props: { items } }) => (
    <div className='flex flex-wrap gap-2'>
      <Parts items={items} />
    </div>
  )
);

const barSchema = z.object({
  label: z.string(),
  amount: z.number(),
  display: z.string(),
});

const Bar = leaf('Bar', barSchema, () => null);

const Bars = group(
  'Bars',
  z.object({ title: z.string(), items: z.array(Bar.ref) }),
  ({ props: { items, title } }) => {
    const bars = elements(items).flatMap(
      ({ props }) => barSchema.safeParse(props).data ?? []
    );

    const largest = Math.max(0, ...bars.map(({ amount }) => amount));

    return (
      <Card className='gap-3' variant='inset'>
        {typeof title === 'string' && (
          <p className='text-sm font-medium'>{title}</p>
        )}
        {bars.map(({ amount, display, label }) => (
          <div key={label} className='flex flex-col gap-1.5'>
            <div className='flex justify-between gap-4 text-sm'>
              <span>{label}</span>
              <span className='shrink-0 text-muted-foreground tabular-nums'>
                {display}
              </span>
            </div>
            <Meter
              label={label}
              value={largest > 0 ? Math.max(0, amount) / largest : 0}
              valueText={display}
            />
          </div>
        ))}
      </Card>
    );
  }
);

const Table = leaf(
  'Table',
  z.object({
    columns: z.array(z.string()),
    rows: z.array(z.array(z.string())),
  }),
  ({ value: { columns, rows } }) => (
    <Card className='overflow-x-auto py-2' variant='inset'>
      <table className='w-full text-left text-sm'>
        <thead>
          <tr>
            {columns.map((column) => (
              <th
                key={column}
                className='py-2 pr-6 font-medium text-muted-foreground last:pr-0'
                scope='col'
              >
                {column || <span className='sr-only'>Name</span>}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(([name, ...cells]) => (
            <tr key={name} className='border-t align-top'>
              <th className='py-2 pr-6 font-medium' scope='row'>
                {name}
              </th>
              {cells.map((cell, index) => (
                <td key={columns[index + 1]} className='py-2 pr-6 last:pr-0'>
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  )
);

const stepSchema = z.object({
  title: z.string(),
  detail: z.string().optional(),
});

const Step = leaf('Step', stepSchema, () => null);

const Steps = group(
  'Steps',
  z.object({ items: z.array(Step.ref) }),
  ({ props: { items } }) => {
    const steps = elements(items).flatMap(
      ({ props }) => stepSchema.safeParse(props).data ?? []
    );

    return (
      <Card variant='inset'>
        <ol className='flex flex-col gap-3 text-sm'>
          {steps.map(({ detail, title }, index) => (
            <li key={title} className='flex gap-3'>
              <span
                aria-hidden='true'
                className='w-4 shrink-0 text-right text-muted-foreground tabular-nums'
              >
                {index + 1}
              </span>
              <span className='flex min-w-0 flex-col gap-0.5'>
                <span className='font-medium'>{title}</span>
                {detail && (
                  <span className='text-muted-foreground'>{detail}</span>
                )}
              </span>
            </li>
          ))}
        </ol>
      </Card>
    );
  }
);

const Choice = leaf(
  'Choice',
  z.object({ label: z.string() }),
  ({ value: { label } }) => {
    const choose = use(Choose);

    return (
      <Button
        className='h-auto min-h-8 whitespace-normal'
        disabled={!choose}
        onClick={() => choose?.(label)}
        variant='outline'
      >
        {label}
      </Button>
    );
  }
);

const Choices = group(
  'Choices',
  z.object({ items: z.array(Choice.ref) }),
  ({ props: { items } }) => (
    <div className='flex flex-wrap gap-2'>
      <Parts items={items} />
    </div>
  )
);

const Root = group(
  'Card',
  z.object({
    children: z.array(
      z.union([Stats.ref, Bars.ref, Table.ref, Steps.ref, Choices.ref])
    ),
  }),
  ({ props: { children } }) => (
    <div className='flex flex-col gap-2'>
      <Parts items={children} />
    </div>
  )
);

export const library: Library<Part> = createLibrary<Part>({
  components: [
    Root,
    Stats,
    Stat,
    Bars,
    Bar,
    Table,
    Steps,
    Step,
    Choices,
    Choice,
  ],
  root: 'Card',
});

export function CardPart({ node }: { node: ElementNode }) {
  const Shown = library.components[node.typeName]?.component;

  return Shown ? <Shown props={node.props} /> : null;
}
