import { XMLParser } from 'fast-xml-parser';

// Balises qui peuvent se répéter : toujours lues comme des tableaux, même
// quand la réponse n'en contient qu'une.
const REPEATED = new Set([
  'lines',
  'line',
  'parameterValue',
  'parameterValueRelation',
  'message',
  'capacities',
]);

/**
 * Lecteur XML des réponses Haulogy (Haugazel, Energycom).
 * - préfixes de namespace retirés : <ns3:total> devient `total`
 * - attributs conservés avec le préfixe `@_` (type="detail-energy")
 * - valeurs laissées en texte : les codes (« 0 », n° de compteur) ne sont pas
 *   convertis en nombres
 */
export const xmlParser = new XMLParser({
  removeNSPrefix: true,
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  parseTagValue: false,
  parseAttributeValue: false,
  trimValues: true,
  isArray: (name) => REPEATED.has(name),
});

type XmlNode = Record<string, unknown>;

/** Toutes les valeurs d'une balise, à n'importe quelle profondeur */
export function findAll(node: unknown, key: string, out: unknown[] = []) {
  if (node && typeof node === 'object') {
    for (const [name, value] of Object.entries(node as XmlNode)) {
      if (name === key) out.push(...(Array.isArray(value) ? value : [value]));
      findAll(value, key, out);
    }
  }
  return out;
}

/** Première valeur d'une balise, à n'importe quelle profondeur */
export const findFirst = (node: unknown, key: string): unknown =>
  findAll(node, key)[0];

/** Texte d'une balise (gère les balises avec attributs : { '#text': … }) */
export function text(value: unknown): string | null {
  const raw =
    value !== null && typeof value === 'object'
      ? (value as XmlNode)['#text']
      : value;
  if (
    typeof raw !== 'string' &&
    typeof raw !== 'number' &&
    typeof raw !== 'boolean'
  ) {
    return null;
  }
  const result = String(raw).trim();
  return result === '' ? null : result;
}

/** Nombre d'une balise, null si absente ou non numérique */
export function num(value: unknown): number | null {
  const raw = text(value);
  if (raw === null) return null;
  const result = Number(raw);
  return Number.isFinite(result) ? result : null;
}

/** Échappe une valeur avant de l'insérer dans un document XML */
export const escapeXml = (value: string | number) =>
  String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
