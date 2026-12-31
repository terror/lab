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

export function addFrame(html: string, parent = document.body) {
  const frame = document.createElement('iframe');

  onTestFinished(() => frame.remove());

  frame.srcdoc = html;
  parent.append(frame);

  return frame;
}

export async function openFrame(html: string, parent?: HTMLElement) {
  const frame = addFrame(html, parent);

  await new Promise((resolve) => {
    frame.addEventListener('load', resolve, { once: true });
  });

  return frame;
}

export async function openRunner() {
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

  const frame = await openFrame(
    `<iframe id='a'></iframe><iframe id='b'></iframe>${scriptElement(run)}`
  );

  return { frame, target: frame.contentDocument!.defaultView! };
}
