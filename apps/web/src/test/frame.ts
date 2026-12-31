import bridge from '@lab/app-kit/bridge.js?raw';
import grabber from '@lab/app-kit/grabber.js?raw';
import lab from '@lab/app-kit/lab.js?raw';
import picker from '@lab/app-kit/picker.js?raw';
import runner from '@lab/app-kit/runner.js?raw';
import sources from '@lab/app-kit/source.js?raw';
import store from '@lab/app-kit/store.js?raw';
import { callScript, scriptElement } from '@lab/app-kit/template';
import tester from '@lab/app-kit/tester.js?raw';
import {
  APP_ERROR_LENGTH,
  APP_MESSAGE_LENGTH,
  APP_PART_LABEL_LENGTH,
  APP_PART_LENGTH,
} from '@lab/protocol/lengths';
import { onTestFinished } from 'vitest';

export async function openRunner() {
  const frame = document.createElement('iframe');

  onTestFinished(() => frame.remove());

  const run = callScript([runner], 'startRunner', {
    bridge: scriptElement(
      callScript(
        [lab, sources, store, picker, grabber, tester, bridge],
        'startBridge',
        {
          labelLength: APP_PART_LABEL_LENGTH,
          messageLength: APP_MESSAGE_LENGTH,
          settledMs: 0,
        }
      )
    ),
    errorLength: APP_ERROR_LENGTH,
    messageLength: APP_MESSAGE_LENGTH,
    partLength: APP_PART_LENGTH,
    prefetch: '',
  });

  frame.srcdoc = `<iframe id='a'></iframe><iframe id='b'></iframe>${scriptElement(run)}`;

  const opened = new Promise((resolve) => {
    frame.addEventListener('load', resolve, { once: true });
  });

  document.body.append(frame);

  await opened;

  return { frame, target: frame.contentDocument!.defaultView! };
}
