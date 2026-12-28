const aliases: Partial<Record<string, string>> = {
  alibaba: 'qwen',
  spacexai: 'xai',
  'x-ai': 'xai',
  'z-ai': 'zai',
};

const families: Partial<Record<string, string>> = {
  claude: 'anthropic',
  codestral: 'mistral',
  deepseek: 'deepseek',
  gemini: 'google',
  gemma: 'google',
  glm: 'zai',
  gpt: 'openai',
  grok: 'xai',
  kimi: 'moonshotai',
  llama: 'meta',
  mimo: 'xiaomi',
  minimax: 'minimax',
  muse: 'meta',
  qwen: 'qwen',
};

export function plainName(name: string) {
  return name.replace(/^[^:]+: /, '');
}

function ownerOf(id: string) {
  const [owner, ...rest] = id.replace(/^~/, '').toLowerCase().split('/');

  return rest.length > 0 && owner !== 'accounts' ? owner : undefined;
}

function familyOf(name: string) {
  const [family = ''] = /^[a-z]+/.exec(plainName(name).toLowerCase()) ?? [];

  return families[family];
}

export function modelMaker({
  id,
  name,
  provider,
}: {
  id: string;
  name: string;
  provider: string;
}) {
  const maker = ownerOf(id) ?? familyOf(name) ?? provider;

  return aliases[maker] ?? maker;
}
