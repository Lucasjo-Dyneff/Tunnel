import type { OfferEnergy } from "@tunnel/shared";
import type {
  PersistentData,
  SigningSession,
} from "@/provider/persistentData";
import { createSignatureSession } from "@/requests/backend";
import { buildSignatureRequest } from "./signatureRequest";

export const ENERGY_LABEL: Record<OfferEnergy, string> = {
  electricity: "Électricité",
  gas: "Gaz",
};

/**
 * Un contrat par énergie, signé l'un après l'autre (« Les deux » : électricité
 * puis gaz, comme sur le tunnel Symfony)
 */
export const energiesOf = (data: PersistentData): OfferEnergy[] =>
  data.energy === "dual"
    ? ["electricity", "gas"]
    : data.energy
      ? [data.energy]
      : [];

export type SigningSessionResult =
  | { ok: true; session: SigningSession }
  | { ok: false; message: string };

/** Crée le contrat de l'énergie chez Haugazel et Calinda (peut durer) */
export async function createSigningSession(
  data: PersistentData,
  energy: OfferEnergy,
): Promise<SigningSessionResult> {
  const built = buildSignatureRequest(data, energy);
  if (!built.ok) return { ok: false, message: built.reason };

  const created = await createSignatureSession(built.request);
  if (!created) {
    return {
      ok: false,
      message:
        "Impossible de préparer le contrat pour le moment. Réessayez dans un instant.",
    };
  }
  return {
    ok: true,
    session: {
      energy,
      contractNumber: created.contractNumber,
      calindaContractId: created.token.contractId,
      signatureUrl: created.signatureUrl,
    },
  };
}
