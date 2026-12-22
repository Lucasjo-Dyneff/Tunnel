import { describe, expect, it } from 'vitest';
import {
  electricityProfile,
  gasProfile,
  optionFromGridRate,
  powerStep,
} from './particulier-profile.js';

describe('electricityProfile', () => {
  it('estime une option Base depuis la puissance (table particulier)', () => {
    expect(electricityProfile({ power: 6, option: 'BASE' })).toEqual({
      contractCategory: 'EL.BASE',
      gridRate: 'BTINFCUST',
      slp: 'RES1',
      deliveryPointCategory: 'C5',
      power: 6,
      extraCapacities: [],
      estimates: [{ value: 2731, timeframe: 'TOTAL_HOUR' }],
      totalKwh: 2731,
    });
  });

  it('passe en RES11 au-delà de 6 kVA en Base', () => {
    expect(electricityProfile({ power: 9, option: 'BASE' }).slp).toBe('RES11');
  });

  it('répartit une option HP/HC en heures pleines et creuses', () => {
    const profile = electricityProfile({ power: 9, option: 'HPHC' });
    expect(profile).toMatchObject({
      contractCategory: 'EL.HP/HC',
      gridRate: 'BTINFMUDT',
      slp: 'RES2',
      estimates: [
        { value: 5009, timeframe: 'HIGH' },
        { value: 2937, timeframe: 'LOW' },
      ],
      totalKwh: 7946,
    });
  });

  it('garde la répartition HP/HC pour une consommation connue', () => {
    const profile = electricityProfile({ power: 6, option: 'HPHC', kwh: 9014 });
    expect(profile.totalKwh).toBe(9014);
    expect(profile.estimates[0].value).toBe(5024);
  });

  it("garde l'option réseau BTINFLU du compteur", () => {
    expect(
      electricityProfile({
        power: 12,
        option: 'BASE',
        meterGridRate: 'BTINFLU',
      }).gridRate,
    ).toBe('BTINFLU');
  });
});

describe('gasProfile', () => {
  it.each([
    [660, 'GN.BASE', 'T1', 'P011'],
    [3100, 'GN.B0', 'T1', 'P011'],
    [17000, 'GN.B1', 'T2', 'P012'],
    [200000, 'GN.B2I', 'T3', 'P019'],
  ])('%i kWh → %s, %s, %s', (kwh, category, gridRate, slp) => {
    expect(gasProfile(kwh)).toMatchObject({
      contractCategory: category,
      gridRate,
      slp,
      totalKwh: kwh,
    });
  });

  it("garde l'option tarifaire du compteur", () => {
    expect(gasProfile(3100, 'T2').gridRate).toBe('T2');
  });
});

describe('optionFromGridRate / powerStep', () => {
  it("déduit l'option de l'option réseau Enedis", () => {
    expect(optionFromGridRate('BTINFCUST')).toBe('BASE');
    expect(optionFromGridRate('BTINFMUDT')).toBe('HPHC');
    expect(optionFromGridRate(null)).toBeNull();
  });

  it('ramène une puissance au palier inférieur', () => {
    expect(powerStep(7)).toBe(6);
    expect(powerStep(36)).toBe(36);
    expect(powerStep(1)).toBe(3);
  });
});
