import type { OfferEnergy, SimulateOffersRequest } from "@tunnel/shared";
import type { PersistentData } from "@/provider/persistentData";

/** Énergies souscrites, dans l'ordre d'affichage */
export const energiesOf = (energy: PersistentData["energy"]): OfferEnergy[] =>
  energy === "dual" ? ["electricity", "gas"] : energy ? [energy] : [];

/** Demande de simulation pour une énergie, depuis les réponses de la page 1 */
export function buildRequest(
  data: PersistentData,
  energy: OfferEnergy,
  gasKwh: number | null,
): SimulateOffersRequest {
  const meter = energy === "electricity" ? data.pdl : data.pce;
  const kwh = gasKwh ?? data.gasKwh;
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
    gas: energy === "gas" && kwh ? { kwh } : null,
  };
}

/** Demandes de toutes les énergies souscrites */
export const buildRequests = (data: PersistentData, gasKwh: number | null) =>
  energiesOf(data.energy).map((energy) => buildRequest(data, energy, gasKwh));
