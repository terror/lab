import type { BenchPictureName } from '@/components/ui/bench-pictures';

export const reach: {
  label: string;
  picture: BenchPictureName;
  text: string;
}[] = [
  {
    label: 'Web',
    picture: 'web',
    text: 'Lab searches the web. For a bigger question it sends subagents to look into several sides at once.',
  },
  {
    label: 'Maps',
    picture: 'map',
    text: 'Lab shows places on a map and gives directions between them.',
  },
  {
    label: 'Files',
    picture: 'files',
    text: 'Lab reads files and pictures. A project keeps chats, files and instructions together.',
  },
  {
    label: 'Connectors',
    picture: 'plug',
    text: 'Connect Gmail, GitHub, Notion, Todoist, Linear, Airtable, Sentry, Vercel, Cloudflare, Railway or Render.',
  },
  {
    label: 'Computer',
    picture: 'computer',
    text: 'Lab runs code on your own Mac, through the Mac app. Some accounts also have a private cloud computer. It asks before moving between them.',
  },
];
