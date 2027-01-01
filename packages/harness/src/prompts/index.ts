/// <reference path="./jinja.d.ts" />
import type { AppProblems } from '@lab/app-kit/check';
import { appClasses, appVariables } from '@lab/app-kit/kit';
import { cardExample, cardSignatures } from '@lab/protocol/cards';
import {
  STORE_KEY_LIMIT,
  STORE_VALUE_LENGTH,
  TAKEAWAY_LENGTH,
} from '@lab/protocol/lengths';

import type { NetworkMode } from '../network';
import mcp from './agents/mcp.jinja' with { type: 'text' };
import shared from './agents/shared.jinja' with { type: 'text' };
import subagent from './agents/subagent.jinja' with { type: 'text' };
import temporary from './agents/temporary.jinja' with { type: 'text' };
import readingLog from './examples/reading-log.html' with { type: 'text' };
import tweaks from './examples/tweaks.html' with { type: 'text' };
import ask from './helpers/ask.jinja' with { type: 'text' };
import compaction from './helpers/compaction.jinja' with { type: 'text' };
import status from './helpers/status.jinja' with { type: 'text' };
import takeaway from './helpers/takeaway.jinja' with { type: 'text' };
import tidy from './helpers/tidy.jinja' with { type: 'text' };
import title from './helpers/title.jinja' with { type: 'text' };
import appProblems from './notes/app_problems.jinja' with { type: 'text' };
import appTrial from './notes/app_trial.jinja' with { type: 'text' };
import reports from './notes/reports.jinja' with { type: 'text' };
import restarted from './notes/restarted.jinja' with { type: 'text' };
import webPage from './notes/web_page.jinja' with { type: 'text' };
import apps from './sections/apps.jinja' with { type: 'text' };
import artifactApps from './sections/artifact_apps.jinja' with { type: 'text' };
import artifacts from './sections/artifacts.jinja' with { type: 'text' };
import cards from './sections/cards.jinja' with { type: 'text' };
import codemode from './sections/codemode.jinja' with { type: 'text' };
import connector from './sections/connector.jinja' with { type: 'text' };
import date from './sections/date.jinja' with { type: 'text' };
import docs from './sections/docs.jinja' with { type: 'text' };
import formatting from './sections/formatting.jinja' with { type: 'text' };
import identity from './sections/identity.jinja' with { type: 'text' };
import images from './sections/images.jinja' with { type: 'text' };
import location from './sections/location.jinja' with { type: 'text' };
import memory from './sections/memory.jinja' with { type: 'text' };
import missing from './sections/missing.jinja' with { type: 'text' };
import places from './sections/places.jinja' with { type: 'text' };
import plan from './sections/plan.jinja' with { type: 'text' };
import preferences from './sections/preferences.jinja' with { type: 'text' };
import project from './sections/project.jinja' with { type: 'text' };
import sandbox from './sections/sandbox.jinja' with { type: 'text' };
import schedule from './sections/schedule.jinja' with { type: 'text' };
import skills from './sections/skills.jinja' with { type: 'text' };
import web from './sections/web.jinja' with { type: 'text' };
import webPages from './sections/web_pages.jinja' with { type: 'text' };
import { fixed, template } from './template';

type Named = { id: number; name: string };

type Fact = {
  day: string;
  details: boolean;
  id: string;
  stale: boolean;
  text: string;
};

type ReachableMac = {
  ask: boolean;
  connected: boolean;
  folder: string;
  name: string;
};

export { descriptions } from './descriptions';
export { mcpDescriptions } from './mcp-descriptions';

export const templates = {
  appProblems: template<AppProblems>(appProblems),
  appTrial: template<{
    blank: boolean;
    errors: readonly string[];
    stop: boolean;
    tested: boolean;
  }>(appTrial),
  apps: fixed(apps),
  artifactApps: template<{ keys: number; length: string }>(artifactApps)({
    keys: STORE_KEY_LIMIT,
    length: STORE_VALUE_LENGTH.toLocaleString('en-US'),
  }),
  artifacts: template<{
    classes: string;
    readingLog: string;
    tweaks: string;
    variables: string;
  }>(artifacts)({
    classes: Object.entries(appClasses)
      .map(([name, use]) => `- ${name}: ${use}`)
      .join('\n'),
    readingLog: readingLog.trimEnd(),
    tweaks: tweaks.trimEnd(),
    variables: appVariables.join(', '),
  }),
  ask: fixed(ask),
  cards: template<{ example: string; signatures: string }>(cards)({
    example: cardExample,
    signatures: cardSignatures.join('\n'),
  }),
  codemode: template<{ tools: string }>(codemode),
  compaction: template<{ instructions: string | null }>(compaction),
  connector: template<{
    count: number;
    name: string;
    prefix: string;
    scripts: string;
  }>(connector),
  date: template<{ today: string }>(date),
  docs: template<{ origin: string }>(docs),
  formatting: fixed(formatting),
  identity: fixed(identity),
  images: template<{ images: Named[]; searchable: boolean }>(images),
  mcp: fixed(mcp),
  memory: template<{
    general: Fact[];
    instructions: string;
    project: Fact[];
    referenceChats: boolean;
  }>(memory),
  missing: template<{ ability: string; key: string }>(missing),
  location: fixed(location),
  places: fixed(places),
  plan: template<{ edited: boolean; listing: string | null }>(plan),
  preferences: template<{ settings: string }>(preferences),
  project: template<{
    files: (Named & { size: number })[];
    instructions: string;
    project: Named | null;
  }>(project),
  reports: template<{ reports: { summary: string; title: string }[] }>(reports),
  restarted: fixed(restarted),
  sandbox: template<{
    cloud: { network: NetworkMode } | null;
    local: boolean;
    mac: ReachableMac | null;
    other: { mac: ReachableMac | null } | null;
  }>(sandbox),
  schedule: template<{ quiet: boolean; zone: string }>(schedule),
  shared: fixed(shared),
  skills: template<{
    skills: { description: string; id: string; name: string }[];
  }>(skills),
  status: fixed(status),
  subagent: fixed(subagent),
  takeaway: template<{ length: number }>(takeaway)({ length: TAKEAWAY_LENGTH }),
  temporary: fixed(temporary),
  tidy: fixed(tidy),
  title: fixed(title),
  web: fixed(web),
  webPage: template<{ text: string; title: string; url: string }>(webPage),
  webPages: fixed(webPages),
};
