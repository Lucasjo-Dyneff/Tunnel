import type { ConfigService } from '@nestjs/config';
import type { Offer } from '@tunnel/database';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type { Env } from '../config/env.js';
import {
  HaugazelRequestError,
  type HaugazelClient,
} from './haugazel/haugazel.client.js';
import { OfferProbeService } from './offer-probe.service.js';
import { electricityProfile } from './particulier-profile.js';

const invoiceXml = readFileSync(
  join(import.meta.dirname, '__fixtures__/haugazel-simulation-elec-base.xml'),
  'utf8',
);

const CUSTOMER = `<c:customer xmlns:c="x"><c:customerNbr>C-SONDE</c:customerNbr></c:customer>`;
const CONTRACT = `<v1:contracts xmlns:v1="x"><v1:contract><v1:contractId>7</v1:contractId><v1:contractNbr>CT-SONDE</v1:contractNbr></v1:contract></v1:contracts>`;
const PDF = Buffer.from('%PDF');

const offer = (code: string) =>
  ({ haugazelCode: code, duration: 12 }) as unknown as Offer;

const input = (code = 'E-TEST') => ({
  energy: 'electricity' as const,
  offer: offer(code),
  profile: electricityProfile({ power: 6, option: 'BASE' }),
  postcode: '34000',
  city: 'Montpellier',
  invoiceXml,
});

type Call = (method: string, path: string, body: string) => Promise<Buffer>;

function setup(
  call: Call,
  settings: Record<string, unknown> = {},
) {
  const haugazel = { call: vi.fn(call) };
  const config = {
    get: (key: string) =>
      key in settings
        ? settings[key]
        : key === 'OFFER_PROBE_ENABLED'
          ? true
          : key === 'OFFER_PROBE_DOCUMENTS'
            ? ['CPV']
            : key.startsWith('OFFER_PROBE_CONTRACT')
              ? undefined
              : 'X',
  };
  const service = new OfferProbeService(
    haugazel as unknown as HaugazelClient,
    config as unknown as ConfigService<Env, true>,
  );
  return { service, haugazel };
}

const healthy: Call = async (_method, path) =>
  path.includes('createCustomer')
    ? Buffer.from(CUSTOMER)
    : path.includes('createContracts')
      ? Buffer.from(CONTRACT)
      : PDF;

const paths = (haugazel: { call: { mock: { calls: unknown[][] } } }) =>
  haugazel.call.mock.calls.map(([method, path]) => `${String(method)} ${String(path)}`);

describe('OfferProbeService', () => {
  it('crée le contrat de test une fois, change son produit puis génère un seul document (CPV)', async () => {
    const { service, haugazel } = setup(healthy);

    expect(await service.isSignable(input())).toBe(true);

    expect(paths(haugazel)).toEqual([
      'POST customers/v1/createCustomer',
      'POST contracts/v1/createContracts',
      'PUT contracts/v1/updateContracts',
      'POST document/v1/generateDocument',
    ]);
    const document = haugazel.call.mock.calls.find(([, p]) => p === 'document/v1/generateDocument');
    expect(document?.[2]).toContain('>CPV<');
    const update = haugazel.call.mock.calls.find(([, p]) => p === 'contracts/v1/updateContracts');
    expect(update?.[2]).toContain('<v1:productCode>E-TEST</v1:productCode>');
    expect(update?.[2]).toContain('CT-SONDE');
  });

  it('ne crée aucun contrat pour les offres suivantes : il met à jour le même', async () => {
    const { service, haugazel } = setup(healthy);

    await service.isSignable(input('E-A'));
    await service.isSignable(input('E-B'));
    await service.isSignable(input('E-C'));

    const all = paths(haugazel);
    expect(all.filter((p) => p.endsWith('createContracts'))).toHaveLength(1);
    expect(all.filter((p) => p.endsWith('createCustomer'))).toHaveLength(1);
    expect(all.filter((p) => p.endsWith('updateContracts'))).toHaveLength(3);
  });

  it("n'en crée aucun du tout quand le contrat de test est configuré", async () => {
    const { service, haugazel } = setup(healthy, {
      OFFER_PROBE_CONTRACT_ELEC: 'CT-EXISTANT',
    });

    expect(await service.isSignable(input())).toBe(true);

    const all = paths(haugazel);
    expect(all.some((p) => p.endsWith('createCustomer') || p.endsWith('createContracts'))).toBe(false);
    const update = haugazel.call.mock.calls.find(([, p]) => p === 'contracts/v1/updateContracts');
    expect(update?.[2]).toContain('CT-EXISTANT');
  });

  it("refuse une offre dont un document est refusé par Haugazel, et s'en souvient", async () => {
    const { service, haugazel } = setup(async (method, path, body) => {
      if (path.includes('generateDocument') && body.includes('>CPV<')) {
        throw new HaugazelRequestError(500, path);
      }
      return healthy(method, path, body);
    });

    expect(await service.isSignable(input())).toBe(false);
    const calls = haugazel.call.mock.calls.length;
    // Deuxième demande : réponse mémorisée, aucun nouvel appel
    expect(await service.isSignable(input())).toBe(false);
    expect(haugazel.call.mock.calls.length).toBe(calls);
  });

  it('génère en parallèle les documents configurés et refuse l\'offre si l\'un échoue', async () => {
    const { service, haugazel } = setup(
      async (method, path, body) => {
        if (path.includes('generateDocument') && body.includes('>SEPA<')) {
          throw new HaugazelRequestError(400, path);
        }
        return healthy(method, path, body);
      },
      { OFFER_PROBE_DOCUMENTS: ['CPV', 'SEPA'] },
    );

    expect(await service.isSignable(input())).toBe(false);
    expect(paths(haugazel).filter((p) => p.endsWith('generateDocument'))).toHaveLength(2);
  });

  it('un seul test pour des demandes simultanées de la même offre', async () => {
    const { service, haugazel } = setup(healthy);

    await Promise.all([service.isSignable(input()), service.isSignable(input())]);

    expect(paths(haugazel).filter((p) => p.endsWith('updateContracts'))).toHaveLength(1);
  });

  it('teste les offres une par une : le contrat de test est partagé', async () => {
    const order: string[] = [];
    const { service } = setup(async (method, path, body) => {
      if (path.endsWith('updateContracts')) {
        order.push(`début ${/<v1:productCode>(.*?)</.exec(body)?.[1]}`);
        await new Promise((resolve) => setTimeout(resolve, 5));
      }
      if (path.includes('generateDocument')) order.push('fin');
      return healthy(method, path, body);
    });

    await Promise.all([service.isSignable(input('E-A')), service.isSignable(input('E-B'))]);

    // jamais deux « début » de suite : l'un finit avant que l'autre commence
    expect(order).toEqual(['début E-A', 'fin', 'début E-B', 'fin']);
  });

  it("affiche l'offre quand Haugazel refuse de changer le produit (test impossible), sans la cacher", async () => {
    const { service, haugazel } = setup(async (method, path, body) => {
      if (path.endsWith('updateContracts')) throw new HaugazelRequestError(400, path);
      return healthy(method, path, body);
    });

    expect(await service.isSignable(input())).toBe(true);
    expect(paths(haugazel).some((p) => p.endsWith('generateDocument'))).toBe(false);
  });

  it("masque l'offre sans mémoriser quand Haugazel est injoignable", async () => {
    let down = true;
    const { service } = setup(async (method, path, body) => {
      if (down) throw new Error('réseau');
      return healthy(method, path, body);
    });

    expect(await service.isSignable(input())).toBe(false);
    down = false;
    // Panne passagère : le test est refait et l'offre réapparaît
    expect(await service.isSignable(input())).toBe(true);
  });

  it('ne fait rien quand le test est désactivé', async () => {
    const { service, haugazel } = setup(healthy, { OFFER_PROBE_ENABLED: false });

    expect(await service.isSignable(input())).toBe(true);
    expect(haugazel.call).not.toHaveBeenCalled();
  });
});
