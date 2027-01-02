const { execFileSync } = require('node:child_process');
const { mkdirSync, readFileSync, statSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');

const MISSING = 4;

const [address, folder] = process.argv.slice(-2);

const BROWSERS = ['chromium-headless-shell', 'chromium', 'chromium-browser'];

const DEADLINE_MS = 45_000;

const DOCUMENTS = 3;

const DOCUMENT_BYTES = 30_000_000;

const DOWNLOAD_MS = 10_000;

const LOCAL = [
  'localhost',
  '*.localhost',
  '0.0.0.0',
  '10.*',
  '127.*',
  '169.254.*',
  '192.168.*',
  '[::1]',
  ...Array.from({ length: 16 }, (_, index) => `172.${16 + index}.*`),
];

const TEXT_LENGTH = 500_000;

const PICTURE_HEIGHT = 4000;

const SETTLE_MS = 8000;

const VIEWPORT = { height: 900, width: 1280 };

function installed() {
  for (const name of BROWSERS) {
    try {
      return execFileSync('which', [name], { encoding: 'utf8' }).trim();
    } catch {
      continue;
    }
  }

  return undefined;
}

function isPdf(response) {
  const type = response.headers()['content-type'] ?? '';

  return (
    response.status() < 300 &&
    (/^application\/pdf\b/i.test(type) ||
      /\.pdf$/i.test(new URL(response.url()).pathname))
  );
}

async function textOf(frame) {
  const text = await frame
    .evaluate(() => document.body?.innerText ?? '')
    .catch(() => '');

  return { text: text.trim(), url: frame.url() };
}

function within(frames) {
  let left = TEXT_LENGTH;

  return frames.map(({ text, url }) => {
    const kept = text.slice(0, left);

    left -= kept.length;

    return { text: kept, url };
  });
}

async function downloaded(download) {
  const path = await Promise.race([
    download.path().catch(() => undefined),
    new Promise((resolve) => setTimeout(resolve, DOWNLOAD_MS)),
  ]);

  return path && statSync(path).size <= DOCUMENT_BYTES
    ? readFileSync(path)
    : undefined;
}

function isDocument(body) {
  return (
    body !== undefined &&
    body.length <= DOCUMENT_BYTES &&
    body.subarray(0, 5).toString('latin1') === '%PDF-'
  );
}

async function whole(context, response) {
  const again = await context.request
    .get(response.url(), { timeout: 20_000 })
    .then((fetched) => fetched.body())
    .catch(() => undefined);

  if (isDocument(again) || response.status() !== 200) {
    return again;
  }

  return response.body().catch(() => undefined);
}

async function view(browser) {
  const context = await browser.newContext({ viewport: VIEWPORT });

  const page = await context.newPage();

  const found = new Map();

  const downloads = [];

  page.on('response', (response) => {
    if (isPdf(response) && found.size < DOCUMENTS) {
      found.set(response.url(), response);
    }
  });

  page.on('download', (download) => downloads.push(download));

  const arrived = await page.goto(address, {
    timeout: 20_000,
    waitUntil: 'domcontentloaded',
  });

  if (arrived && arrived.status() >= 400) {
    throw new Error(`The page answered ${arrived.status()}.`);
  }

  await page
    .waitForLoadState('networkidle', { timeout: SETTLE_MS })
    .catch(() => undefined);

  const frames = within(await Promise.all(page.frames().map(textOf)));

  mkdirSync(folder, { recursive: true });

  const documents = [];

  const keep = (url, body) => {
    const fresh = documents.every((document) => document.url !== url);

    if (fresh && isDocument(body) && documents.length < DOCUMENTS) {
      const path = join(folder, `document-${documents.length + 1}.pdf`);

      writeFileSync(path, body);
      documents.push({ path, url });
    }
  };

  for (const [url, response] of found) {
    keep(url, await whole(context, response));
  }

  for (const download of downloads.slice(0, DOCUMENTS)) {
    keep(download.url(), await downloaded(download));
  }

  const picture = join(folder, 'page.png');

  const height = await page.evaluate(
    () => document.documentElement.scrollHeight
  );

  await page.screenshot({
    clip: {
      height: Math.min(Math.max(height, VIEWPORT.height), PICTURE_HEIGHT),
      width: VIEWPORT.width,
      x: 0,
      y: 0,
    },
    fullPage: true,
    path: picture,
  });

  return { documents, frames, picture, title: await page.title() };
}

function proxy() {
  const relay = URL.parse(
    process.env.HTTPS_PROXY ?? process.env.HTTP_PROXY ?? ''
  );

  return (
    relay && {
      password: decodeURIComponent(relay.password),
      server: relay.origin,
      username: decodeURIComponent(relay.username),
    }
  );
}

function driver() {
  try {
    return require('playwright-core').chromium;
  } catch {
    return process.exit(MISSING);
  }
}

async function main() {
  const relay = proxy();

  const alone = `--host-rules=${LOCAL.map((host) => `MAP ${host} ~NOTFOUND`).join(', ')}`;

  const browser = await driver()
    .launch({
      args: ['--disable-dev-shm-usage', ...(relay ? [] : [alone])],
      executablePath: installed(),
      proxy: relay ?? undefined,
    })
    .catch((error) => {
      console.error(String(error));

      return process.exit(MISSING);
    });

  try {
    const page = JSON.stringify(await view(browser));

    console.log(`\npage=${Buffer.from(page).toString('base64')}`);
  } finally {
    await browser.close();
  }
}

setTimeout(() => process.exit(1), DEADLINE_MS).unref();

main().catch((error) => {
  console.error(String(error));

  process.exit(1);
});
