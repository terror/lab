import {
  type OAuthClientProvider,
  UnauthorizedError,
} from '@modelcontextprotocol/sdk/client/auth.js';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import type {
  OAuthClientInformationMixed,
  OAuthTokens,
} from '@modelcontextprotocol/sdk/shared/auth.js';

import app from '../src/app';
import { call } from './client';

const REDIRECT = 'http://localhost:1234/callback';

export function newAgent(
  name = 'foo',
  options: Partial<OAuthClientProvider> = {}
) {
  const saved: {
    client?: OAuthClientInformationMixed;
    tokens?: OAuthTokens;
    url?: URL;
    verifier: string;
  } = { verifier: '' };

  const authProvider: OAuthClientProvider = {
    clientInformation: () => saved.client,
    clientMetadata: {
      client_name: name,
      grant_types: ['authorization_code', 'refresh_token'],
      redirect_uris: [REDIRECT],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
    },
    codeVerifier: () => saved.verifier,
    redirectToAuthorization: (url) => {
      saved.url = url;
    },
    redirectUrl: REDIRECT,
    saveClientInformation: (client) => {
      saved.client = client;
    },
    saveCodeVerifier: (verifier) => {
      saved.verifier = verifier;
    },
    saveTokens: (tokens) => {
      saved.tokens = tokens;
    },
    tokens: () => saved.tokens,
    ...options,
  };

  const open = () => {
    const client = new Client({ name: 'foo', version: '1.0.0' });

    const transport = new StreamableHTTPClientTransport(
      new URL('http://localhost:3000/api/mcp'),
      {
        authProvider,
        fetch: async (url, init) =>
          app.request(url, init, { timeout: () => undefined }),
      }
    );

    return { client, connected: client.connect(transport), transport };
  };

  return { open, saved };
}

export async function approve(headers: Headers, url: URL, accept = true) {
  const asked = await app.request(url, { headers });

  const page = await app.request(asked.headers.get('location') ?? '');

  const request = new URL(
    page.headers.get('location') ?? '',
    url
  ).searchParams.get('request');

  const { body } = await call(headers, 'POST', '/auth/oauth2/consent', {
    accept,
    oauth_query: request,
  });

  return new URL(body.url);
}

export async function connect(
  headers: Headers,
  name?: string,
  options?: Partial<OAuthClientProvider>
) {
  const fresh = newAgent(name, options);

  const { connected, transport } = fresh.open();

  const refused = await connected.catch((error: unknown) => error);

  if (!(refused instanceof UnauthorizedError) || !fresh.saved.url) {
    throw refused;
  }

  const answered = await approve(headers, fresh.saved.url);

  await transport.finishAuth(answered.searchParams.get('code') ?? '');

  return fresh;
}

export async function agent(
  headers: Headers,
  { changes = false, control = false } = {}
) {
  const { open, saved } = await connect(headers);

  await call(headers, 'PUT', `/mcp/agents/${saved.client?.client_id}`, {
    changes: changes || control,
    control,
  });

  const { client, connected } = open();

  await connected;

  return async (name: string, args: Record<string, unknown> = {}) => {
    const { content, isError = false } = await client.callTool({
      arguments: args,
      name,
    });

    const [{ text }] = content as [{ text: string }];

    return { isError, text };
  };
}
