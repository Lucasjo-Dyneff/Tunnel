"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useState } from "react";
import { ArrowLeft } from "lucide-react";
import {
  usePersistentData,
  type SignatureState,
} from "@/provider/persistentData";
import Button from "@/component/button/button";
import Modal from "@/component/modal/modal";
import OffersLoading from "@/feature/housing/offersLoading/offersLoading";
import { completeSignature } from "@/requests/backend";
import {
  createSigningSession,
  ENERGY_LABEL,
  energiesOf,
} from "./signatureSession";
import "./signatureFrame.scss";

type Busy = "saving" | "creating" | null;

/**
 * Page de signature électronique (/signature/contrat) : l'iframe Calinda du
 * contrat créé depuis /signature. Elle renvoie vers /signature, signature
 * terminée, refusée ou abandonnée.
 */
export default function SignatureFrame() {
  const { data, update } = usePersistentData();
  const router = useRouter();
  const { session, signedCount } = data.signature;
  const energies = energiesOf(data);
  const [busy, setBusy] = useState<Busy>(null);

  // Next garde la page quittée en arrière-plan : la modale, rendue dans
  // <body>, resterait visible. On la ferme dès que la page est masquée.
  useLayoutEffect(() => () => setBusy(null), []);

  /** Enregistre l'avancement et revient sur /signature */
  const leave = (patch: Partial<SignatureState>) => {
    update({
      signature: { ...data.signature, session: null, message: null, ...patch },
    });
    router.push("/signature");
  };

  const abandon = () => leave({ outcome: null });

  // Écouteur réinscrit à chaque rendu : il lit toujours l'état courant.
  // L'iframe Calinda annonce le résultat par postMessage : {"signed": true|false}
  useEffect(() => {
    const onMessage = async (event: MessageEvent) => {
      if (!session || busy) return;
      // Seule la page de signature ouverte peut annoncer un résultat
      if (event.origin !== new URL(session.signatureUrl).origin) return;
      if (typeof event.data !== "string" || event.data === "") return;

      let signed: unknown;
      try {
        signed = (JSON.parse(event.data) as { signed?: unknown }).signed;
      } catch {
        return;
      }
      if (typeof signed !== "boolean") return;

      setBusy("saving");
      const saved = await completeSignature({
        energy: session.energy,
        situation: data.situation ?? "change",
        contractNumber: session.contractNumber,
        calindaContractId: session.calindaContractId,
        signed,
        meterState: data.meters[session.energy]?.state ?? null,
      });
      if (!saved) {
        leave({
          outcome: "error",
          message:
            "Votre signature est bien prise en compte, mais son enregistrement a échoué. Contactez-nous pour finaliser votre contrat.",
        });
        return;
      }
      if (!signed) {
        leave({ outcome: "refused" });
        return;
      }

      const signedEnergies = energies.indexOf(session.energy) + 1;
      const next = energies[signedEnergies];
      if (!next) {
        leave({ signedCount: signedEnergies, outcome: "done" });
        return;
      }

      // « Les deux » : le contrat de l'énergie suivante s'ouvre dans la foulée
      setBusy("creating");
      const created = await createSigningSession(data, next);
      if (!created.ok) {
        leave({
          signedCount: signedEnergies,
          outcome: "error",
          message: created.message,
        });
        return;
      }
      update({
        signature: {
          session: created.session,
          signedCount: signedEnergies,
          outcome: null,
          message: null,
        },
      });
      setBusy(null);
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  });

  return (
    <div className="app-signature-page">
      <div className="app-signature-page-header">
        <div>
          <h1 className="dyneff-h2">Signature électronique</h1>
          {session ? (
            <p className="dyneff-p-xs">
              Contrat {ENERGY_LABEL[session.energy]}
              {energies.length > 1 &&
                ` (${signedCount + 1}/${energies.length})`}
              . Lisez votre contrat puis signez-le ci-dessous. Le lien est
              valable 15 minutes.
            </p>
          ) : null}
        </div>
        {session && (
          <Button
            label="Abandonner la signature"
            logo={ArrowLeft}
            variant="secondary"
            size="m"
            disabled={busy !== null}
            onClick={abandon}
          />
        )}
      </div>

      {session ? (
        <div className="app-signature-page-frame">
          <iframe
            key={session.calindaContractId}
            className="app-signature-page-frame-iframe"
            title={`Signature électronique du contrat ${ENERGY_LABEL[session.energy]}`}
            src={session.signatureUrl}
          />
        </div>
      ) : (
        <div className="app-signature-page-empty">
          <p className="dyneff-p-s">Aucune signature en cours.</p>
          <Link href="/signature" className="dyneff-link">
            Retour à la validation de ma demande
          </Link>
        </div>
      )}

      <Modal
        open={busy !== null}
        title={
          busy === "saving"
            ? "Enregistrement de votre signature"
            : "Création de votre contrat"
        }
        dismissible={false}
        square
      >
        <OffersLoading
          title={
            busy === "saving"
              ? "Nous enregistrons votre signature…"
              : "Nous préparons votre contrat…"
          }
          text={
            busy === "saving"
              ? "Merci de patienter quelques secondes."
              : "Cela peut prendre quelques secondes."
          }
        />
      </Modal>
    </div>
  );
}
