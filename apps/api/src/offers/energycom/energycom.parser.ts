import { num, text, xmlParser } from '../xml.js';

/** Données d'un point de livraison (message GeneralMasterData) */
export interface DeliveryPoint {
  meterNumber: string | null;
  /** IN_USE, CUT, NOT_IN_USE, UNDER_CONSTRUCTION… */
  state: string | null;
  /** ACTIVE, INACTIVE… */
  deliveryStatus: string | null;
  /** Numéro et rue du logement */
  street: string | null;
  postcode: string | null;
  city: string | null;
  /** Option tarifaire réseau (BTINFCUST, BTINFMUDT, T1, T2…) */
  gridRate: string | null;
  /** Catégorie électricité (C5, C4…) */
  category: string | null;
  /** Puissance souscrite (kVA), électricité */
  contractedCapacity: number | null;
  /** Puissances par plage horaire, quand le compteur en a plusieurs */
  timeframeCapacities: number[];
}

/** Consommation annuelle estimée par le distributeur (message Estimate, gaz) */
export interface ConsumptionEstimate {
  kwh: number;
  fromDate: string | null;
  toDate: string | null;
}

export interface DeliveryPointInformation {
  /** null : compteur inconnu du distributeur */
  point: DeliveryPoint | null;
  estimates: ConsumptionEstimate[];
  /**
   * Type de compteur (message DeliveryPointConfiguration) : SMART_METER
   * (Linky, Gazpar), MECHANICAL_METER… null si absent
   */
  meterType?: string | null;
  /**
   * Demande refusée pour une raison technique (message Request / Invalid
   * sans refus du distributeur : configuration, règle Energycom…). Ce n'est
   * pas un compteur inconnu.
   */
  rejected?: boolean;
}

const READ_TYPES = new Set([
  'GeneralMasterData',
  'Estimate',
  'DeliveryPointConfiguration',
]);

/** Première valeur texte d'une clé, cherchée en profondeur */
function findText(node: unknown, key: string): string | null {
  if (!node || typeof node !== 'object') return null;
  if (Array.isArray(node)) {
    for (const item of node) {
      const found = findText(item, key);
      if (found !== null) return found;
    }
    return null;
  }
  const record = node as Record<string, unknown>;
  if (key in record) {
    const value = text(record[key]);
    if (value !== null) return value;
  }
  for (const child of Object.values(record)) {
    const found = findText(child, key);
    if (found !== null) return found;
  }
  return null;
}

/**
 * Réponse de deliveryPointsInformationRequest/run (EnergycomResponseParser.php) :
 * liste de messages ; seuls les messages envoyés au back-office
 * (counterpart BackOffice, msgdir OUT) contiennent les données, sous forme
 * d'un document XML encodé dans <content>.
 */
export function parseDeliveryPointResponse(
  xml: string,
): DeliveryPointInformation {
  const doc = xmlParser.parse(xml) as Record<string, any>;
  const messages: any[] = doc.ResponseMessageList?.resultset?.message ?? [];

  const result: DeliveryPointInformation = { point: null, estimates: [] };

  for (const message of messages) {
    const type = text(message?.msgtype);
    if (type === 'Request' && text(message?.msgcontext) === 'Invalid') {
      // Refus du distributeur (MARKET_REJECTION, ex. « Numéro de PCE
      // incorrect ou inconnu ») : compteur inconnu, point reste null.
      // Tout autre refus est technique (ex. « Unknown grid operator »).
      const content = text(message.content);
      const reason = content
        ? findText(xmlParser.parse(content), 'reason')
        : null;
      if (reason !== 'MARKET_REJECTION') result.rejected = true;
      continue;
    }
    if (
      !type ||
      !READ_TYPES.has(type) ||
      text(message.counterpart) !== 'BackOffice' ||
      text(message.msgdir) !== 'OUT'
    ) {
      continue;
    }
    const content = text(message.content);
    if (!content) continue;

    const body = (xmlParser.parse(content) as Record<string, any>)[type];
    if (!body) continue;

    if (type === 'GeneralMasterData') result.point = readPoint(body);
    else if (type === 'DeliveryPointConfiguration') {
      result.meterType ??= findText(body.physicalconfig, 'metertype');
    } else {
      const kwh = num(body.values?.value);
      if (kwh !== null) {
        result.estimates.push({
          kwh,
          fromDate: text(body.fromdate),
          toDate: text(body.todate),
        });
      }
    }
  }

  return result;
}

function readPoint(body: Record<string, any>): DeliveryPoint {
  const capacities: any[] = body.capacitieslist?.capacities ?? [];
  return {
    meterNumber: text(body.gsrn),
    state: text(body.state),
    deliveryStatus: text(body.deliverystatus),
    street:
      [text(body.address?.number), text(body.address?.street)]
        .filter(Boolean)
        .join(' ') || null,
    postcode: text(body.address?.postalcode),
    city: text(body.address?.town),
    gridRate: text(body.gridrate),
    category: text(body.deliverypointcategory),
    // Première puissance de la liste (GeneralMasterDataParser.php)
    contractedCapacity: num(capacities[0]?.contractedcapacity),
    timeframeCapacities:
      capacities.length > 1
        ? capacities
            .filter((capacity) => text(capacity?.timeframe) !== null)
            .map((capacity) => num(capacity.contractedcapacity))
            .filter((value): value is number => value !== null)
        : [],
  };
}

/** Estimation la plus récente (date de fin, sinon de début, la plus tardive) */
export function latestEstimate(
  estimates: ConsumptionEstimate[],
): ConsumptionEstimate | null {
  const date = (estimate: ConsumptionEstimate) =>
    estimate.toDate ?? estimate.fromDate ?? '';
  return estimates.reduce<ConsumptionEstimate | null>(
    (latest, estimate) =>
      !latest || date(estimate) > date(latest) ? estimate : latest,
    null,
  );
}

/** Compteur dont l'estimation ne reflète pas un usage en cours (Symfony : estimation ignorée) */
export const isPointInactive = (point: DeliveryPoint) =>
  point.state === 'UNDER_CONSTRUCTION' || point.deliveryStatus === 'INACTIVE';
