import { Injectable, Logger } from '@nestjs/common';
import { XMLParser } from 'fast-xml-parser';
import { AddressService } from '../address/address.service.js';
import type { Address } from '../address/address.types.js';
import {
  type ExternalApiClient,
  InjectExternalApi,
} from '../external-api/index.js';
import type {
  Customer,
  DeliveryPoint,
  DyneffCustomer,
  DyneffSearchAnswer,
} from './customer.types.js';

export const DYNEFF = 'DYNEFF';

const SEARCH_PATH = 'customerContracts/v1/search';
const PAGE_SIZE = 1000;
// Vérification des adresses par la BAN : 20 requêtes/s au plus (elle bloque
// une IP au-delà de 50), par lots de 10 appels parallèles
const BAN_MAX_PER_SECOND = 20;
const BAN_BATCH_SIZE = 10;
const BAN_RETRY_DELAY_MS = 300;
const SEARCH_CACHE_TTL_MS = 5 * 60 * 1000;

export type CustomerByAddressResult =
  | { success: true; customer: Customer; address: string }
  | { success: false; message: string };

const NOT_FOUND = {
  success: false,
  message: 'Aucun client ne correspond à cette adresse',
} as const;

const xml = new XMLParser({
  removeNSPrefix: true,
  parseTagValue: false,
  // Toujours des tableaux, même avec un seul élément dans le XML
  isArray: (name) =>
    name === 'customerContracts' ||
    name === 'contract' ||
    name === 'deliveryPoint',
});

@Injectable()
export class CustomerService {
  private readonly logger = new Logger(CustomerService.name);
  // Adresse client brute → adresse BAN normalisée (null si introuvable).
  // Une adresse n'est jamais envoyée deux fois à la BAN.
  private readonly normalized = new Map<string, Promise<Address | null>>();
  // Texte recherché chez Dyneff (code postal, ville) → clients
  private readonly searches = new Map<
    string,
    { at: number; customers: Promise<Customer[]> }
  >();
  // Instants des derniers appels BAN, pour la limite par seconde
  private banCalls: number[] = [];

  constructor(
    @InjectExternalApi(DYNEFF) private readonly dyneff: ExternalApiClient,
    private readonly addresses: AddressService,
  ) {}

  /**
   * Client dont l'adresse correspond à `input` (ex : « 47 Rue Lecourbe 75015 Paris »).
   *
   * Les adresses Dyneff étant parfois mal saisies (numéro dans la rue…),
   * chacune est normalisée par la BAN avant comparaison. Pour rester léger :
   * 1. l'adresse cherchée est normalisée une fois (code postal, ville, id BAN)
   * 2. seuls les clients de ce code postal et de cette ville sont demandés à
   *    Dyneff (quelques dizaines, au lieu de ~50 000)
   * 3. une adresse déjà identique (casse, accents près) est retenue sans BAN
   * 4. sinon, seuls les candidats partageant un mot distinctif de la rue sont
   *    normalisés, par lots, du plus ressemblant au moins ressemblant, arrêt au
   *    premier qui correspond
   * Les réponses Dyneff sont gardées 5 min en mémoire.
   */
  /**
   * Charge en cache, sans attendre, les clients d'un code postal et d'une
   * ville. Appelé par le front dès que des suggestions d'adresse s'affichent :
   * au moment du choix, getCustomerByAddr n'attend plus Dyneff (~0,6–0,9 s).
   */
  prefetch(postcode: string, city: string): void {
    for (const query of [postcode, city]) {
      this.getCustomers(query).catch((error: unknown) =>
        this.logger.warn(`Préchargement Dyneff impossible : ${String(error)}`),
      );
    }
  }

  async getCustomerByAddr(input: string): Promise<CustomerByAddressResult> {
    // Le code postal est lu dans le texte pour lancer Dyneff (~0,8 s) en même
    // temps que la BAN, au lieu d'attendre la BAN pour le connaître
    const guessed = input.match(/\b\d{5}\b/)?.[0];
    const prefetched = guessed ? this.getCustomers(guessed) : null;
    prefetched?.catch(() => undefined);

    const target = await this.searchBan(input);
    if (!target?.housenumber) return NOT_FOUND;

    // Recherche par ville lancée dès la réponse de la BAN, en parallèle de
    // celle par code postal : si le code postal ne donne rien (cas le plus
    // courant, un prospect), elle est déjà prête
    const cityPromise = this.getCustomers(target.city);
    cityPromise.catch(() => undefined);

    const inPostcode = await (guessed === target.postcode && prefetched
      ? prefetched
      : this.getCustomers(target.postcode));
    const match = await this.findMatch(inPostcode, target);
    if (match) return { success: true, customer: match, address: target.label };

    // Dernier recours : clients de la ville dont le code postal est absent
    const inCity = await cityPromise;
    const fallback = await this.findMatch(
      inCity.filter((customer) => !customer.address?.postalCode),
      target,
    );
    return fallback
      ? { success: true, customer: fallback, address: target.label }
      : NOT_FOUND;
  }

  private async findMatch(
    customers: Customer[],
    target: Address,
  ): Promise<Customer | null> {
    const candidates = customers.filter((c) => isCandidate(c, target));

    // Sans appel réseau : adresse déjà écrite comme la BAN, à la casse près
    const exact = candidates.find((c) => sameStreet(c, target));
    if (exact) return exact;

    // Seuls les clients dont l'adresse contient un mot distinctif de la rue
    // (« papin », « paix »…) passent par la BAN : les autres ne peuvent pas
    // correspondre, et les normaliser rendait lente une adresse introuvable
    const words = distinctiveWords(target);
    const sorted = candidates
      .filter((c) => words.length === 0 || sharesWord(c, words))
      .sort((a, b) => streetScore(b, target) - streetScore(a, target));
    for (let i = 0; i < sorted.length; i += BAN_BATCH_SIZE) {
      const batch = sorted.slice(i, i + BAN_BATCH_SIZE);
      const normalized = await Promise.all(batch.map((c) => this.normalize(c)));
      const index = normalized.findIndex(
        (address) => address !== null && sameAddress(address, target),
      );
      if (index !== -1) return batch[index];
    }
    return null;
  }

  /** Clients Dyneff pour un texte recherché, gardés 5 min en mémoire */
  private getCustomers(query: string): Promise<Customer[]> {
    const cached = this.searches.get(query);
    if (cached && Date.now() - cached.at < SEARCH_CACHE_TTL_MS) {
      return cached.customers;
    }
    const customers = this.searchAllPages(query).catch((error: unknown) => {
      this.searches.delete(query);
      throw error;
    });
    this.searches.set(query, { at: Date.now(), customers });
    return customers;
  }

  private async searchAllPages(query: string): Promise<Customer[]> {
    const customers: Customer[] = [];
    for (let offset = 0; ; offset += PAGE_SIZE) {
      const page = await this.searchPage(query, offset);
      customers.push(...page);
      // pageSize compte les contrats : une page pleine contient ~950 clients,
      // une page à moins de la moitié est forcément la dernière (pas d'appel
      // supplémentaire pour constater une page vide)
      if (page.length < PAGE_SIZE / 2) return customers;
    }
  }

  private async searchPage(query: string, offset: number): Promise<Customer[]> {
    const body = await this.dyneff.get<string>(SEARCH_PATH, {
      query: { query, pageSize: PAGE_SIZE, offset },
      headers: { Accept: 'application/xml' },
    });
    const answer = xml.parse(body) as DyneffSearchAnswer;
    return (
      answer.customerContractSearchAnswer?.customerContractsResults
        ?.customerContracts ?? []
    ).map(toCustomer);
  }

  private normalize(customer: Customer): Promise<Address | null> {
    const query = addressQuery(customer);
    if (query.length < 3) return Promise.resolve(null);

    let result = this.normalized.get(query);
    if (!result) {
      result = this.searchBan(query).catch((error: unknown) => {
        // Échec malgré le nouvel essai : on oublie pour pouvoir réessayer
        this.normalized.delete(query);
        this.logger.warn(`Normalisation BAN impossible : ${String(error)}`);
        return null;
      });
      this.normalized.set(query, result);
    }
    return result;
  }

  /** Recherche BAN, avec un nouvel essai en cas d'échec ponctuel */
  private async searchBan(query: string): Promise<Address | null> {
    try {
      return await this.callBan(query);
    } catch {
      await sleep(BAN_RETRY_DELAY_MS);
      return this.callBan(query);
    }
  }

  /** Un appel BAN, en attendant si 20 ont déjà été faits dans la seconde */
  private async callBan(query: string): Promise<Address | null> {
    for (;;) {
      const now = Date.now();
      this.banCalls = this.banCalls.filter((at) => now - at < 1000);
      if (this.banCalls.length < BAN_MAX_PER_SECOND) break;
      await sleep(1000 - (now - this.banCalls[0]));
    }
    this.banCalls.push(Date.now());
    const [address] = await this.addresses.search(query, 1);
    return address ?? null;
  }
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const orNull =(value: string | undefined) => value?.trim() || null;

/** GSRN de tous les contrats ; un même point peut porter plusieurs contrats */
function toDeliveryPoints(raw: DyneffCustomer): DeliveryPoint[] {
  const gsrns = new Set<string>();
  for (const contract of raw.contracts?.contract ?? []) {
    for (const point of contract.deliveryPoints?.deliveryPoint ?? []) {
      const gsrn = orNull(point.gsrn);
      if (gsrn) gsrns.add(gsrn);
    }
  }
  return [...gsrns].map((gsrn) => ({ gsrn }));
}

export function toCustomer(raw: DyneffCustomer): Customer {
  return {
    id: raw.customerId,
    number: raw.customerNbr,
    firstName: raw.individual?.firstName ?? '',
    lastName: raw.individual?.lastName ?? '',
    email: orNull(raw.contact?.email),
    phone: orNull(raw.contact?.phone1) ?? orNull(raw.contact?.phone2),
    deliveryPoints: toDeliveryPoints(raw),
    address: raw.address
      ? {
          street: orNull(raw.address.street),
          streetNumber: orNull(raw.address.streetNumber),
          postalCode: orNull(raw.address.postalCode),
          city: orNull(raw.address.townName),
        }
      : null,
  };
}

/** Minuscules, sans accents ni ponctuation : « Saint-Étienne » → « saint etienne » */
export const simplify = (value: string) =>
  value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/** Texte envoyé à la BAN : numéro, rue, code postal, ville (champs non vides) */
export function addressQuery(customer: Customer): string {
  const a = customer.address;
  if (!a) return '';
  return [a.streetNumber, a.street, a.postalCode, a.city]
    .filter((part): part is string => Boolean(part?.trim()))
    .map((part) => part.trim())
    .join(' ');
}

/** Pré-filtre sans appel réseau : même code postal, ou même ville si absent */
export function isCandidate(customer: Customer, target: Address): boolean {
  const a = customer.address;
  if (!a) return false;
  const postalCode = a.postalCode?.replace(/\s/g, '');
  if (postalCode) return postalCode === target.postcode;
  return a.city ? simplify(a.city) === simplify(target.city) : false;
}

/** Nombre de mots de la rue cherchée présents dans l'adresse brute du client */
export function streetScore(customer: Customer, target: Address): number {
  const words = new Set(simplify(addressQuery(customer)).split(' '));
  return simplify(target.street)
    .split(' ')
    .filter((word) => words.has(word)).length;
}

const GENERIC_WORDS = new Set([
  'rue', 'avenue', 'boulevard', 'chemin', 'route', 'place', 'impasse', 'allee',
  'quai', 'cours', 'passage', 'sentier', 'square', 'lotissement', 'residence',
  'hameau', 'lieu', 'dit', 'des', 'les', 'aux', 'sur', 'sous', 'saint', 'sainte', 'grand', 'grande', 'petit', 'petite',
]);

/** Mots propres à la rue cherchée : ni numéro, ni type de voie, ni article */
export function distinctiveWords(target: Address): string[] {
  return simplify(target.street)
    .split(' ')
    .filter((w) => w.length >= 3 && !/\d/.test(w) && !GENERIC_WORDS.has(w));
}

function sharesWord(customer: Customer, words: string[]): boolean {
  const own = new Set(simplify(addressQuery(customer)).split(' '));
  return words.some((word) => own.has(word));
}

/** Numéro + rue identiques à la cible (casse, accents, ponctuation ignorés) */
export function sameStreet(customer: Customer, target: Address): boolean {
  const a = customer.address;
  if (!a?.street || !target.street) return false;
  // La BAN donne la rue avec son numéro (« 22 Rue Denis Papin »)
  const expected = simplify(target.street);
  const number = simplify(target.housenumber ?? '');
  const full = expected.startsWith(`${number} `) ? expected : `${number} ${expected}`;
  return simplify(`${a.streetNumber ?? ''} ${a.street}`) === full.trim();
}

/** Même adresse BAN : même identifiant, ou même libellé à la casse/accents près */
export function sameAddress(a: Address, b: Address): boolean {
  return a.id === b.id || simplify(a.label) === simplify(b.label);
}
