import type { schema } from '@lab/db';

type Row = typeof schema.connector.$inferSelect;

export function nameSlug(name: string) {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 24);
}

export function connectorSlug({ name, slug }: Pick<Row, 'name' | 'slug'>) {
  return slug ?? (nameSlug(name) || 'connector');
}

export function connectorsExtensionName(ownerId: string) {
  return `connectors-${ownerId}`;
}
