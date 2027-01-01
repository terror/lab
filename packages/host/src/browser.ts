import { abilities } from './contract';
import type { Shell } from './host';

export const browserShell: Shell = { abilities, calls: {}, events: {} };
