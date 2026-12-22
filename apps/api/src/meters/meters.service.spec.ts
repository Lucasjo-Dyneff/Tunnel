import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type { EnergycomClient } from '../offers/energycom/energycom.client.js';
import { parseDeliveryPointResponse } from '../offers/energycom/energycom.parser.js';
import { meterStateOf, MetersService } from './meters.service.js';

const fixture = (name: string) =>
  readFileSync(
    join(import.meta.dirname, '../offers/__fixtures__', name),
    'utf8',
  );

function setup(response: ReturnType<typeof parseDeliveryPointResponse>) {
  const energycom = { deliveryPoint: vi.fn(async () => response) };
  return new MetersService(energycom as unknown as EnergycomClient);
}

describe('MetersService', () => {
  it('électricité : type, état, puissance et option du PDL', async () => {
    const service = setup(
      parseDeliveryPointResponse(fixture('energycom-pdl-c5-hphc.xml')),
    );
    const result = await service.lookup('electricity', '09712286431517');

    expect(result.status).toBe('found');
    if (result.status !== 'found') return;
    expect(result.meter).toMatchObject({
      energy: 'electricity',
      meterType: 'smart',
      power: 12,
      option: 'HPHC',
      state: 'in_service',
    });
    expect(result.meter).not.toHaveProperty('yearlyKwh');
    expect(result.meter.address.postcode).toMatch(/^\d{5}$/);
  });

  it('gaz : type, état et adresse complète du PCE', async () => {
    const service = setup(
      parseDeliveryPointResponse(fixture('energycom-pce-with-estimate.xml')),
    );
    const result = await service.lookup('gas', '21128146619280');

    expect(result.status).toBe('found');
    if (result.status !== 'found') return;
    expect(result.meter).toMatchObject({
      energy: 'gas',
      meterType: 'mechanical',
      power: null,
      option: null,
      address: { postcode: '85800', city: 'ST GILLES CROIX DE VIE' },
    });
    expect(result.meter.address.street).toBeTruthy();
  });

  it('compteur jamais activé', async () => {
    const point = {
      meterNumber: '21129473265955',
      state: 'NEVER_ACTIVATED',
      deliveryStatus: 'INACTIVE',
      street: null,
      postcode: '34000',
      city: 'MONTPELLIER',
      gridRate: 'T1',
      category: null,
      contractedCapacity: null,
      timeframeCapacities: [],
    };
    const result = await setup({ point, estimates: [] }).lookup(
      'gas',
      '21129473265955',
    );
    expect(result.status === 'found' && result.meter).toMatchObject({
      state: 'never_activated',
    });
  });

  it('compteur inconnu', async () => {
    const service = setup({ point: null, estimates: [] });
    expect(await service.lookup('gas', '12345678901234')).toEqual({
      status: 'not_found',
    });
  });

  it('compteur C4 : hors parcours particulier', async () => {
    const service = setup(
      parseDeliveryPointResponse(fixture('energycom-pdl-c4.xml')),
    );
    expect((await service.lookup('electricity', '00000000000012')).status).toBe(
      'not_eligible',
    );
  });
});

describe('meterStateOf', () => {
  it.each([
    ['IN_USE', 'ACTIVE', 'in_service'],
    ['IN_USE', 'INACTIVE', 'inactive'],
    ['CUT', 'ACTIVE', 'cut'],
    ['NOT_IN_USE', null, 'out_of_service'],
    ['UNDER_CONSTRUCTION', null, 'under_construction'],
    // état non précisé : statut de livraison
    ['UNKNOWN', 'ACTIVE', 'active'],
    [null, 'INACTIVE', 'inactive'],
    [null, null, null],
  ])('state %s / deliverystatus %s → %s', (state, deliveryStatus, expected) => {
    expect(meterStateOf({ state, deliveryStatus })).toBe(expected);
  });
});
