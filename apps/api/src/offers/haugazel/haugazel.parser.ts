import { findAll, findFirst, num, text, xmlParser } from '../xml.js';

export interface SimulationResult {
  /** Total annuel TTC de la facture simulée */
  totalTtc: number;
  /** Énergie + acheminement + taxes au kWh, TTC */
  consumptionTtc: number;
  /** Remises, TTC (négatif) */
  discountTtc: number;
  /** Abonnement et taxes associées (CTA…), TTC : le reste du total */
  subscriptionTtc: number;
}

interface InvoiceLine {
  amount: number;
  unit: string | null;
  vatRate: number;
}

const ttc = (line: InvoiceLine) => line.amount * (1 + line.vatRate / 100);
const sum = (values: number[]) =>
  values.reduce((total, value) => total + value, 0);
const round2 = (value: number) => Math.round(value * 100) / 100;

/** Réponse de simulation illisible : l'offre n'est pas chiffrable */
export class UnreadableSimulationError extends Error {
  constructor() {
    super('Réponse de simulation sans total');
    this.name = 'UnreadableSimulationError';
  }
}

/**
 * Réponse de POST tarif-simulation/v1 : facture simulée sur un an.
 * Réponse sans total → UnreadableSimulationError.
 */
export function parseSimulation(xml: string): SimulationResult {
  let doc: unknown;
  try {
    doc = xmlParser.parse(xml);
  } catch {
    throw new UnreadableSimulationError();
  }
  const totalTtc = num((findFirst(doc, 'invoiceSummary') as any)?.total);
  if (totalTtc === null) throw new UnreadableSimulationError();

  const lines = (type: string): InvoiceLine[] =>
    (findAll(doc, 'lines') as any[])
      .filter((group) => group?.['@_type'] === type)
      .flatMap((group) => (group.line ?? []) as any[])
      .map((line) => ({
        amount: num(line?.amount) ?? 0,
        unit: text(line?.unit),
        vatRate: num(line?.vatRate) ?? 0,
      }));

  // Taxes au kWh (CSPE, accise…) : rattachées à la consommation ;
  // les taxes sur l'abonnement (CTA, en pourcentage) restent dans l'abonnement.
  const consumptionTtc = sum([
    ...lines('detail-energy').map(ttc),
    ...lines('detail-taxes')
      .filter((line) => line.unit === 'kWh')
      .map(ttc),
  ]);
  const discountTtc = sum(lines('detail-discount').map(ttc));

  return {
    totalTtc: round2(totalTtc),
    consumptionTtc: round2(consumptionTtc),
    discountTtc: round2(discountTtc),
    subscriptionTtc: round2(totalTtc - consumptionTtc - discountTtc),
  };
}

/** Erreur Haugazel « commune hors zone » (HaugazelErrorException.php) */
export const isNoSimulationZoneError = (body: string) =>
  body.includes('NO_GEOGRAPHICAL_ZONE');
