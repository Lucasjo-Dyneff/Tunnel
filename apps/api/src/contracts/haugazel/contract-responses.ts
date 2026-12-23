import { findAll, findFirst, num, text, xmlParser } from '../../offers/xml.js';
import type { SalePricing } from './contract-requests.js';

/** Réponse de Haugazel illisible ou sans l'information attendue */
export class UnreadableHaugazelResponseError extends Error {
  constructor(what: string) {
    super(`Réponse Haugazel illisible : ${what}`);
    this.name = 'UnreadableHaugazelResponseError';
  }
}

function parse(xml: string, what: string): unknown {
  try {
    return xmlParser.parse(xml);
  } catch {
    throw new UnreadableHaugazelResponseError(what);
  }
}

/** Réponse de customers/v1/createCustomer : n° du client */
export function parseCreatedCustomer(xml: string): { customerNumber: string } {
  const customerNumber = text(findFirst(parse(xml, 'client'), 'customerNbr'));
  if (!customerNumber) throw new UnreadableHaugazelResponseError('client');
  return { customerNumber };
}

/** Réponse de contracts/v1/createContracts (ContractParser) */
export function parseCreatedContract(xml: string): {
  contractId: string;
  contractNumber: string;
} {
  const doc = parse(xml, 'contrat');
  const contractId = text(findFirst(doc, 'contractId'));
  const contractNumber = text(findFirst(doc, 'contractNbr'));
  if (!contractId || !contractNumber) {
    throw new UnreadableHaugazelResponseError('contrat');
  }
  return { contractId, contractNumber };
}

interface Line {
  amount: number;
  unitPrice: number;
  vatRate: number;
  unit: string | null;
  label: string;
}

/**
 * Données de vente de la simulation (Simulation.php) : référence de la
 * facture simulée, abonnement et prix du kWh de fourniture (hors
 * acheminement), repris dans le contrat.
 */
export function parsePricing(xml: string): SalePricing {
  const doc = parse(xml, 'simulation');
  const invoiceReference = text(findFirst(doc, 'invoiceReference'));
  if (!invoiceReference) throw new UnreadableHaugazelResponseError('simulation');

  const lines = (type: string): Line[] =>
    (findAll(doc, 'lines') as any[])
      .filter((group) => group?.['@_type'] === type)
      .flatMap((group) => (group.line ?? []) as any[])
      .map((line) => ({
        amount: num(line?.amount) ?? 0,
        unitPrice: num(line?.unitPrice) ?? 0,
        vatRate: num(line?.vatRate) ?? 0,
        unit: text(line?.unit),
        label: text(line?.text) ?? '',
      }));
  const withVat = (value: number, vatRate: number) =>
    value * (1 + vatRate / 100);

  const subscription = lines('detail-subscription').reduce(
    (total, line) => ({
      amount: total.amount + line.unitPrice,
      ttc: total.ttc + withVat(line.unitPrice, line.vatRate),
    }),
    { amount: 0, ttc: 0 },
  );
  // Fourniture seule : l'acheminement a ses propres lignes « detail-energy »
  const energyUnitPrice = lines('detail-energy')
    .filter(
      (line) =>
        line.unit === 'kWh' && !/^acheminement/i.test(line.label.trim()),
    )
    .reduce(
      (total, line) => ({
        amount: total.amount + line.unitPrice,
        ttc: total.ttc + withVat(line.unitPrice, line.vatRate),
      }),
      { amount: 0, ttc: 0 },
    );

  const totalTtc = num((findFirst(doc, 'invoiceSummary') as any)?.total) ?? 0;
  return {
    invoiceReference,
    subscription,
    energyUnitPrice,
    monthlyTtc: Math.round((totalTtc / 11) * 100) / 100,
  };
}
