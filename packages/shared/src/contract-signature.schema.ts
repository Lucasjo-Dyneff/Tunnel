import type { ElectricityConsumptionInput, GasConsumptionInput, OfferEnergy } from "./offer-simulation.schema.js";
import type { MeterState } from "./meter-lookup.schema.js";

// Signature du contrat (Calinda / Sell&Sign) : contrat entre le front Next et
// l'API Nest (POST /contracts/signature-session et /contracts/signature-result).

/** Adresse postale envoyée à Haugazel et à Calinda */
export interface ContractAddressDto {
  /** N° dans la voie (« 8 », « 12 bis »), vide si la voie n'en a pas */
  number: string;
  street: string;
  postcode: string;
  city: string;
  complement?: string | null;
}

export interface ContractHolderDto {
  /** Civilité : « MO » (monsieur) ou « MA » (madame) */
  gender?: "MO" | "MA" | null;
  firstName: string;
  lastName: string;
  /** AAAA-MM-JJ */
  birthDate?: string | null;
  email: string;
  /** Mobile (10 chiffres) : reçoit le code de signature */
  mobile: string;
  phone?: string | null;
}

export interface CreateSignatureSessionRequest {
  energy: OfferEnergy;
  /** change : changement de fournisseur, movedIn : emménagement */
  situation: "change" | "movedIn";
  /** Code Haugazel de l'offre choisie */
  haugazelCode: string;
  /** N° de PDL (électricité) ou de PCE (gaz), 14 chiffres */
  meterNumber: string;
  /** Début souhaité (AAAA-MM-JJ) */
  startDate?: string | null;
  partnerToken?: string | null;
  /** Commune du logement (sert au calcul du prix, comme à l'étape offres) */
  address: { postcode: string; city: string };
  electricity?: ElectricityConsumptionInput | null;
  gas?: GasConsumptionInput | null;
  /** État du compteur lu chez le distributeur (étape logement) */
  meterState?: MeterState | null;
  /** Compteur communicant (Linky, Gazpar) */
  smartMeter?: boolean | null;
  holder: ContractHolderDto;
  consumptionAddress: ContractAddressDto;
  invoicingAddress: ContractAddressDto;
  bank: {
    iban: string;
    /** 8 ou 11 caractères */
    bic: string;
    /** Titulaire du compte s'il diffère du titulaire du contrat */
    holderFirstName?: string | null;
    holderLastName?: string | null;
  };
  /** Jour de prélèvement du mois */
  billingDay: 5 | 15;
}

/** Jeton de l'iframe de signature (valable 15 minutes) */
export interface SignatureTokenDto {
  value: string;
  customerId: string;
  contractId: string;
  contractDefinitionId: string;
}

export type CreateSignatureSessionResponse = {
  status: "ok";
  contractNumber: string;
  token: SignatureTokenDto;
  /** Adresse de l'iframe de signature (jeton compris) */
  signatureUrl: string;
};

export interface CompleteSignatureRequest {
  energy: OfferEnergy;
  situation: "change" | "movedIn";
  contractNumber: string;
  /** N° du contrat chez Calinda (token.contractId) */
  calindaContractId: string;
  /** Résultat annoncé par l'iframe : signé ou refusé */
  signed: boolean;
  meterState?: MeterState | null;
}
