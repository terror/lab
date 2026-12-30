import searxng from '@/assets/logos/searxng.svg';
import aionlabs from '@lobehub/icons-static-svg/icons/aionlabs.svg';
import anthropic from '@lobehub/icons-static-svg/icons/anthropic.svg';
import baseten from '@lobehub/icons-static-svg/icons/baseten.svg';
import bytedance from '@lobehub/icons-static-svg/icons/bytedance.svg';
import cerebras from '@lobehub/icons-static-svg/icons/cerebras.svg';
import cohere from '@lobehub/icons-static-svg/icons/cohere.svg';
import deepseek from '@lobehub/icons-static-svg/icons/deepseek.svg';
import exa from '@lobehub/icons-static-svg/icons/exa.svg';
import fireworks from '@lobehub/icons-static-svg/icons/fireworks.svg';
import githubcopilot from '@lobehub/icons-static-svg/icons/githubcopilot.svg';
import google from '@lobehub/icons-static-svg/icons/google.svg';
import groq from '@lobehub/icons-static-svg/icons/groq.svg';
import huggingface from '@lobehub/icons-static-svg/icons/huggingface.svg';
import ibm from '@lobehub/icons-static-svg/icons/ibm.svg';
import inception from '@lobehub/icons-static-svg/icons/inception.svg';
import kimi from '@lobehub/icons-static-svg/icons/kimi.svg';
import liquid from '@lobehub/icons-static-svg/icons/liquid.svg';
import meta from '@lobehub/icons-static-svg/icons/meta.svg';
import minimax from '@lobehub/icons-static-svg/icons/minimax.svg';
import mistral from '@lobehub/icons-static-svg/icons/mistral.svg';
import moonshot from '@lobehub/icons-static-svg/icons/moonshot.svg';
import nova from '@lobehub/icons-static-svg/icons/nova.svg';
import nvidia from '@lobehub/icons-static-svg/icons/nvidia.svg';
import openai from '@lobehub/icons-static-svg/icons/openai.svg';
import opencode from '@lobehub/icons-static-svg/icons/opencode.svg';
import openrouter from '@lobehub/icons-static-svg/icons/openrouter.svg';
import poolside from '@lobehub/icons-static-svg/icons/poolside.svg';
import qwen from '@lobehub/icons-static-svg/icons/qwen.svg';
import reflection from '@lobehub/icons-static-svg/icons/reflection.svg';
import sakana from '@lobehub/icons-static-svg/icons/sakana.svg';
import stepfun from '@lobehub/icons-static-svg/icons/stepfun.svg';
import tencent from '@lobehub/icons-static-svg/icons/tencent.svg';
import together from '@lobehub/icons-static-svg/icons/together.svg';
import upstage from '@lobehub/icons-static-svg/icons/upstage.svg';
import vercel from '@lobehub/icons-static-svg/icons/vercel.svg';
import xai from '@lobehub/icons-static-svg/icons/xai.svg';
import xiaomimimo from '@lobehub/icons-static-svg/icons/xiaomimimo.svg';
import zai from '@lobehub/icons-static-svg/icons/zai.svg';
import type { ComponentProps } from 'react';

import { LogoTile } from './logo-tile';

const logos: [string, string][] = [
  ['aion-labs', aionlabs],
  ['amazon', nova],
  ['anthropic', anthropic],
  ['baseten', baseten],
  ['bytedance', bytedance],
  ['cerebras', cerebras],
  ['cohere', cohere],
  ['deepseek', deepseek],
  ['exa', exa],
  ['fireworks', fireworks],
  ['github-copilot', githubcopilot],
  ['google', google],
  ['groq', groq],
  ['huggingface', huggingface],
  ['ibm', ibm],
  ['inception', inception],
  ['kimi', kimi],
  ['liquid', liquid],
  ['meta', meta],
  ['minimax', minimax],
  ['mistral', mistral],
  ['moonshotai', moonshot],
  ['nvidia', nvidia],
  ['openai', openai],
  ['opencode', opencode],
  ['openrouter', openrouter],
  ['poolside', poolside],
  ['qwen', qwen],
  ['reflection', reflection],
  ['sakana', sakana],
  ['searxng', searxng],
  ['stepfun', stepfun],
  ['tencent', tencent],
  ['together', together],
  ['upstage', upstage],
  ['vercel', vercel],
  ['xai', xai],
  ['xiaomi', xiaomimimo],
  ['zai', zai],
];

export function ProviderLogo({
  id,
  name,
  size,
}: Pick<ComponentProps<typeof LogoTile>, 'size'> & {
  id: string;
  name: string;
}) {
  const logo = logos.find(([prefix]) => id.startsWith(prefix))?.[1];

  return (
    <LogoTile
      className='text-muted-foreground uppercase'
      logo={logo}
      size={size}
    >
      {name.charAt(0)}
    </LogoTile>
  );
}
