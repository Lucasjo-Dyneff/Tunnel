import type {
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
 * Adresse du logement d'un compteur, au format de l'API adresse (celui de
 * AddressSelect). Le distributeur ne renvoie que rue / code postal / ville :
 * on la retrouve dans la Base Adresse Nationale. null si introuvable.
 */
export async function findMeterAddress(
  meterAddress: MeterAddressDto,
): Promise<Address | null> {
  const { street, postcode, city } = meterAddress;
  if (!street) return null;
  const q = [street, postcode, city].filter(Boolean).join(" ");
  const results = await request<Address[]>(
    `/api/addresses?${new URLSearchParams({ q })}`,
  );
  if (!results?.length) return null;
  // La BAN classe par pertinence : on garde la première du bon code postal
  return (
    results.find((address) => !postcode || address.postcode === postcode) ??
    null
  );
}

/** Résultat d'une simulation, ou null si elle n'a pas pu être faite */
export type SimulateOffersResult = SimulateOffersResponse | null;

/** Offres proposées et leur prix pour une énergie */
export const simulateOffers = (input: SimulateOffersRequest) =>
  request<SimulateOffersResponse>("/api/offers/simulate", input);
