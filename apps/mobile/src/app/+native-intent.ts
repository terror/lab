import { sharePath } from '@/lib/pages';

export function redirectSystemPath({
  initial,
  path,
}: {
  initial: boolean;
  path: string;
}) {
  return sharePath(path, initial, Date.now());
}
