import { appIcons, renamedAppIcons } from './app-icons';
import { readTweaks } from './app-tweaks';

const icons = new Set([...appIcons, ...Object.keys(renamedAppIcons)]);

const scripts =
  /<script(?![^>]*\bsrc=)(?![^>]*\btype=)[^>]*>([\s\S]*?)<\/script>/gi;

const remote =
  /<(?:script|link|img|iframe|video|audio)\b[^>]*\b(?:src|href)=["']?(?:https?:)?\/\/[^"'\s>]+|@import\b|\bfetch\(|\bXMLHttpRequest\b|(?<!\bnew\s+)\burl\(\s*["']?(?:https?:)?\/\//i;

const color =
  /(?<!&)#(?:[\da-f]{8}|[\da-f]{6}|[\da-f]{3,4})\b(?=[\s;,)"'}])(?![^;(){}"']*\{)|\b(?:rgb|hsl)a?\(/gi;

const HARD_COLORS = 3;

function syntaxError(code: string) {
  try {
    new Bun.Transpiler({ loader: 'js' }).transformSync(code);

    return undefined;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

function broken(html: string) {
  const errors = [...html.matchAll(scripts)].flatMap(
    ([, code = '']) => syntaxError(code) ?? []
  );

  return [
    ...errors.map((error) => `A script does not parse: ${error}.`),
    ...(readTweaks(html) === undefined
      ? ['The lab-tweaks list is not valid, so its controls do not show.']
      : []),
    ...(remote.test(html)
      ? [
          'It loads something from the network, which is blocked. Put it inline.',
        ]
      : []),
    ...(/\b(?:local|session)Storage\b/.test(html)
      ? ['It uses browser storage, which fails here. Use lab.store.']
      : []),
    ...(/(?<![\w.])(?:window\.)?(?:alert|confirm|prompt)\(/.test(html)
      ? ['It opens a browser dialog, which is blocked. Use a dialog element.']
      : []),
  ];
}

function offStyle(html: string) {
  const unknown = [
    ...new Set(
      [...html.matchAll(/data-lucide=["']([a-z0-9-]+)["']/g)].flatMap(
        ([, name = '']) => (icons.has(name) ? [] : [name])
      )
    ),
  ];

  return [
    ...(unknown.length > 0
      ? [`These icons do not exist: ${unknown.join(', ')}.`]
      : []),
    ...((html.match(color)?.length ?? 0) >= HARD_COLORS
      ? [
          'It writes its own colors. Unless it is a game or the user asked for that look, use the theme variables, so it also works in dark mode.',
        ]
      : []),
    ...(/\bfont-family:(?!\s*(?:inherit|var\(|system-ui|-apple-system|ui-|sans-serif|monospace))/i.test(
      html
    )
      ? ['It sets a font. Leave the font out, unless the user asked for one.']
      : []),
  ];
}

function report(problems: string[]) {
  if (problems.length === 0) {
    return '';
  }

  return [
    '',
    '',
    'Fix these with one artifact_update, then carry on:',
    ...problems.map((problem) => `- ${problem}`),
  ].join('\n');
}

export function checkNewApp(html: string) {
  return report([...broken(html), ...offStyle(html)]);
}

export function checkAppEdit(before: string, html: string) {
  return broken(before).length > 0 ? '' : report(broken(html));
}
