export type Heating = "gas" | "electric" | "collective" | "other";
export type WaterHeating = "gas" | "electric" | "other";
export type Occupants = "1-2" | "3-4" | "5-6" | "7+";
export type Residence = "main" | "secondary";
export type Extra =
  "induction" | "dryer" | "air-conditioning" | "pool" | "heat-pump";

export interface PowerAnswers {
  heating: Heating;
  waterHeating: WaterHeating;
  surface: number;
  occupants: Occupants;
  residence: Residence;
  electricVehicle: boolean;
  extras: Extra[];
}

export const POWER_STEPS = [3, 6, 9, 12, 15, 18, 24, 30, 36] as const;

export const SURFACE_MIN = 9;
export const SURFACE_MAX = 1000;

const BASE = 3;

/** Usages qui augmentent avec le nombre d'occupants (cuisson, lavage…) */
const OCCUPANTS: Record<Occupants, number> = {
  "1-2": 0,
  "3-4": 1,
  "5-6": 2,
  "7+": 3,
};

/**
 * Chauffage électrique individuel : ~100 W/m² installés, dont ~60 % appelés
 * en même temps par grand froid → 0,06 kVA par m².
 */
const ELECTRIC_HEATING_PER_M2 = 0.06;

/** Ballon d'eau chaude électrique (résistance 2 à 3 kW) */
const ELECTRIC_WATER_HEATER = 2;

/** Recharge d'un véhicule électrique sur prise renforcée (~3,7 kW) */
const ELECTRIC_VEHICLE = 3;

const EXTRAS: Record<Extra, number> = {
  induction: 1, // plaques à induction (au-delà de la cuisson du socle)
  dryer: 1, // sèche-linge
  "air-conditioning": 2, // climatisation
  pool: 2, // piscine / spa (pompe, chauffage)
  "heat-pump": 3, // pompe à chaleur (si le chauffage « autre » en est une)
};

export interface PowerEstimate {
  power: (typeof POWER_STEPS)[number];
  tariffOption: "base" | "hphc";
  estimated: number;
  exceedsMax: boolean;
}

export function estimatePower(answers: PowerAnswers): PowerEstimate {
  let kva = BASE + OCCUPANTS[answers.occupants];

  if (answers.heating === "electric") {
    kva += answers.surface * ELECTRIC_HEATING_PER_M2;
  }
  if (answers.waterHeating === "electric") kva += ELECTRIC_WATER_HEATER;
  if (answers.electricVehicle) kva += ELECTRIC_VEHICLE;
  for (const extra of answers.extras) kva += EXTRAS[extra];

  // Le type de résidence ne change pas la puissance : en résidence secondaire
  // aussi, tous les équipements peuvent fonctionner en même temps. Il joue
  // sur la consommation annuelle (et donc le prix), pas sur le plafond.

  const estimated = Math.round(kva * 10) / 10;
  const power =
    POWER_STEPS.find((step) => step >= estimated) ?? POWER_STEPS.at(-1)!;

  // Heures creuses rentables quand une grosse part de la consommation peut
  // être décalée la nuit : chauffage, eau chaude ou voiture électriques
  const tariffOption =
    answers.heating === "electric" ||
    answers.waterHeating === "electric" ||
    answers.electricVehicle
      ? "hphc"
      : "base";

  return {
    power,
    tariffOption,
    estimated,
    exceedsMax: estimated > POWER_STEPS.at(-1)!,
  };
}
