const architectures = {
  arm64: { id: 0xc000_00b7, socket: 198 },
  x64: { id: 0xc000_003e, socket: 41 },
};

export type Architecture = keyof typeof architectures;

const code = { and: 0x54, atLeast: 0x35, equal: 0x15, load: 0x20, end: 0x06 };

const offset = { architecture: 4, call: 0, family: 16, protocol: 32, type: 24 };

const family = { inet: 2, inet6: 10, netlink: 16, unix: 1 };

const protocol = { any: 0, tcp: 6, udp: 17 };

const FOREIGN_CALLS = 0x4000_0000;

const SEQUENCED = 5;

const REFUSE = 0x0005_0061;

const ALLOW = 0x7fff_0000;

type Target = 'allow' | 'internet' | 'next' | 'refuse';

type Step = [code: number, value: number, yes?: Target, no?: Target];

export function socketFilter(architecture: Architecture) {
  const { id, socket } = architectures[architecture];

  const which: Step[] = [
    [code.load, offset.architecture],
    [code.equal, id, 'next', 'refuse'],
    [code.load, offset.call],
    [code.atLeast, FOREIGN_CALLS, 'refuse'],
    [code.equal, socket, 'next', 'allow'],
    [code.load, offset.family],
    [code.equal, family.unix, 'allow'],
    [code.equal, family.netlink, 'allow'],
    [code.equal, family.inet, 'internet'],
    [code.equal, family.inet6, 'internet', 'refuse'],
  ];

  const internet: Step[] = [
    [code.load, offset.type],
    [code.and, 0xf],
    [code.equal, SEQUENCED, 'refuse'],
    [code.load, offset.protocol],
    [code.equal, protocol.any, 'allow'],
    [code.equal, protocol.tcp, 'allow'],
    [code.equal, protocol.udp, 'allow'],
  ];

  const steps: Step[] = [
    ...which,
    ...internet,
    [code.end, REFUSE],
    [code.end, ALLOW],
  ];

  const targets = {
    allow: steps.length - 1,
    internet: which.length,
    refuse: steps.length - 2,
  };

  const filter = Buffer.alloc(steps.length * 8);

  for (const [
    index,
    [step, value, yes = 'next', no = 'next'],
  ] of steps.entries()) {
    const jump = (target: Target) =>
      target === 'next' ? 0 : targets[target] - index - 1;

    filter.writeUInt16LE(step, index * 8);
    filter.writeUInt8(jump(yes), index * 8 + 2);
    filter.writeUInt8(jump(no), index * 8 + 3);
    filter.writeUInt32LE(value, index * 8 + 4);
  }

  return filter;
}
