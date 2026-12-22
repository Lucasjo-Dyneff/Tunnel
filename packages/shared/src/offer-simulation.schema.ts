// Simulation des offres (parcours particulier) : contrat entre le front Next
// et l'API Nest (POST /offers/simulate).

export type OfferEnergy = "electricity" | "gas";

/** Option tarifaire électricité : Base ou Heures pleines / Heures creuses */
export type ElectricityOption = "BASE" | "HPHC";

export interface ElectricityConsumptionInput {
  /** Puissance souscrite (kVA) */
  power: number;
  option: ElectricityOption;
  /** Consommation annuelle connue (kWh), sinon estimée depuis la puissance */
  kwh?: number;
}

export interface GasConsumptionInput {
  /** Consommation annuelle (kWh) */
  kwh: number;
}

export interface SimulateOffersRequest {
  energy: OfferEnergy;
  /** change : changement de fournisseur, movedIn : emménagement */
  situation: "change" | "movedIn";
  /** Token du partenaire (?partner= dans l'URL), sinon partenaire par défaut */
  partnerToken?: string | null;
  /** N° de PDL (électricité) ou de PCE (gaz), 14 chiffres */
  meterNumber?: string | null;
  /** Commune du logement (adresse choisie dans la BAN) */
  address?: { postcode: string; city: string } | null;
  /** Date de début souhaitée (AAAA-MM-JJ), aujourd'hui par défaut */
  startDate?: string | null;
  /** Consommation déclarée, utilisée quand le compteur ne la fournit pas */
  electricity?: ElectricityConsumptionInput | null;
  gas?: GasConsumptionInput | null;
}

export interface OfferProposalDto {
  id: string;
  name: string;
  haugazelCode: string;
  /** Texte court de l'offre (« Prix variable », « 1 an »…) */
  info: string;
  description: string | null;
  /** Durée d'engagement en mois, -1 = sans engagement */
  durationMonths: number;
  /** Total annuel estimé TTC (facture simulée par Haugazel) */
  yearlyTtc: number;
  /** Mensualité estimée TTC (11 mensualités + régularisation) */
  monthlyTtc: number;
  /** Abonnement annuel TTC */
  subscriptionYearlyTtc: number;
  /** Consommation annuelle TTC (énergie, acheminement, taxes) */
  consumptionYearlyTtc: number;
  /** Prix moyen du kWh TTC (consommation TTC / kWh) */
  kwhPriceTtc: number;
  /** Remises TTC (négatif), 0 sans remise */
  discountYearlyTtc: number;
  /** Offre qui correspond le mieux au profil du client (prix, prix fixe, engagement) */
  recommended: boolean;
}

export interface SimulationProfileDto {
  /** meter : données du compteur (Energycom), declared : saisies par le client */
  source: "meter" | "declared";
  power: number | null;
  option: ElectricityOption | null;
  kwh: number;
  postcode: string;
  city: string;
}

/**
 * Information à demander au client pour pouvoir calculer les prix :
 * - power : puissance souscrite et option tarifaire (électricité)
 * - gasUsage : consommation annuelle de gaz
 * - address : commune du logement
 */
export type MissingOfferInfo = "power" | "gasUsage" | "address";

export type SimulateOffersResponse =
  | {
      status: "ok";
      energy: OfferEnergy;
      profile: SimulationProfileDto;
      offers: OfferProposalDto[];
    }
  /** Le compteur est introuvable chez le distributeur */
  | { status: "meter_not_found"; energy: OfferEnergy }
  /** Consommation ou commune manquante : le client doit la préciser */
  | {
      status: "consumption_required";
      energy: OfferEnergy;
      /** Ce qui manque, dans l'ordre où le demander */
      missing: MissingOfferInfo[];
    }
  /** Compteur hors parcours particulier (C4 et plus) */
  | { status: "not_eligible"; energy: OfferEnergy }
  /** Commune non desservie */
  | { status: "no_simulation_zone"; energy: OfferEnergy };
