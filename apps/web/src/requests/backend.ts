import type {
  CompleteSignatureRequest,
  CreateSignatureSessionRequest,
  CreateSignatureSessionResponse,
  ContentBlockDto,
  MeterAddressDto,
  MeterDetailsDto,
  MeterLookupResponse,
  MeterSummaryDto,
  OfferEnergy,
  SimulateOffersRequest,
  SimulateOffersResponse,
} from "@tunnel/shared";
import type { Address } from "@/component/addressSelect/address.types";

/*
 * Lectures du back depuis les composants client, via les Route Handlers de
 * src/app/api (le navigateur ne voit jamais l'API Nest). Pas de Server
 * Actions ici : Next les exécute une par une, un appel lent (compteur chez
 * Energycom, calcul des prix) bloquait tous les autres (textes non affichés…).
 * Chaque fonction renvoie null si la demande n'a pas pu aboutir.
 */

async function request<T>(url: string, body?: unknown): Promise<T | null> {
  try {
    const response = await fetch(
      url,
      body === undefined
        ? undefined
        : {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          },
    );
    return response.ok ? ((await response.json()) as T) : null;
  } catch {
    return null;
  }
}

/** Bloc de contenu (HTML déjà nettoyé) par sa référence */
export const getContentBlock = (reference: string) =>
  request<ContentBlockDto>(
    `/api/content-blocks/${encodeURIComponent(reference)}`,
  );

/** Résultat d'une vérification de compteur : null si elle n'a pas pu être faite */
export type MeterCheck =
  | { status: "found"; meter: MeterSummaryDto }
  | { status: "not_found" }
  | { status: "not_eligible" }
  | null;

/**
 * Le PDL / PCE existe-t-il chez le distributeur ? Résumé sans l'adresse,
 * affiché pendant la saisie (changement de fournisseur uniquement).
 */
export const checkMeter = (energy: OfferEnergy, meterNumber: string) =>
  request<NonNullable<MeterCheck>>("/api/meters/lookup", {
    energy,
    meterNumber,
  });

/**
 * Données du compteur avec l'adresse, lues à la validation de la page pour
 * être enregistrées. null si introuvable ou indisponible.
 */
export async function getMeterDetails(
  energy: OfferEnergy,
  meterNumber: string,
): Promise<MeterDetailsDto | null> {
  const result = await request<MeterLookupResponse>("/api/meters/lookup", {
    energy,
    meterNumber,
    details: true,
  });
  return result?.status === "found" ? result.meter : null;
}

/**
 * Adresse du logement d'un compteur trouvé, au format de l'API adresse :
 * lue chez le distributeur puis retrouvée dans la Base Adresse Nationale.
 * null si le compteur ou l'adresse sont introuvables.
 */
export async function getMeterHousing(
  energy: OfferEnergy,
  meterNumber: string,
): Promise<Address | null> {
  const meter = await getMeterDetails(energy, meterNumber);
  return meter ? findMeterAddress(meter.address) : null;
}

/**
 * Adresse du logement d'un compteur, au format de l'API adresse (celui de
 * AddressSelect). Le distributeur ne renvoie que rue / code postal / ville :
 * on la retrouve dans la Base Adresse Nationale. null si introuvable.
 */
export async function findMeterAddress(
  meterAddress: MeterAddressDto,
): Promise<Address | null> {
  const { street, postcode, city } = meterAddress;
  if (!street) {
    console.warn("[meter address] le distributeur n'a pas renvoyé de rue");
    return null;
  }
  const q = [street, postcode, city].filter(Boolean).join(" ");
  const results = await request<Address[]>(
    `/api/addresses?${new URLSearchParams({ q })}`,
  );
  if (!results?.length) {
    console.warn("[meter address] aucun résultat de l'API adresse pour", q);
    return null;
  }
  // La BAN classe par pertinence : on garde celles du bon code postal
  // (à défaut, toutes : le code postal du distributeur peut différer)
  const samePostcode = results.filter(
    (address) => !postcode || address.postcode === postcode,
  );
  const candidates = samePostcode.length > 0 ? samePostcode : results;

  // Idéal : une adresse avec numéro (la page Informations l'exige)
  const withNumber = candidates.find((address) => address.housenumber);
  if (withNumber) return withNumber;

  // Sinon la BAN ne connaît que la rue : on y remet le numéro du distributeur
  // (« 12 », « 12 B », « 12 bis » en tête de la rue)
  const number = street.match(/^(\d+\s?(?:bis|ter|quater|[a-z])?)\s+\S/i)?.[1];
  const best = candidates[0];
  if (!number || !best) {
    console.warn("[meter address] aucune adresse avec numéro pour", q);
    return null;
  }
  const housenumber = number.replace(/\s+/g, " ").trim();
  return {
    ...best,
    housenumber,
    label: `${housenumber} ${best.street}, ${best.postcode} ${best.city}`,
  };
}

/** Résultat d'une simulation, ou null si elle n'a pas pu être faite */
export type SimulateOffersResult = SimulateOffersResponse | null;

/** Offres proposées et leur prix pour une énergie */
export const simulateOffers = (input: SimulateOffersRequest) =>
  request<SimulateOffersResponse>("/api/offers/simulate", input);

/** Crée le contrat et la signature ; null si la création a échoué */
export const createSignatureSession = (input: CreateSignatureSessionRequest) =>
  request<CreateSignatureSessionResponse>(
    "/api/contracts/signature-session",
    input,
  );

/** Enregistre le résultat de la signature ; false si l'envoi a échoué */
export async function completeSignature(
  input: CompleteSignatureRequest,
): Promise<boolean> {
  const result = await request<{ ok: true }>(
    "/api/contracts/signature-result",
    input,
  );
  return result !== null;
}
