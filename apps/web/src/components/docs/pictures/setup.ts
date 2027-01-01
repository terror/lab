type Answers = {
  os: 'linux' | 'mac' | 'server';
  run: 'hosted' | 'llamacpp' | 'lmstudio' | 'ollama';
  where: 'here' | 'phones';
  who: 'home' | 'me';
};

type Room = 'devices' | 'household' | 'lab' | 'model';

type Step = { commands?: string[]; text: string; title: string };

const WALL =
  ' It has to listen to Docker too, so block its port in your firewall for everyone else.';

const model =
  '[Which model to pick](/docs/start/local-models#which-model-to-pick)';

export function roomsFor({ os, run, where, who }: Answers): Room[] {
  const away = os === 'server' || where === 'phones' || who === 'home';

  return [
    'lab',
    ...(run === 'hosted' ? [] : (['model'] as const)),
    ...(away ? (['devices'] as const) : []),
    ...(who === 'home' ? (['household'] as const) : []),
  ];
}

export function privacyOf({ os, run }: Answers) {
  if (run === 'hosted') {
    return 'The company that runs the model gets your chats.';
  }

  return os === 'server'
    ? 'Your messages to the model stay on the server.'
    : 'Your messages to the model stay on this computer.';
}

function addressStep({ os, who }: Answers): Step {
  const commands = [
    'tailscale serve --bg 3000',
    'lab address https://computer.example.ts.net',
  ];

  const other =
    '[Or use your own domain](/docs/running/address#your-own-domain).';
  const tailscale = 'Install [Tailscale](https://tailscale.com)';

  if (os === 'server') {
    return {
      commands: [...commands, 'lab people link'],
      text: `${tailscale} on the server and on each device. The first command prints the address, and the last one a link to sign in. ${other}`,
      title: 'Give Lab an address',
    };
  }

  return who === 'home'
    ? {
        commands,
        text: `So far, Lab opens only on this computer. ${tailscale} on it and on everyone’s devices. The first command prints the address. ${other}`,
        title: 'Give Lab an address',
      }
    : {
        commands,
        text: `${tailscale} on this computer and on each phone. The first command prints the address to open there. ${other}`,
        title: 'Open it on your phone',
      };
}

function modelSteps({ os, run }: Answers): Step[] {
  const linux = os !== 'mac';
  const wall = linux ? WALL : '';

  if (run === 'hosted') {
    return [
      {
        commands: ['lab providers --all', 'lab providers connect PROVIDER'],
        text: 'Choose one from the list. Lab asks for its key. You can [connect other services](/docs/start/services) the same way.',
        title: 'Connect a hosted model',
      },
    ];
  }

  const servers: Record<typeof run, Step> = {
    llamacpp: {
      commands: [
        `llama-server -m model.gguf --jinja -c 49152${linux ? ' --host 0.0.0.0' : ''}`,
      ],
      text: `Use a model that can use tools, and give it enough room for Lab.${wall} ${model}.`,
      title: 'Start llama.cpp',
    },
    lmstudio: {
      text: `Load a model with a context length of 32,000 or more, then start the server from the Developer tab.${wall} ${model}.`,
      title: 'Start LM Studio',
    },
    ollama: {
      commands: [
        'ollama pull gemma4:26b-a4b-it-qat',
        `${linux ? 'OLLAMA_HOST=0.0.0.0 ' : ''}OLLAMA_CONTEXT_LENGTH=49152 ollama serve`,
      ],
      text: `Get a model that can use tools, and give it enough room for Lab. In the Ollama app, that’s the context length in Settings.${wall} ${model}.`,
      title: 'Start Ollama',
    },
  };

  return [
    servers[run],
    {
      commands: ['lab providers connect local'],
      text: 'Lab usually finds it and fills in the address.',
      title: 'Connect your model',
    },
  ];
}

function stepsFor(answers: Answers): Step[] {
  const { os, who } = answers;

  return [
    {
      text: `${os === 'mac' ? 'Docker Desktop has everything Lab needs.' : 'Lab needs Docker Compose too. Docker Desktop has both.'} [Get Docker](https://docs.docker.com/get-docker).`,
      title: 'Start Docker',
    },
    {
      commands: [
        'curl -fsSL https://raw.githubusercontent.com/terror/lab/master/install.sh | sh',
      ],
      text:
        os === 'server'
          ? 'It asks for your email and starts Lab. Give Lab its address before you sign in. The other steps use the `lab` command it adds to your terminal.'
          : 'It asks for your email, starts Lab and prints a link. Open the link to choose your password. The other steps use the `lab` command it adds to your terminal.',
      title: 'Run the installer',
    },
    ...(roomsFor(answers).includes('devices') ? [addressStep(answers)] : []),
    ...modelSteps(answers),
    ...(who === 'home'
      ? [
          {
            commands: ['lab people invite sam@example.com'],
            text: 'Send each person the link you get. It lets them choose a password. You can also [set limits or remove someone](/docs/running/people).',
            title: 'Invite your household',
          },
        ]
      : []),
  ];
}

export function guideFor(answers: Answers) {
  return stepsFor(answers)
    .map(({ commands = [], text, title }, index) =>
      [
        `## ${index + 1}. ${title}`,
        text,
        ...commands.map((command) => `\`\`\`sh\n${command}\n\`\`\``),
      ].join('\n\n')
    )
    .join('\n\n');
}

export const questions = {
  os: {
    label: 'What will Lab run on?',
    options: [
      { label: 'Mac', value: 'mac' },
      { label: 'Linux', value: 'linux' },
      { label: 'A server', value: 'server' },
    ],
  },
  run: {
    label: 'What runs your model?',
    options: [
      { label: 'Ollama', value: 'ollama' },
      { label: 'LM Studio', value: 'lmstudio' },
      { label: 'llama.cpp', value: 'llamacpp' },
      { label: 'Hosted', value: 'hosted' },
    ],
  },
  where: {
    label: 'Where will you open it?',
    options: [
      { label: 'On that computer', value: 'here' },
      { label: 'On phones too', value: 'phones' },
    ],
  },
  who: {
    label: 'Who is it for?',
    options: [
      { label: 'Just me', value: 'me' },
      { label: 'My household', value: 'home' },
    ],
  },
} as const satisfies {
  [Name in keyof Answers]: {
    label: string;
    options: readonly { label: string; value: Answers[Name] }[];
  };
};
