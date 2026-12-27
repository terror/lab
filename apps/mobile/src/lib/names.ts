export function typedName(value: string | undefined, limit: number) {
  return value?.trim().slice(0, limit);
}
