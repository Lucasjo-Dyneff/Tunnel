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
  const config = {
    get: (key: string) =>
      key.endsWith('SUPPLIER_ID') ? 'SUPPLIER' : undefined,
  };

  const service = new OffersService(
    prisma as unknown as PrismaService,
    haugazel as unknown as HaugazelClient,
    energycom as unknown as EnergycomClient,
    config as unknown as ConfigService<Env, true>,
  );
  return { service, prisma, haugazel, energycom };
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
    expect(
      await service.simulate({
        energy: 'gas',
        situation: 'movedIn',
        address: { postcode: '34000', city: 'Montpellier' },
      }),
    ).toEqual({
      status: 'consumption_required',
      energy: 'gas',
      missing: ['gasUsage'],
    });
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
