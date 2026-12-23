"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLayoutEffect, useState } from "react";
import {
  Check,
  CreditCard,
  FileText,
  House,
  Lock,
  ShieldCheck,
  User,
  Zap,
} from "lucide-react";
import type { OfferEnergy } from "@tunnel/shared";
import { usePersistentData } from "@/provider/persistentData";
import "./signature.scss";
import Checkbox from "@/component/checkbox/checkbox";
import Button from "@/component/button/button";
import Modal from "@/component/modal/modal";
import OffersLoading from "@/feature/housing/offersLoading/offersLoading";
import { formatEuros, maskMeter } from "@/feature/offer/offer.format";
import {
  createSigningSession,
  ENERGY_LABEL,
  energiesOf,
} from "./signatureSession";

// "2026-12-02" → "02/12/2026"
const formatDate = (iso: string) => iso.split("-").reverse().join("/");

export default function SignatureFeature() {
  const { data, update } = usePersistentData();
  const router = useRouter();

  // Consentements : volontairement non persistés, à cocher à chaque signature
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [acceptSepa, setAcceptSepa] = useState(false);
  const [earlyStart, setEarlyStart] = useState(false);
  // « Valider ma demande » : seules les deux premières cases sont obligatoires
  const canValidate = acceptTerms && acceptSepa;

  const energies: OfferEnergy[] = energiesOf(data);
  const { signedCount, outcome, message } = data.signature;
  // Création du contrat en cours (modale de chargement) et son éventuelle erreur
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // Next garde la page quittée en arrière-plan (état conservé) mais la
  // modale, rendue dans <body>, resterait visible : on la ferme quand la page
  // est masquée, c'est-à-dire dès que la page de signature s'affiche
  useLayoutEffect(() => () => setCreating(false), []);

  /**
   * Crée le contrat de l'énergie pendant que la modale s'affiche, puis ouvre
   * la page de signature (/signature/contrat)
   */
  const startSigning = async (energy: OfferEnergy) => {
    setCreateError(null);
    setCreating(true);
    const created = await createSigningSession(data, energy);
    if (!created.ok) {
      setCreating(false);
      setCreateError(created.message);
      return;
    }
    update({
      signature: {
        ...data.signature,
        session: created.session,
        outcome: null,
        message: null,
      },
    });
    // La modale reste affichée jusqu'à l'affichage de la page suivante
    router.push("/signature/contrat");
  };

  const currentEnergy = energies[signedCount];
  const startCurrent = () => {
    if (currentEnergy) void startSigning(currentEnergy);
  };
  const errorMessage = createError ?? (outcome === "error" ? message : null);

  return (
    <div className="app-signature">
      <div className="app-signature-main">
        <h1 className="dyneff-h1">Vérifiez et signez</h1>
        <p className="dyneff-subtitle-l">
          Dernière étape. Tout est modifiable avant signature.
        </p>
        <div className="app-signature-main-group">
          <div className="app-signature-main-group-card">
            <div className="app-signature-main-group-card-title">
              <div className="app-signature-main-group-card-title-container">
                <div className="app-signature-main-group-card-title-container-icon">
                  <House size={14} />
                </div>
                <h3 className="dyneff-h5">Votre logement</h3>
              </div>
              <Link
                href="/?edit=true"
                className="dyneff-link"
                style={{ fontSize: "13px" }}
              >
                Modifier
              </Link>
            </div>
            <p className="dyneff-p-xs">
              {data.address?.label ?? (data.pdl || data.pce)}
            </p>
            {energies.includes("electricity") && data.pdl && (
              <p className="dyneff-p-xs" style={{ marginTop: "4px" }}>
                Électricité · {maskMeter(data.pdl)}
                {data.power ? ` · ${data.power} kVA` : ""}
                {data.tariffOption
                  ? ` · ${data.tariffOption === "base" ? "Base" : "Heures creuses"}`
                  : ""}
              </p>
            )}
            {energies.includes("gas") && data.pce && (
              <p className="dyneff-p-xs" style={{ marginTop: "4px" }}>
                Gaz · {maskMeter(data.pce)}
              </p>
            )}
          </div>

          <div className="app-signature-main-group-card">
            <div className="app-signature-main-group-card-title">
              <div className="app-signature-main-group-card-title-container">
                <div className="app-signature-main-group-card-title-container-icon">
                  <Zap size={14} />
                </div>
                <h3 className="dyneff-h5">Votre offre</h3>
              </div>
              <Link
                href="/offres?edit=true"
                className="dyneff-link"
                style={{ fontSize: "13px" }}
              >
                Modifier
              </Link>
            </div>
            {energies.map((energy) => {
              const offer = data.offers[energy];
              return offer ? (
                <div key={energy} style={{ marginTop: "4px" }}>
                  <p className="dyneff-p-xs">
                    {ENERGY_LABEL[energy]} · {offer.name}
                  </p>
                  <p className="dyneff-p-xs" style={{ marginTop: "4px" }}>
                    {formatEuros(offer.monthlyTtc)} / mois ·{" "}
                    {formatEuros(offer.yearlyTtc)} TTC / an
                  </p>
                </div>
              ) : (
                <p
                  key={energy}
                  className="dyneff-p-xs"
                  style={{ marginTop: "4px" }}
                >
                  {ENERGY_LABEL[energy]} · aucune offre choisie
                </p>
              );
            })}
            {data.start_contract && (
              <p className="dyneff-p-xs" style={{ marginTop: "4px" }}>
                Début souhaité : {formatDate(data.start_contract)}
              </p>
            )}
          </div>

          <div className="app-signature-main-group-card">
            <div className="app-signature-main-group-card-title">
              <div className="app-signature-main-group-card-title-container">
                <div className="app-signature-main-group-card-title-container-icon">
                  <User size={14} />
                </div>
                <h3 className="dyneff-h5">Titulaire</h3>
              </div>
              <Link
                href="/informations?edit=true"
                className="dyneff-link"
                style={{ fontSize: "13px" }}
              >
                Modifier
              </Link>
            </div>
            <p className="dyneff-p-xs">
              {data.address?.label ?? "Adresse non spécifiée"}
            </p>
            <p className="dyneff-p-xs" style={{ marginTop: "4px" }}>
              {data.email} · {data.phone}
            </p>
          </div>

          <div className="app-signature-main-group-card">
            <div className="app-signature-main-group-card-title">
              <div className="app-signature-main-group-card-title-container">
                <div className="app-signature-main-group-card-title-container-icon">
                  <CreditCard size={14} />
                </div>
                <h3 className="dyneff-h5">Paiement</h3>
              </div>
              <Link
                href="/informations?edit=true"
                className="dyneff-link"
                style={{ fontSize: "13px" }}
              >
                Modifier
              </Link>
            </div>
            <p className="dyneff-p-xs">
              Prélèvement SEPA le {data.withholding} du mois
            </p>
            <p className="dyneff-p-xs" style={{ marginTop: "4px" }}>
              {data.iban_fr} •••• •••• {data.iban_last} · Facture Électricité
            </p>
          </div>
        </div>
        <h2 className="dyneff-h4">Vos documents contractuels</h2>
        <div className="app-signature-main-documents">
          <div className="app-signature-main-documents-container">
            <div className="app-signature-main-documents-container-content">
              <div className="app-signature-main-documents-container-content-icon">
                <FileText size={16} />
              </div>
              <p>Conditions particulières (préremplies)</p>
            </div>
            <button className="dyneff-link">Lire</button>
          </div>
          <div className="app-signature-main-documents-container">
            <div className="app-signature-main-documents-container-content">
              <div className="app-signature-main-documents-container-content-icon">
                <FileText size={16} />
              </div>
              <p>Conditions générales de vente</p>
            </div>
            <button className="dyneff-link">Lire</button>
          </div>
          <div className="app-signature-main-documents-container">
            <div className="app-signature-main-documents-container-content">
              <div className="app-signature-main-documents-container-content-icon">
                <FileText size={16} />
              </div>
              <p>Fiche descriptive de l&apos;offre</p>
            </div>
            <button className="dyneff-link">Lire</button>
          </div>
          <div className="app-signature-main-documents-container">
            <div className="app-signature-main-documents-container-content">
              <div className="app-signature-main-documents-container-content-icon">
                <FileText size={16} />
              </div>
              <p>Mandat de prélèvement SEPA</p>
            </div>
            <button className="dyneff-link">Lire</button>
          </div>
        </div>

        <div className="app-signature-main-terms">
          {/* Texte passé en label : cliquer sur la phrase coche aussi la case */}
          <Checkbox
            className="app-signature-main-terms-check"
            checked={acceptTerms}
            onChange={setAcceptTerms}
            label={
              <span className="dyneff-p-s">
                J&apos;ai lu les documents ci-dessus et j&apos;accepte les
                conditions générales et particulières.
              </span>
            }
          />
          <Checkbox
            className="app-signature-main-terms-check"
            checked={acceptSepa}
            onChange={setAcceptSepa}
            label={
              <span className="dyneff-p-s">
                J&apos;autorise Dyneff à prélever les sommes dues sur le compte
                indiqué (mandat SEPA).
              </span>
            }
          />
          <Checkbox
            className="app-signature-main-terms-check"
            checked={earlyStart}
            onChange={setEarlyStart}
            label={
              <span className="dyneff-p-s">
                Je souhaite que mon contrat démarre avant la fin du délai de
                rétractation de 14 jours.
              </span>
            }
          />
        </div>

        <div className="app-signature-main-valid">
          <div className="app-signature-main-valid-icon">
            <ShieldCheck size={14} color="#0fa678" />
            <p className="dyneff-p-xs">
              Paiement sécurisé · Signature conforme eIDAS
            </p>
          </div>
          <Button
            label="Valider ma demande"
            logo={Check}
            logo_direction="right"
            size="l"
            disabled={!canValidate || creating || !currentEnergy}
            onClick={startCurrent}
          />
        </div>

        <p className="dyneff-p-xs">
          Cochez les deux premières cases pour activer la signature.
        </p>
      </div>

      <div className="app-signature-electronic">
        <div className="app-signature-electronic-container">
          <h2 className="dyneff-h4">Signature électronique</h2>
          {energies.length > 1 && outcome !== "done" && currentEnergy && (
            <p className="app-signature-electronic-container-text dyneff-p-xs">
              Contrat {ENERGY_LABEL[currentEnergy]} ({signedCount + 1}/
              {energies.length})
            </p>
          )}

          {!outcome && !errorMessage && (
            <p className="app-signature-electronic-container-text dyneff-p-xs">
              Validez votre demande pour ouvrir le contrat et le signer à
              l&apos;écran.
            </p>
          )}
          {outcome === "done" && (
            <p
              className="app-signature-electronic-container-text dyneff-p-xs"
              role="status"
            >
              Merci, votre contrat est signé. Vous recevrez vos documents par
              e-mail.
            </p>
          )}
          {outcome === "refused" && !errorMessage && (
            <>
              <p
                className="app-signature-electronic-container-text dyneff-p-xs"
                role="alert"
              >
                Le contrat n&apos;a pas été signé. Vous pouvez relire vos
                documents puis recommencer.
              </p>
              <Button
                label="Recommencer"
                size="l"
                variant="secondary"
                className="app-signature-electronic-container-sign"
                disabled={creating}
                onClick={startCurrent}
              />
            </>
          )}
          {errorMessage && (
            <>
              <p
                className="app-signature-electronic-container-text dyneff-p-xs"
                role="alert"
              >
                {errorMessage}
              </p>
              <Button
                label="Réessayer"
                size="l"
                variant="secondary"
                className="app-signature-electronic-container-sign"
                disabled={creating || !currentEnergy}
                onClick={startCurrent}
              />
            </>
          )}

          <p className="app-signature-electronic-container-legal dyneff-p-xs">
            <Lock size={12} />
            <span>
              Signe en un seul geste votre contrat et votre mandat SEPA.
              Signature électronique conforme au règlement eIDAS.
            </span>
          </p>
        </div>

        <div className="app-signature-electronic-container">
          <h2 className="dyneff-h5">Après la signature</h2>
          <p className="app-signature-electronic-container-after dyneff-p-xs">
            Vos documents signés par e-mail immédiatement. Dyneff informe Enedis
            : vous n&apos;avez rien à faire auprès de votre ancien fournisseur.
          </p>
        </div>
      </div>

      <Modal
        open={creating}
        title="Création de votre contrat"
        dismissible={false}
        square
      >
        <OffersLoading
          title="Nous préparons votre contrat…"
          text="Création du contrat et de la signature. Cela peut prendre quelques secondes."
        />
      </Modal>
    </div>
  );
}
