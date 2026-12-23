import type {
  ContractAddressDto,
  CreateSignatureSessionRequest,
  OfferEnergy,
} from "@tunnel/shared";
import type { Address } from "@/component/addressSelect/address.types";
import type { PersistentData } from "@/provider/persistentData";

const toContractAddress = (address: Address): ContractAddressDto => ({
  number: address.housenumber ?? "",
  street: address.street,
  postcode: address.postcode,
  city: address.city,
});

export type SignatureRequestResult =
  | { ok: true; request: CreateSignatureSessionRequest }
  | { ok: false; reason: string };

/**
 * Demande de création du contrat d'une énergie, d'après les réponses du
 * client. Un champ manquant (parcours repris à la main, session perdue…)
 * renvoie la raison à afficher plutôt qu'un appel voué à l'échec.
 */
export function buildSignatureRequest(
  data: PersistentData,
  energy: OfferEnergy,
): SignatureRequestResult {
  const offer = data.offers[energy];
  if (!offer) return { ok: false, reason: "Aucune offre choisie." };

  // Le contrat est rattaché à un point de livraison : PDL ou PCE
  const meterNumber = (energy === "electricity" ? data.pdl : data.pce).replace(
    /\D/g,
    "",
  );
  if (!/^\d{14}$/.test(meterNumber)) {
    return {
      ok: false,
      reason: `Le numéro de ${energy === "electricity" ? "PDL" : "PCE"} est nécessaire pour établir le contrat.`,
    };
  }

  if (!data.address) {
    return { ok: false, reason: "L'adresse du logement est manquante." };
  }
  if (!data.iban || !data.bic || !data.withholding) {
    return {
      ok: false,
      reason: "L'IBAN, le BIC et la date de prélèvement sont nécessaires.",
    };
  }
  if (!data.firstName || !data.lastName || !data.email || !data.phone) {
    return { ok: false, reason: "Les coordonnées du titulaire sont incomplètes." };
  }

  const meter = data.meters[energy];
  const consumptionAddress = toContractAddress(data.address);

  return {
    ok: true,
    request: {
      energy,
      situation: data.situation ?? "change",
      haugazelCode: offer.haugazelCode,
      meterNumber,
      startDate: /^\d{4}-\d{2}-\d{2}$/.test(data.start_contract)
        ? data.start_contract
        : null,
      partnerToken: data.partnerToken,
      address: { postcode: data.address.postcode, city: data.address.city },
      electricity:
        energy === "electricity" && data.power && data.tariffOption
          ? {
              power: data.power,
              option: data.tariffOption === "hphc" ? "HPHC" : "BASE",
            }
          : null,
      gas: energy === "gas" && data.gasKwh ? { kwh: data.gasKwh } : null,
      meterState: meter?.state ?? null,
      smartMeter: meter?.meterType ? meter.meterType === "smart" : null,
      holder: {
        gender: data.gender,
        firstName: data.firstName,
        lastName: data.lastName,
        email: data.email,
        mobile: data.phone.replace(/\s/g, ""),
      },
      consumptionAddress,
      invoicingAddress: data.billing_address
        ? toContractAddress(data.billing_address)
        : consumptionAddress,
      bank: { iban: data.iban, bic: data.bic },
      billingDay: data.withholding === "15" ? 15 : 5,
    },
  };
}
