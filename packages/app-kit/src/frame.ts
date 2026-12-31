import {
  APP_ERROR_LENGTH,
  APP_MESSAGE_LENGTH,
  APP_PART_LABEL_LENGTH,
  APP_PART_LENGTH,
} from '@lab/protocol/lengths';

import bridge from './frame/bridge.js' with { type: 'text' };
import grabber from './frame/grabber.js' with { type: 'text' };
import page from './frame/page.html' with { type: 'text' };
import picker from './frame/picker.js' with { type: 'text' };
import runner from './frame/runner.js' with { type: 'text' };
import tester from './frame/tester.js' with { type: 'text' };
import lab from './lab.js' with { type: 'text' };
import source from './source.js' with { type: 'text' };
import store from './store.js' with { type: 'text' };
import { callScript, fillTemplate, scriptElement } from './template';

const APP_SETTLED_MS = 700;

const runScript = callScript([runner], 'startRunner', {
  bridge: scriptElement(
    callScript(
      [lab, source, store, picker, grabber, tester, bridge],
      'startBridge',
      {
        labelLength: APP_PART_LABEL_LENGTH,
        messageLength: APP_MESSAGE_LENGTH,
        settledMs: APP_SETTLED_MS,
      }
    )
  ),
  errorLength: APP_ERROR_LENGTH,
  messageLength: APP_MESSAGE_LENGTH,
  partLength: APP_PART_LENGTH,
  prefetch: '<meta http-equiv="x-dns-prefetch-control" content="off">',
});

export const framePage = fillTemplate(page, {
  runner: scriptElement(runScript),
});

export function framePolicy(origin: string, ancestors: readonly string[]) {
  return [
    'sandbox allow-scripts allow-forms',
    "default-src 'none'",
    `script-src 'unsafe-inline' 'unsafe-eval' ${origin}/frame/vendor/`,
    "style-src 'unsafe-inline'",
    'img-src data: blob:',
    'media-src data: blob:',
    'font-src data:',
    "connect-src 'none'",
    "webrtc 'block'",
    "form-action 'none'",
    "base-uri 'none'",
    "object-src 'none'",
    `frame-ancestors ${[origin, ...ancestors].join(' ')}`,
  ].join('; ');
}
