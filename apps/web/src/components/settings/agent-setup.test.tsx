import { renderWithQuery } from '@/test/helpers';
import { afterEach, expect, test, vi } from 'vitest';

import { AgentSetup } from './agent-setup';

const address = `${window.location.origin}/api/mcp`;

afterEach(() => {
  delete window.labDesktop;
});

async function renderSetup() {
  const { screen } = await renderWithQuery(<AgentSetup />);

  const choose = async (name: string) => {
    await screen.getByRole('button', { name: /^Coding agent: / }).click();
    await screen.getByRole('menuitemradio', { name }).click();
  };

  return { choose, screen };
}

test('each agent shows its own way to connect', async () => {
  const { choose, screen } = await renderSetup();

  const shown = async (name: string) => {
    await choose(name);

    await expect
      .element(screen.getByRole('button', { name: `Coding agent: ${name}` }))
      .toBeVisible();

    return document.querySelector('code')?.textContent;
  };

  expect({
    amp: await shown('Amp'),
    another: await shown('Another agent'),
    claude: await shown('Claude Code'),
    codex: await shown('Codex'),
    copilot: await shown('Copilot CLI'),
    cursor: await shown('Cursor'),
    gemini: await shown('Gemini CLI'),
    grok: await shown('Grok Build'),
    opencode: await shown('OpenCode'),
    vscode: await shown('VS Code'),
  }).toEqual({
    amp: `amp mcp add lab ${address}`,
    another: address,
    claude: `claude mcp add --scope user --transport http lab ${address} && claude mcp login lab`,
    codex: `codex mcp add lab --url ${address}`,
    copilot: `copilot mcp add --transport http lab ${address}`,
    cursor: address,
    gemini: `gemini mcp add --scope user --transport http lab ${address}`,
    grok: `grok mcp add --transport http lab ${address}`,
    opencode: `opencode mcp add lab --global --url ${address} && opencode mcp auth lab`,
    vscode: address,
  });
});

test('editors can be set up with a link', async () => {
  const { choose, screen } = await renderSetup();

  const link = async (name: string) => {
    await choose(name);

    const button = screen.getByRole('link', { name: `Add to ${name}` });

    await expect.element(button).toBeVisible();

    return button.element().getAttribute('href');
  };

  expect([await link('Cursor'), await link('VS Code')]).toEqual([
    `cursor://anysphere.cursor-deeplink/mcp/install?config=${encodeURIComponent(btoa(JSON.stringify({ url: address })))}&name=lab`,
    `vscode:mcp/install?${encodeURIComponent(JSON.stringify({ name: 'lab', type: 'http', url: address }))}`,
  ]);
});

test('the desktop app leaves out links it can’t open', async () => {
  window.labDesktop = { invoke: vi.fn() };

  const { choose, screen } = await renderSetup();

  await choose('Cursor');

  await expect.element(screen.getByText(address)).toBeVisible();
  await expect.element(screen.getByRole('link')).not.toBeInTheDocument();
});
