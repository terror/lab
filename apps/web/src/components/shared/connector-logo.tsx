import airtable from '@/assets/logos/airtable.svg';
import gmail from '@/assets/logos/gmail.svg';
import linear from '@/assets/logos/linear.svg';
import render from '@/assets/logos/render.svg';
import sentry from '@/assets/logos/sentry.svg';
import todoist from '@/assets/logos/todoist.svg';
import { Sigil } from '@/components/ui/sigil';
import cloudflare from '@lobehub/icons-static-svg/icons/cloudflare.svg';
import exa from '@lobehub/icons-static-svg/icons/exa.svg';
import figma from '@lobehub/icons-static-svg/icons/figma.svg';
import github from '@lobehub/icons-static-svg/icons/github.svg';
import huggingface from '@lobehub/icons-static-svg/icons/huggingface.svg';
import notion from '@lobehub/icons-static-svg/icons/notion.svg';
import railway from '@lobehub/icons-static-svg/icons/railway.svg';
import tavily from '@lobehub/icons-static-svg/icons/tavily.svg';
import vercel from '@lobehub/icons-static-svg/icons/vercel.svg';
import zapier from '@lobehub/icons-static-svg/icons/zapier.svg';

import { LogoTile } from './logo-tile';

const logos: [string, string][] = [
  ['airtable.com', airtable],
  ['cloudflare.com', cloudflare],
  ['exa.ai', exa],
  ['figma.com', figma],
  ['github.com', github],
  ['githubcopilot.com', github],
  ['gmailmcp.googleapis.com', gmail],
  ['huggingface.co', huggingface],
  ['linear.app', linear],
  ['notion.com', notion],
  ['railway.com', railway],
  ['render.com', render],
  ['sentry.dev', sentry],
  ['tavily.com', tavily],
  ['todoist.net', todoist],
  ['vercel.com', vercel],
  ['zapier.com', zapier],
];

export function ConnectorLogo({
  className,
  host,
}: {
  className?: string;
  host: string;
}) {
  const logo = logos.find(([domain]) => `.${host}`.endsWith(`.${domain}`))?.[1];

  return (
    <LogoTile className={className} logo={logo}>
      <Sigil kind='connector' seed={`connector:${host}`} size='md' />
    </LogoTile>
  );
}
