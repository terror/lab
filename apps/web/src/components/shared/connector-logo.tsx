import airtable from '@/assets/logos/airtable.svg';
import gmail from '@/assets/logos/gmail.svg';
import googleCalendar from '@/assets/logos/google-calendar.svg';
import googleDocs from '@/assets/logos/google-docs.svg';
import googleDrive from '@/assets/logos/google-drive.svg';
import googleSheets from '@/assets/logos/google-sheets.svg';
import googleSlides from '@/assets/logos/google-slides.svg';
import googleTasks from '@/assets/logos/google-tasks.svg';
import linear from '@/assets/logos/linear.svg';
import render from '@/assets/logos/render.svg';
import sentry from '@/assets/logos/sentry.svg';
import todoist from '@/assets/logos/todoist.svg';
import { Sigil } from '@/components/ui/sigil';
import {
  type ConnectorServiceId,
  connectorServices,
} from '@lab/protocol/connectors';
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

const serviceLogos: Record<ConnectorServiceId, string> = {
  airtable,
  cloudflare,
  github,
  gmail,
  googleCalendar,
  googleDocs,
  googleDrive,
  googleSheets,
  googleSlides,
  googleTasks,
  linear,
  notion,
  railway,
  render,
  sentry,
  todoist,
  vercel,
};

const logos: [string, string][] = [
  ...Object.entries(serviceLogos).map(([id, logo]): [string, string] => [
    connectorServices[id as ConnectorServiceId].domain,
    logo,
  ]),
  ['exa.ai', exa],
  ['figma.com', figma],
  ['github.com', github],
  ['huggingface.co', huggingface],
  ['tavily.com', tavily],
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
      <Sigil seed={`connector:${host}`} size='md' />
    </LogoTile>
  );
}
