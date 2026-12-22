import { describe, expect, it } from 'vitest';
import { isFixedPrice, pickRecommended } from './recommendation.js';

const offer = (
  haugazelCode: string,
  yearlyTtc: number,
  durationMonths = -1,
) => ({
  haugazelCode,
  yearlyTtc,
  durationMonths,
});

describe('pickRecommended', () => {
  it("n'est pas forcément la moins chère : un prix fixe compte pour un gros consommateur", () => {
    const offers = [
      offer('G-STD-VAR-MALIN-PART', 1500, 12), // la moins chère, prix variable
      offer('G-STD-FIX-SEREIN-PART', 1560, 12), // +4 %, prix bloqué
    ];
    // Chauffage au gaz : 15 000 kWh/an, la stabilité du prix l'emporte
    expect(pickRecommended(offers, 'gas', 15_000)).toBe(1);
    // Petite consommation (cuisson) : le prix l'emporte
    expect(pickRecommended(offers, 'gas', 3_000)).toBe(0);
  });

  it('le prix reste le critère principal', () => {
    const offers = [
      offer('G-STD-VAR-PART', 1000, 12),
      offer('G-STD-FIX-PART', 1400, 12), // +40 % : le prix fixe ne suffit pas
    ];
    expect(pickRecommended(offers, 'gas', 15_000)).toBe(0);
  });

  it("préfère l'absence d'engagement à prix proche", () => {
    const offers = [
      offer('E-STD-VAR-PART-A', 800, 24),
      offer('E-STD-VAR-PART-B', 810, -1),
    ];
    expect(pickRecommended(offers, 'electricity', 3_000)).toBe(1);
  });

  it("à égalité, garde l'ordre du back-office", () => {
    const offers = [offer('E-A', 900), offer('E-B', 900)];
    expect(pickRecommended(offers, 'electricity', 3_000)).toBe(0);
  });

  it('aucune offre : -1', () => {
    expect(pickRecommended([], 'gas', 10_000)).toBe(-1);
  });
});

describe('isFixedPrice', () => {
  it('lit « -FIX- » dans le code Haugazel', () => {
    expect(isFixedPrice({ haugazelCode: 'G-STD-FIX-SEREIN-PART' })).toBe(true);
    expect(isFixedPrice({ haugazelCode: 'E-STD-VAR-PART-C5-FEV25' })).toBe(
      false,
    );
  });
});
