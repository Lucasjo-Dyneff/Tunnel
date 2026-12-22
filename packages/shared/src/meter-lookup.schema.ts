import type { ElectricityOption, OfferEnergy } from "./offer-simulation.schema.js";

/**
 * POST /meters/lookup : vérifie un n° de PDL (électricité) ou de PCE (gaz)
 * auprès du distributeur (Energycom). Réservé au changement de fournisseur :
 * pour un emménagement, aucune demande n'est faite.
 */
export interface MeterLookupRequest {
  energy: OfferEnergy;
  /** Seul "change" est accepté par l'API */
  situation: "change" | "movedIn";
  /** 14 chiffres */
  meterNumber: string;
}

/** Adresse du logement telle que connue du distributeur */
export interface MeterAddressDto {
  /** Numéro et rue, ex. « 12 RUE DES OLIVIERS » */
  street: string | null;
  postcode: string | null;
  city: string | null;
}

export type MeterType = "smart" | "electronic" | "mechanical";

/**
 * État du point de livraison chez le distributeur : en service, actif
 * (alimenté, état non précisé), inactif, coupé, jamais activé, hors service,
 * en construction
 */
export type MeterState =
  | "in_service"
  | "active"
  | "inactive"
  | "cut"
  | "never_activated"
  | "out_of_service"
  | "under_construction";

/** Données du compteur retrouvées chez le distributeur */
export interface MeterDetailsDto {
  energy: OfferEnergy;
  meterNumber: string;
  /**
   * Type de compteur : "smart" (communicant : Linky en électricité, Gazpar
   * en gaz), "electronic", "mechanical" ; null si le distributeur ne le
   * précise pas
   */
  meterType: MeterType | null;
  /** État du point ; null si le distributeur ne le précise pas */
  state: MeterState | null;
  /** Puissance souscrite (kVA), électricité */
  power: number | null;
  /** Option tarifaire déduite du compteur, électricité */
  option: ElectricityOption | null;
  address: MeterAddressDto;
}

/**
 * Données affichées pendant la saisie (sans l'adresse du logement, qui
 * n'est transmise qu'à la validation de la page)
 */
export type MeterSummaryDto = Omit<MeterDetailsDto, "address">;

export type MeterLookupResponse =
  | { status: "found"; meter: MeterDetailsDto }
  /** Compteur inconnu du distributeur */
  | { status: "not_found" }
  /** Compteur électrique hors parcours particulier (C2, C3, C4) */
  | { status: "not_eligible" };
