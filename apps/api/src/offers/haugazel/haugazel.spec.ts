import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { electricityProfile, gasProfile } from '../particulier-profile.js';
import { xmlParser } from '../xml.js';
import {
  isNoSimulationZoneError,
  parseSimulation,
  UnreadableSimulationError,
} from './haugazel.parser.js';
import { buildSimulationRequest } from './haugazel.xml.js';

const fixture = (name: string) =>
  readFileSync(join(import.meta.dirname, '../__fixtures__', name), 'utf8');

describe('parseSimulation', () => {
  it('reprend le total et le décompose en abonnement, consommation et remise', () => {
    // Base 6 kVA, 2731 kWh, remise BIENVENUE24 (réponse réelle de recette)
    expect(
      parseSimulation(fixture('haugazel-simulation-elec-base.xml')),
    ).toEqual({
      totalTtc: 674.56,
      consumptionTtc: 683.36, // (349.57 + 136.28 + 83.62) × 1.2
      discountTtc: -150,
      subscriptionTtc: 141.2, // (102.31 + CTA 15.35) × 1.2
    });
  });

  it('refuse une réponse sans total', () => {
    expect(() =>
      parseSimulation('<error>BillingException ERROR</error>'),
    ).toThrow(UnreadableSimulationError);
  });

  it('reconnaît une commune hors zone', () => {
    expect(
      isNoSimulationZoneError('… billingMessageType=NO_GEOGRAPHICAL_ZONE …'),
    ).toBe(true);
    expect(isNoSimulationZoneError('BillingException ERROR')).toBe(false);
  });
});

describe('buildSimulationRequest', () => {
  const base = {
    productCode: 'E-STD-VAR-PART-C5-FEV26',
    supplierRef: 'SUPPLIER',
    postcode: '34000',
    city: 'Montpellier & co',
    start: new Date('2027-01-15T00:00:00Z'),
    today: new Date('2026-12-18T00:00:00Z'),
  };

  it('décrit un logement électrique particulier', () => {
    const xml = buildSimulationRequest({
      ...base,
      energy: 'electricity',
      profile: electricityProfile({ power: 6, option: 'HPHC' }),
    });
    const body = xmlParser.parse(xml).tarifSimulationParameter;

    expect(body.customer.individual).toBe('true');
    expect(body.contract).toMatchObject({
      contractCategoryCode: 'EL.HP/HC',
      productCode: 'E-STD-VAR-PART-C5-FEV26',
      effectiveStartDate: '2027-01-15',
      effectiveEndDate: '2028-01-15',
      subscriptionDate: '2026-12-18',
    });
    expect(body.deliveryPoint).toMatchObject({
      deliveryPointCity: 'Montpellier & co', // échappé puis relu
      grdCode: 'ENEDIS',
      gridRateCode: 'BTINFMUDT',
      slpCode: 'RES2',
      deliveryPointCategoryCode: 'C5',
    });
    expect(body.estimates.estimateParameter).toEqual([
      { value: '2512', timeframeCode: 'HIGH' },
      { value: '1995', timeframeCode: 'LOW' },
    ]);
  });

  it('décrit un logement gaz sans puissance ni catégorie', () => {
    const xml = buildSimulationRequest({
      ...base,
      energy: 'gas',
      profile: gasProfile(17000),
    });
    const body = xmlParser.parse(xml).tarifSimulationParameter;

    expect(body.deliveryPoint).toMatchObject({
      grdCode: 'GRDF',
      gridRateCode: 'T2',
      slpCode: 'P012',
    });
    expect(body.deliveryPoint.capacities).toBeUndefined();
    expect(body.estimates.estimateParameter).toEqual({
      value: '17000',
      timeframeCode: 'TOTAL_HOUR',
    });
  });
});
