import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ConfigService } from '@nestjs/config';
import type { SimulateOffersRequest } from '@tunnel/shared';
import { describe, expect, it, vi } from 'vitest';
import type { Env } from '../config/env.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { EnergycomClient } from './energycom/energycom.client.js';
import { parseDeliveryPointResponse } from './energycom/energycom.parser.js';
import {
  HaugazelSimulationError,
  type HaugazelClient,
} from './haugazel/haugazel.client.js';
import type { OfferProbeService } from './offer-probe.service.js';
import { OffersService } from './offers.service.js';

const fixture = (name: string) =>
  readFileSync(join(import.meta.dirname, '__fixtures__', name), 'utf8');

const SIMULATION = fixture('haugazel-simulation-elec-base.xml');

const offer = (
  code: string,
  order: number,
  energy = 'electricite',
  isProfessional = false,
) => ({
  id: `id-${code}`,
  name: `Offre ${code}`,
  haugazelCode: code,
  duration: -1,
  percentageInfo: 'Prix variable',
  commercialDescription: null,
  energy,
  isProfessional,
  order,
});

// Offres du back du tunnel
const OFFERS = [
  offer('E-PART-OPEN', 1),
  offer('E-PRO-OPEN', 2, 'electricite', true),
  offer('E-PART-C4', 3),
  offer('E-PART-OPEN-2', 0),
  offer('G-PART', 0, 'gaz'),
  offer('G-PRO', 1, 'gaz', true),
];

function setup(options: { simulate?: (body: string) => Promise<string> } = {}) {
  const prisma = {
    offer: {
      findMany: vi.fn(
        async ({
          where,
        }: {
          where: { energy: string; isProfessional: boolean };
        }) =>
          OFFERS.filter(
            (o) =>
              o.energy === where.energy &&
              o.isProfessional === where.isProfessional,
          ).sort((x, y) => x.order - y.order),
      ),
    },
  };
  const haugazel = {
    simulate: vi.fn(options.simulate ?? (async () => SIMULATION)),
  };
  const energycom = { deliveryPoint: vi.fn() };
  // Test des offres à remise : par défaut, tout se signe
  const probe = {
    isSignable: vi.fn(
      async (_input: {
        offer: { haugazelCode: string };
        energy: string;
        postcode: string;
        city: string;
      }) => true,
    ),
  };
  const config = {
    get: (key: string) =>
      key.endsWith('SUPPLIER_ID') ? 'SUPPLIER' : undefined,
  };

  const service = new OffersService(
    prisma as unknown as PrismaService,
    haugazel as unknown as HaugazelClient,
    energycom as unknown as EnergycomClient,
    config as unknown as ConfigService<Env, true>,
    probe as unknown as OfferProbeService,
  );
  return { service, prisma, haugazel, energycom, probe };
}

const declaredElectricity: SimulateOffersRequest = {
  energy: 'electricity',
  situation: 'change',
  address: { postcode: '34000', city: 'Montpellier' },
  electricity: { power: 6, option: 'BASE' },
};

const productCodeOf = (body: string) =>
  /<ctrparam:productCode>(.*)<\/ctrparam:productCode>/.exec(body)?.[1];

describe('OffersService', () => {
  it("chiffre les offres particulier du back pour l'énergie choisie", async () => {
    const { service, haugazel, prisma } = setup();
    const result = await service.simulate(declaredElectricity);

    expect(prisma.offer.findMany).toHaveBeenCalledWith({
      where: { energy: 'electricite', isProfessional: false },
      orderBy: { order: 'asc' },
    });
    expect(result.status).toBe('ok');
    if (result.status !== 'ok') return;
    // ordre du back-office ; la première est mise en avant
    expect(result.offers.map((o) => o.haugazelCode)).toEqual([
      'E-PART-OPEN-2',
      'E-PART-OPEN',
      'E-PART-C4',
    ]);
    expect(result.offers.map((o) => o.recommended)).toEqual([
      true,
      false,
      false,
    ]);
    // Haugazel ne sert qu'au prix : une simulation par offre
    expect(haugazel.simulate).toHaveBeenCalledTimes(3);
  });

  it('calcule les prix depuis la facture simulée', async () => {
    const { service } = setup();
    const result = await service.simulate(declaredElectricity);
    if (result.status !== 'ok') throw new Error(result.status);

    expect(result.offers[0]).toMatchObject({
      yearlyTtc: 674.56,
      monthlyTtc: 61.32, // 674.56 / 11
      subscriptionYearlyTtc: 141.2,
      consumptionYearlyTtc: 683.36,
      discountYearlyTtc: -150,
      kwhPriceTtc: 0.2502, // 683.36 / 2731 kWh
    });
    expect(result.profile).toEqual({
      source: 'declared',
      power: 6,
      option: 'BASE',
      kwh: 2731,
      postcode: '34000',
      city: 'Montpellier',
    });
  });

  it("masque une offre à remise dont le contrat de test n'aboutit pas", async () => {
    const { service, probe } = setup();
    probe.isSignable.mockImplementation(
      async ({ offer }) =>
        offer.haugazelCode !== 'E-PART-OPEN',
    );

    const result = await service.simulate(declaredElectricity);

    expect(result.status).toBe('ok');
    if (result.status !== 'ok') return;
    expect(result.offers.map((o) => o.haugazelCode)).toEqual([
      'E-PART-OPEN-2',
      'E-PART-C4',
    ]);
    // Un test par offre chiffrée
    expect(probe.isSignable).toHaveBeenCalledTimes(3);
    expect(probe.isSignable.mock.calls[0]?.[0]).toMatchObject({
      energy: 'electricity',
      postcode: '34000',
      city: 'Montpellier',
    });
  });

  it('recommande une offre visible quand la première est masquée', async () => {
    const { service, probe } = setup();
    probe.isSignable.mockImplementation(
      async ({ offer }) =>
        offer.haugazelCode !== 'E-PART-OPEN-2',
    );

    const result = await service.simulate(declaredElectricity);

    if (result.status !== 'ok') throw new Error('simulation attendue');
    expect(result.offers.filter((o) => o.recommended)).toHaveLength(1);
    expect(result.offers.map((o) => o.haugazelCode)).not.toContain(
      'E-PART-OPEN-2',
    );
  });

  it('éprouve chaque offre proposée, avec ou sans remise', async () => {
    const withoutDiscount = SIMULATION.replace(
      /<ns127:lines type="detail-discount">[\s\S]*?<\/ns127:lines>/,
      '',
    );
    expect(withoutDiscount).not.toContain('detail-discount');
    const { service, probe } = setup({ simulate: async () => withoutDiscount });

    const result = await service.simulate(declaredElectricity);

    if (result.status !== 'ok') throw new Error('simulation attendue');
    expect(result.offers).toHaveLength(3);
    expect(probe.isSignable).toHaveBeenCalledTimes(3);
  });

  it('retire une offre que Haugazel refuse de chiffrer', async () => {
    const { service } = setup({
      simulate: async (body) => {
        if (productCodeOf(body) === 'E-PART-OPEN')
          throw new HaugazelSimulationError(500, false);
        return SIMULATION;
      },
    });
    const result = await service.simulate(declaredElectricity);

    expect(
      result.status === 'ok' && result.offers.map((o) => o.haugazelCode),
    ).toEqual(['E-PART-OPEN-2', 'E-PART-C4']);
  });

  it('signale une commune hors zone', async () => {
    const { service } = setup({
      simulate: async () => {
        throw new HaugazelSimulationError(500, true);
      },
    });
    expect(await service.simulate(declaredElectricity)).toEqual({
      status: 'no_simulation_zone',
      energy: 'electricity',
    });
  });

  it('demande la consommation quand elle manque', async () => {
    const { service, haugazel } = setup();
    expect(
      await service.simulate({ ...declaredElectricity, electricity: null }),
    ).toEqual({
      status: 'consumption_required',
      energy: 'electricity',
      missing: ['power'],
    });
    expect(haugazel.simulate).not.toHaveBeenCalled();
  });

  it('liste tout ce qui manque, dans l’ordre du parcours', async () => {
    const { service } = setup();
    expect(
      await service.simulate({
        ...declaredElectricity,
        electricity: null,
        address: null,
      }),
    ).toMatchObject({ missing: ['power', 'address'] });
  });

  it('gaz sans compteur : ne demande jamais la consommation, utilise celle par défaut', async () => {
    const { service } = setup();
    expect(
      await service.simulate({
        energy: 'gas',
        situation: 'movedIn',
        address: { postcode: '34000', city: 'Montpellier' },
      }),
    ).toMatchObject({
      status: 'ok',
      energy: 'gas',
      profile: { kwh: 17000, source: 'declared' },
    });
    // Seule l'adresse peut manquer
    expect(
      await service.simulate({ energy: 'gas', situation: 'movedIn', meterNumber: null }),
    ).toMatchObject({ status: 'consumption_required', missing: ['address'] });
  });

  describe('avec un n° de compteur', () => {
    it('électricité : les données du PDL priment sur la saisie', async () => {
      const { service, energycom, haugazel } = setup();
      energycom.deliveryPoint.mockResolvedValue(
        parseDeliveryPointResponse(fixture('energycom-pdl-c5-hphc.xml')),
      );
      const result = await service.simulate({
        ...declaredElectricity,
        meterNumber: '09712286431517',
        address: null,
      });

      expect(energycom.deliveryPoint).toHaveBeenCalledWith(
        'electricity',
        '09712286431517',
      );
      expect(result.status === 'ok' && result.profile).toMatchObject({
        source: 'meter',
        power: 12,
        option: 'HPHC',
        kwh: 10594,
      });
      const body = haugazel.simulate.mock.calls[0][0];
      expect(body).toContain(
        '<dpparam:gridRateCode>BTINFMUDT</dpparam:gridRateCode>',
      );
      expect(body).toContain('<dpcc:value>12</dpcc:value>');
    });

    it("électricité : pas d'appel Energycom pour un emménagement", async () => {
      const { service, energycom } = setup();
      await service.simulate({
        ...declaredElectricity,
        situation: 'movedIn',
        meterNumber: '09712286431517',
      });
      expect(energycom.deliveryPoint).not.toHaveBeenCalled();
    });

    it('électricité : un compteur C4 sort du parcours particulier', async () => {
      const { service, energycom } = setup();
      energycom.deliveryPoint.mockResolvedValue(
        parseDeliveryPointResponse(fixture('energycom-pdl-c4.xml')),
      );
      expect(
        (
          await service.simulate({
            ...declaredElectricity,
            meterNumber: '00000000000012',
          })
        ).status,
      ).toBe('not_eligible');
    });

    it('signale un compteur introuvable', async () => {
      const { service, energycom } = setup();
      energycom.deliveryPoint.mockResolvedValue({ point: null, estimates: [] });
      expect(
        (
          await service.simulate({
            ...declaredElectricity,
            meterNumber: '12345678901234',
          })
        ).status,
      ).toBe('meter_not_found');
    });

    it('gaz : consommation, option tarifaire et commune du PCE', async () => {
      const { service, energycom, haugazel } = setup();
      energycom.deliveryPoint.mockResolvedValue(
        parseDeliveryPointResponse(fixture('energycom-pce-with-estimate.xml')),
      );

      const result = await service.simulate({
        energy: 'gas',
        situation: 'change',
        meterNumber: '21128146619280',
      });

      expect(result.status === 'ok' && result.profile).toMatchObject({
        source: 'meter',
        kwh: 17000,
        postcode: '85800',
        city: 'ST GILLES CROIX DE VIE',
      });
      const body = haugazel.simulate.mock.calls[0][0];
      expect(body).toContain(
        '<ctrparam:contractCategoryCode>GN.B1</ctrparam:contractCategoryCode>',
      );
      expect(body).toContain('<dpparam:grdCode>GRDF</dpparam:grdCode>');
    });
  });
});
