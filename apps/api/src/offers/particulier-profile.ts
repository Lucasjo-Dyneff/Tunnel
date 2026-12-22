import type { ElectricityOption } from '@tunnel/shared';

/**
 * Règles du parcours particulier, reprises du tunnel Symfony
 * (Demand/Electricity|Gas/TechnicalDataResolver, ElectricityConsumption,
 * ElectricityGridRateRuntime). Elles décrivent le point de livraison à
 * Haugazel : catégorie de contrat, option tarifaire réseau, profil de
 * consommation (slp) et estimations.
 */

/** Catégories de compteur électrique hors parcours particulier (≥ 36 kVA) */
export const NON_RESIDENTIAL_CATEGORIES = new Set(['C2', 'C3', 'C4']);

export type Timeframe = 'TOTAL_HOUR' | 'HIGH' | 'LOW';

export interface TechnicalProfile {
  contractCategory: string;
  gridRate: string;
  slp: string;
  /** Électricité uniquement */
  deliveryPointCategory: string | null;
  power: number | null;
  /** Puissances par plage horaire fournies par le compteur (électricité) */
  extraCapacities: number[];
  estimates: { value: number; timeframe: Timeframe }[];
  totalKwh: number;
}

/** Paliers de puissance (kVA) */
export const POWER_STEPS = [3, 6, 9, 12, 15, 18, 24, 30, 36] as const;

// Consommations annuelles type d'un particulier (kWh) par puissance
const BASE_KWH: Record<number, number> = {
  3: 1365,
  6: 2731,
  9: 4700,
  12: 6267,
  15: 7834,
  18: 9400,
  24: 12534,
  30: 15667,
  36: 18801,
};
const HPHC_KWH: Record<number, { hp: number; hc: number }> = {
  6: { hp: 2512, hc: 1995 },
  9: { hp: 5009, hc: 2937 },
  12: { hp: 6678, hc: 3916 },
  15: { hp: 8348, hc: 4895 },
  18: { hp: 10017, hc: 5874 },
  24: { hp: 13356, hc: 7832 },
  30: { hp: 16695, hc: 9790 },
  36: { hp: 20035, hc: 11749 },
};

/** Palier inférieur ou égal à la puissance (3 kVA au minimum) */
export const powerStep = (power: number): number =>
  POWER_STEPS.filter((step) => step <= power).at(-1) ?? 3;

/**
 * Option tarifaire déduite de l'option réseau Enedis du compteur
 * (Pdl::setProviderTypeFromGridRate), null si elle ne permet pas de conclure.
 */
export function optionFromGridRate(
  gridRate: string | null,
): ElectricityOption | null {
  switch (gridRate) {
    case 'BTINFCUST':
    case 'BTINFLU':
    case 'BTINFCU4':
      return 'BASE';
    case 'BTINFMUDT':
    case 'BTINFMU4':
    case 'BTSUPLU4':
    case 'BTSUPCU4':
      return 'HPHC';
    default:
      return null;
  }
}

const round = (value: number) => Math.round(value);

export function electricityProfile(input: {
  power: number;
  option: ElectricityOption;
  /** Consommation connue, sinon estimée depuis la puissance */
  kwh?: number | null;
  /** Données du compteur (Energycom), si disponibles */
  meterGridRate?: string | null;
  meterCategory?: string | null;
  meterCapacities?: number[];
}): TechnicalProfile {
  const { power, option } = input;
  const base = option === 'BASE';

  // ElectricityGridRateRuntime::resolveSimulationGridRate
  const gridRate =
    input.meterGridRate === 'BTINFLU'
      ? 'BTINFLU'
      : base
        ? 'BTINFCUST'
        : 'BTINFMUDT';

  // TechnicalDataResolver::initSlp (particulier)
  const slp = base ? (power > 6 ? 'RES11' : 'RES1') : 'RES2';

  let estimates: TechnicalProfile['estimates'];
  if (base) {
    const kwh = round(input.kwh ?? BASE_KWH[powerStep(power)]);
    estimates = [{ value: kwh, timeframe: 'TOTAL_HOUR' }];
  } else {
    // Table HP/HC à partir de 6 kVA ; une conso connue garde la même répartition
    const ref = HPHC_KWH[Math.max(powerStep(power), 6)];
    const ratio = input.kwh ? input.kwh / (ref.hp + ref.hc) : 1;
    estimates = [
      { value: round(ref.hp * ratio), timeframe: 'HIGH' },
      { value: round(ref.hc * ratio), timeframe: 'LOW' },
    ];
  }

  return {
    contractCategory: base ? 'EL.BASE' : 'EL.HP/HC',
    gridRate,
    slp,
    deliveryPointCategory: input.meterCategory ?? 'C5',
    power,
    extraCapacities: input.meterCapacities ?? [],
    estimates,
    totalKwh: estimates.reduce((sum, e) => sum + e.value, 0),
  };
}

/**
 * Gaz : catégorie de contrat, option tarifaire et slp selon la consommation
 * annuelle (Gas/TechnicalDataResolver). L'option tarifaire du compteur, si
 * connue, reste prioritaire (comme Pce::initGridRate).
 */
export function gasProfile(
  kwh: number,
  meterGridRate?: string | null,
): TechnicalProfile {
  const value = round(kwh);

  const contractCategory =
    value <= 1000
      ? 'GN.BASE'
      : value <= 4000
        ? 'GN.B0'
        : value <= 150000
          ? 'GN.B1'
          : 'GN.B2I';
  const [gridRate, slp] =
    value <= 4000
      ? ['T1', 'P011']
      : value <= 150000
        ? ['T2', 'P012']
        : ['T3', 'P019'];

  return {
    contractCategory,
    gridRate: meterGridRate ?? gridRate,
    slp,
    deliveryPointCategory: null,
    power: null,
    extraCapacities: [],
    estimates: [{ value, timeframe: 'TOTAL_HOUR' }],
    totalKwh: value,
  };
}
