import { Composer } from '@/components/composer/composer';
import { Button } from '@/components/ui/button';
import { Toaster } from '@/components/ui/sonner';
import { paste } from '@/test/composer';
import { renderWithQuery, stubFetch } from '@/test/helpers';
import { useState } from 'react';
import { expect, onTestFinished, test, vi } from 'vitest';
import { userEvent } from 'vitest/browser';

class FakeRecognition extends EventTarget {
  static available?: () => Promise<string>;
  static current: FakeRecognition | undefined;
  static install?: () => Promise<boolean>;

  continuous = false;
  interimResults = false;
  lang = '';
  listening = false;
  processLocally = false;

  constructor() {
    super();
    FakeRecognition.current = this;
  }

  abort() {
    if (!this.listening) {
      return;
    }

    this.listening = false;
    this.emit('end');
  }

  emit(type: string, fields: object = {}) {
    this.dispatchEvent(Object.assign(new Event(type), fields));
  }

  start() {
    this.listening = true;
  }

  stop() {
    if (!this.listening) {
      return;
    }

    this.listening = false;

    setTimeout(() => {
      this.emit('result', { results: [[{ transcript: 'bar' }]] });
      this.emit('end');
    });
  }
}

function Harness({
  initial,
  onSubmit,
  running,
}: {
  initial: string;
  onSubmit: (content: string) => void;
  running: boolean;
}) {
  const [draft, setDraft] = useState(initial);

  return (
    <>
      <Composer
        attachments={[]}
        draft={draft}
        draftId='new'
        model={undefined}
        onAttachmentsChange={() => undefined}
        onDraftChange={setDraft}
        onModelChange={() => undefined}
        onSubmit={onSubmit}
        running={running}
      />
      <Button onClick={() => setDraft((current) => `qux\n\n${current}`)}>
        Restore
      </Button>
      <Toaster />
    </>
  );
}

const noModels = () => Response.json({ default: null, models: [] });

async function render(
  recognition: typeof FakeRecognition | undefined,
  {
    handler = noModels,
    initial = 'foo',
    onSubmit = () => undefined,
    running = false,
  }: {
    handler?: Parameters<typeof stubFetch>[0];
    initial?: string;
    onSubmit?: (content: string) => void;
    running?: boolean;
  } = {}
) {
  stubFetch(handler);

  vi.stubGlobal('SpeechRecognition', recognition);
  vi.stubGlobal('webkitSpeechRecognition', undefined);

  return (
    await renderWithQuery(
      <Harness initial={initial} onSubmit={onSubmit} running={running} />
    )
  ).screen;
}

test('dictation adds what you say to the draft until you stop it', async () => {
  const screen = await render(FakeRecognition);

  await screen.getByRole('button', { name: 'Dictate' }).click();

  FakeRecognition.current?.emit('result', {
    results: [[{ transcript: 'bar' }], [{ transcript: ' baz' }]],
  });

  await expect
    .element(screen.getByLabelText('Message'))
    .toHaveValue('foo bar baz');

  await screen.getByRole('button', { name: 'Stop dictation' }).click();

  await expect
    .element(screen.getByRole('button', { name: 'Dictate' }))
    .toHaveAttribute('aria-pressed', 'false');

  expect(FakeRecognition.current?.listening).toBe(false);
});

test('dictation stays on the device once its language is there', async () => {
  let status = 'downloadable';

  class LocalRecognition extends FakeRecognition {
    static override available = () => Promise.resolve(status);

    static override install = () => {
      status = 'available';

      return Promise.resolve(true);
    };
  }

  const screen = await render(LocalRecognition);

  const local: (boolean | undefined)[] = [];

  for (let press = 0; press < 2; press += 1) {
    await screen.getByRole('button', { name: 'Dictate' }).click();
    await expect.poll(() => FakeRecognition.current?.listening).toBe(true);

    local.push(FakeRecognition.current?.processLocally);

    await screen.getByRole('button', { name: 'Stop dictation' }).click();
  }

  expect(local).toEqual([false, true]);
});

test('stopping before dictation starts keeps it from listening', async () => {
  const status = Promise.withResolvers<string>();

  class LocalRecognition extends FakeRecognition {
    static override available = () => status.promise;
  }

  const screen = await render(LocalRecognition);

  await screen.getByRole('button', { name: 'Dictate' }).click();
  await screen.getByRole('button', { name: 'Stop dictation' }).click();

  status.resolve('available');

  await expect
    .element(screen.getByRole('button', { name: 'Dictate' }))
    .toHaveAttribute('aria-pressed', 'false');

  expect(FakeRecognition.current?.listening).toBe(false);
});

test('leaving before dictation starts keeps it from listening', async () => {
  const status = Promise.withResolvers<string>();

  class LocalRecognition extends FakeRecognition {
    static override available = () => status.promise;
  }

  const screen = await render(LocalRecognition);

  await screen.getByRole('button', { name: 'Dictate' }).click();
  await screen.unmount();

  status.resolve('available');

  await new Promise((resolve) => setTimeout(resolve));

  expect(FakeRecognition.current?.listening).toBe(false);
});

test('dictation explains why it stopped', async () => {
  const screen = await render(FakeRecognition);

  await screen.getByRole('button', { name: 'Dictate' }).click();

  FakeRecognition.current?.emit('error', { error: 'not-allowed' });
  FakeRecognition.current?.emit('end');

  await expect
    .element(
      screen.getByText('Couldn’t use the microphone. Allow access to dictate.')
    )
    .toBeVisible();
});

test('dictation is hidden where the browser cannot recognize speech', async () => {
  const screen = await render(undefined);

  await expect.element(screen.getByLabelText('Message')).toBeVisible();

  expect(screen.getByRole('button', { name: 'Dictate' }).query()).toBeNull();
});

test('typing while dictating keeps what you type', async () => {
  const screen = await render(FakeRecognition);

  await screen.getByRole('button', { name: 'Dictate' }).click();

  FakeRecognition.current?.emit('result', {
    results: [[{ transcript: 'bar' }]],
  });

  await screen.getByLabelText('Message').click();
  await userEvent.keyboard('{End}x');

  await expect
    .element(screen.getByLabelText('Message'))
    .toHaveValue('foo barx');
});

test('dictating keeps text restored to the draft', async () => {
  const screen = await render(FakeRecognition);

  await screen.getByRole('button', { name: 'Dictate' }).click();

  FakeRecognition.current?.emit('result', {
    results: [[{ transcript: 'bar' }]],
  });

  await screen.getByRole('button', { name: 'Restore' }).click();

  FakeRecognition.current?.emit('result', {
    results: [[{ transcript: 'bar baz' }]],
  });

  await expect
    .element(screen.getByLabelText('Message'))
    .toHaveValue('qux\n\nfoo bar baz');
});

test('during a run the mic stays until dictation stops, then hands focus to the message', async () => {
  const screen = await render(FakeRecognition, { initial: '', running: true });

  await screen.getByRole('button', { name: 'Dictate' }).click();

  FakeRecognition.current?.emit('result', {
    results: [[{ transcript: 'foo' }]],
  });

  await screen.getByRole('button', { name: 'Stop dictation' }).click();

  await expect
    .poll(() => document.activeElement)
    .toBe(screen.getByLabelText('Message').element());

  expect(screen.getByRole('button', { name: 'Dictate' }).query()).toBeNull();
});

test('sending ignores what dictation hears late', async () => {
  const screen = await render(FakeRecognition);

  await screen.getByRole('button', { name: 'Dictate' }).click();

  await screen.getByLabelText('Message').click();
  await userEvent.keyboard('{Enter}');

  FakeRecognition.current?.emit('result', {
    results: [[{ transcript: 'bar' }]],
  });

  await expect.element(screen.getByLabelText('Message')).toHaveValue('foo');
});

function openFromHomeScreen() {
  vi.spyOn(navigator, 'maxTouchPoints', 'get').mockReturnValue(5);

  Object.assign(navigator, { standalone: true });

  onTestFinished(() => {
    Reflect.deleteProperty(navigator, 'standalone');
  });
}

async function renderRecorder(
  written: () => Response | Promise<Response>,
  onSubmit?: (content: string) => void,
  own = false
) {
  if (!own) {
    openFromHomeScreen();
  }

  const context = new AudioContext();

  onTestFinished(() => context.close());

  const { stream } = context.createMediaStreamDestination();

  vi.spyOn(navigator.mediaDevices, 'getUserMedia').mockResolvedValue(stream);

  const bodies: unknown[] = [];

  const handler = (url: URL, init?: RequestInit) => {
    if (url.pathname !== '/api/dictation') {
      return noModels();
    }

    if (init?.method !== 'POST') {
      return Response.json({ available: true, own });
    }

    bodies.push(init.body);

    return written();
  };

  return {
    bodies,
    screen: await render(own ? undefined : FakeRecognition, {
      handler,
      onSubmit,
    }),
    stream,
  };
}

test('the home screen app records what you say and writes it down', async () => {
  const { bodies, screen, stream } = await renderRecorder(() =>
    Response.json({ text: 'bar' })
  );

  await screen.getByRole('button', { name: 'Dictate' }).click();
  await screen.getByRole('button', { name: 'Stop dictation' }).click();

  await expect.element(screen.getByLabelText('Message')).toHaveValue('foo bar');

  expect([
    bodies.map(
      (body) =>
        body instanceof FormData && [body.has('audio'), body.get('type')]
    ),
    stream.getTracks().map(({ readyState }) => readyState),
  ]).toEqual([[[true, 'audio/webm']], ['ended']]);
});

test('with your own speech server, every browser records what you say', async () => {
  const { bodies, screen } = await renderRecorder(
    () => Response.json({ text: 'bar' }),
    undefined,
    true
  );

  await screen.getByRole('button', { name: 'Dictate' }).click();
  await screen.getByRole('button', { name: 'Stop dictation' }).click();

  await expect.element(screen.getByLabelText('Message')).toHaveValue('foo bar');

  expect(bodies.length).toBe(1);
});

test('stopping or sending before the microphone opens records nothing', async () => {
  const onSubmit = vi.fn<(content: string) => void>();

  const { bodies, screen, stream } = await renderRecorder(
    () => Response.json({ text: 'bar' }),
    onSubmit
  );

  const microphones = vi.spyOn(navigator.mediaDevices, 'getUserMedia');

  const tracks: MediaStreamTrack[] = [];

  for (const name of ['Stop dictation', 'Send']) {
    const microphone = stream.clone();
    const opened = Promise.withResolvers<MediaStream>();

    microphones.mockReturnValue(opened.promise);

    await screen.getByRole('button', { name: 'Dictate' }).click();
    await screen.getByRole('button', { name }).click();

    opened.resolve(microphone);
    tracks.push(...microphone.getTracks());

    await expect
      .element(screen.getByRole('button', { name: 'Dictate' }))
      .toBeEnabled();
  }

  expect({
    bodies,
    sent: onSubmit.mock.calls,
    tracks: tracks.map(({ readyState }) => readyState),
  }).toEqual({
    bodies: [],
    sent: [['foo']],
    tracks: ['ended', 'ended'],
  });
});

test('sending while recording writes down what you said first', async () => {
  const onSubmit = vi.fn<(content: string) => void>();

  const written = Promise.withResolvers<Response>();

  const { screen } = await renderRecorder(() => written.promise, onSubmit);

  await screen.getByRole('button', { name: 'Dictate' }).click();

  const send = screen.getByRole('button', { name: 'Send' });

  await send.click();

  await expect.element(send).toBeDisabled();
  await expect.element(send).toHaveAttribute('aria-busy', 'true');

  expect(onSubmit).not.toHaveBeenCalled();

  written.resolve(Response.json({ text: 'bar' }));

  await expect.poll(() => onSubmit.mock.calls).toEqual([['foo bar']]);
  await expect.element(send).toBeEnabled();
});

test('sending while recording waits for a file attached since', async () => {
  const onSubmit = vi.fn<(content: string) => void>();

  const bytes = Promise.withResolvers<ArrayBuffer>();
  const written = Promise.withResolvers<Response>();

  vi.spyOn(File.prototype, 'arrayBuffer').mockReturnValue(bytes.promise);

  const { screen } = await renderRecorder(() => written.promise, onSubmit);

  await screen.getByRole('button', { name: 'Dictate' }).click();
  await screen.getByRole('button', { name: 'Send' }).click();

  const message = screen.getByLabelText('Message');

  paste(message.element(), [new File(['baz'], 'baz')]);
  written.resolve(Response.json({ text: 'bar' }));

  await expect.element(message).toHaveValue('foo bar');

  expect(onSubmit).not.toHaveBeenCalled();

  bytes.resolve(new ArrayBuffer());

  await expect.poll(() => onSubmit.mock.calls).toEqual([['foo bar']]);
});

test('sending while recording keeps the draft when writing it down fails', async () => {
  const onSubmit = vi.fn<(content: string) => void>();

  const { screen } = await renderRecorder(
    () => Response.json({ error: 'bar' }, { status: 502 }),
    onSubmit
  );

  await screen.getByRole('button', { name: 'Dictate' }).click();

  const send = screen.getByRole('button', { name: 'Send' });

  await send.click();

  await expect.element(screen.getByText('bar')).toBeVisible();
  await expect.element(send).toBeEnabled();
  await expect.element(screen.getByLabelText('Message')).toHaveValue('foo');

  expect(onSubmit).not.toHaveBeenCalled();
});

test('a recording that couldn’t be written down can be tried again', async () => {
  const answers = [
    Response.json({ error: 'bar' }, { status: 502 }),
    Response.json({ error: 'baz' }, { status: 502 }),
    Response.json({ text: 'qux' }),
  ];

  const { bodies, screen } = await renderRecorder(
    () => answers.shift() ?? Response.error()
  );

  await screen.getByRole('button', { name: 'Dictate' }).click();
  await screen.getByRole('button', { name: 'Stop dictation' }).click();

  for (const message of ['bar', 'baz']) {
    await screen
      .getByRole('listitem')
      .filter({ hasText: message })
      .getByRole('button', { name: 'Retry' })
      .click();
  }

  await expect.element(screen.getByLabelText('Message')).toHaveValue('foo qux');

  const recordings = bodies.map(
    (body) => body instanceof FormData && body.get('audio')
  );

  expect([recordings.length, new Set(recordings).size]).toEqual([3, 1]);
});
