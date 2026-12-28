import { scriptElements } from './elements';
import { appIcons, renamedAppIcons } from './icons';
import { readTweaks } from './tweaks';

const icons = new Set([...appIcons, ...Object.keys(renamedAppIcons)]);

const remote =
  /<(?:script|link|img|iframe|video|audio)\b[^<>]*\b(?:src|href)=["']?(?:https?:)?\/\/[^"'\s>]+|@import\b|\bfetch\(|\bXMLHttpRequest\b|(?<!\bnew\s+)\burl\(\s*["']?(?:https?:)?\/\//i;

const hexColor = /(?<!&)#(?:[\da-f]{8}|[\da-f]{6}|[\da-f]{3,4})(?=[\s,]|$)/gi;

const colorFunction = /\b(?:rgb|hsl)a?\(/gi;

const HARD_COLORS = 3;

function hardColors(html: string) {
  const parts = html.split(/(?=[;(){}"'])/);

  const hexColors = parts.flatMap((part, index) =>
    parts[index + 1]?.startsWith('{') ? [] : (part.match(hexColor) ?? [])
  );

  return hexColors.length + (html.match(colorFunction)?.length ?? 0);
}

function syntaxError(code: string) {
  try {
    new Bun.Transpiler({ loader: 'js' }).transformSync(code);

    return undefined;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

export type AppProblems = {
  colors: boolean;
  dialogs: boolean;
  errors: string[];
  font: boolean;
  icons: string[];
  network: boolean;
  storage: boolean;
  tweaks: boolean;
};

function broken(html: string): AppProblems {
  return {
    colors: false,
    dialogs: /(?<![\w.])(?:window\.)?(?:alert|confirm|prompt)\(/.test(html),
    errors: scriptElements(html).flatMap(({ code, tag }) =>
      /\b(?:src|type)=/i.test(tag) ? [] : (syntaxError(code) ?? [])
    ),
    font: false,
    icons: [],
    network: remote.test(html),
    storage: /\b(?:local|session)Storage\b/.test(html),
    tweaks: readTweaks(html) === undefined,
  };
}

function report(problems: AppProblems) {
  return Object.values(problems).some((problem) =>
    Array.isArray(problem) ? problem.length > 0 : problem
  )
    ? problems
    : undefined;
}

export function checkNewApp(html: string) {
  const names = [...html.matchAll(/data-lucide=["']([a-z0-9-]+)["']/g)].map(
    ([, name = '']) => name
  );

  return report({
    ...broken(html),
    colors: hardColors(html) >= HARD_COLORS,
    font: /\bfont-family:(?!\s*(?:inherit|var\(|system-ui|-apple-system|ui-|sans-serif|monospace))/i.test(
      html
    ),
    icons: [...new Set(names)].filter((name) => !icons.has(name)),
  });
}

export function checkAppEdit(before: string, html: string) {
  return report(broken(before)) ? undefined : report(broken(html));
}
