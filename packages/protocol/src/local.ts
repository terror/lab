export const LOCAL = 'local';

export function leavesServer(from: string | undefined, to: string) {
  return from === LOCAL && to !== LOCAL;
}
