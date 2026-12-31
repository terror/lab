import { z } from 'zod';

const CHROME = 'chrome-extension://hibdbagmbbcniplkjcialalclcpgbici';

export const EXTENSION_ANCESTORS = [CHROME, 'moz-extension:'];

export function isExtension(origin: string) {
  return (
    origin === CHROME ||
    /^moz-extension:\/\/[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/.test(origin)
  );
}

export function opensInPanel(path: string) {
  return (
    !/%(2f|5c)/i.test(path) &&
    /^\/($|(apps|c|changelog|docs|documents|library|projects|scheduled|settings|welcome)(\/|$))/.test(
      path
    )
  );
}

export const labPlaceSchema = z.object({
  dark: z.boolean(),
  path: z.string(),
  signedIn: z.boolean(),
});

export type LabPlace = z.infer<typeof labPlaceSchema>;

export const panelFilesSchema = z.object({
  files: z.array(z.instanceof(File)).min(1),
  source: z.url(),
});

export type PanelFiles = z.infer<typeof panelFilesSchema>;
