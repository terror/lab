export function assertNever(value: never): never {
  const variant = JSON.stringify(value, ['kind', 'role', 'status', 'type']);

  throw new Error(`Unexpected variant: ${variant}`);
}
