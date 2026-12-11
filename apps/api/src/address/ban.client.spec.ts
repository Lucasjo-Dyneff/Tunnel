import { BadGatewayException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Env } from '../config/env.js';
import { BanClient } from './ban.client.js';

const client = (url = 'https://ban.test/base') =>
  new BanClient({
    get: () => url,
  } as unknown as ConfigService<Env, true>);

const stubFetch = (impl: () => Promise<Response>) => {
  const fetchFn = vi.fn<typeof fetch>(impl);
  vi.stubGlobal('fetch', fetchFn);
  return fetchFn;
};

describe('BanClient', () => {
  afterEach(() => vi.unstubAllGlobals());

  it("construit l'URL en gardant le chemin de base et ignore les paramètres vides", async () => {
    const fetchFn = stubFetch(async () => Response.json({ features: [] }));

    const data = await client().get('/search/', {
      query: { q: '8 bd du port', limit: 5, skip: undefined },
    });

    expect(data).toEqual({ features: [] });
    expect(String(fetchFn.mock.calls[0][0])).toBe(
      'https://ban.test/base/search/?q=8+bd+du+port&limit=5',
    );
  });

  it('renvoie 502 quand la BAN répond en erreur', async () => {
    stubFetch(async () => new Response('nope', { status: 503 }));

    await expect(client().get('search/')).rejects.toBeInstanceOf(
      BadGatewayException,
    );
  });

  it('renvoie 502 quand la BAN est injoignable', async () => {
    stubFetch(async () => {
      throw new TypeError('fetch failed');
    });

    await expect(client().get('search/')).rejects.toBeInstanceOf(
      BadGatewayException,
    );
  });
});
