import type { OfferEnergy, SimulateOffersRequest } from "@tunnel/shared";
import type { PersistentData } from "@/provider/persistentData";

/** Énergies souscrites, dans l'ordre d'affichage */
export const energiesOf = (energy: PersistentData["energy"]): OfferEnergy[] =>
  energy === "dual" ? ["electricity", "gas"] : energy ? [energy] : [];

/** Demande de simulation pour une énergie, depuis les réponses de la page 1 */
export function buildRequest(
  data: PersistentData,
  energy: OfferEnergy,
): SimulateOffersRequest {
  const meter = energy === "electricity" ? data.pdl : data.pce;
  return {
    energy,
    situation: data.situation ?? "change",
    partnerToken: data.partnerToken,
    meterNumber:
      data.consumption === "meter" && meter ? meter.replace(/\D/g, "") : null,
    address: data.address
      ? { postcode: data.address.postcode, city: data.address.city }
      : null,
    electricity:
      energy === "electricity" && data.power && data.tariffOption
        ? {
            power: data.power,
            option: data.tariffOption === "base" ? "BASE" : "HPHC",
          }
        : null,
  };
}

/** Demandes de toutes les énergies souscrites */
export const buildRequests = (data: PersistentData) =>
  energiesOf(data.energy).map((energy) => buildRequest(data, energy));
