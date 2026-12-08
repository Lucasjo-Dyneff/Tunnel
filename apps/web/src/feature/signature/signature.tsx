"use client";

import Link from "next/link";
import { useState } from "react";
import {
  Check,
  CreditCard,
  FileText,
  House,
  Lock,
  Mail,
  ShieldCheck,
  User,
  Zap,
} from "lucide-react";
import { usePersistentData } from "@/provider/persistentData";
import "./signature.scss";
import Checkbox from "@/component/checkbox/checkbox";
import Button from "@/component/button/button";
import OtpInput from "@/component/otpInput/otpInput";

const CODE_LENGTH = 6;

export default function SignatureFeature() {
  const { data } = usePersistentData();

  // Consentements : volontairement non persistés, à cocher à chaque signature
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [acceptSepa, setAcceptSepa] = useState(false);
  const [earlyStart, setEarlyStart] = useState(false);
  // « Valider ma demande » : seules les deux premières cases sont obligatoires
  const canValidate = acceptTerms && acceptSepa;

  // Code reçu par SMS, une case par chiffre
  const [code, setCode] = useState<string[]>(() => Array(CODE_LENGTH).fill(""));
  // « Signer mon contrat » : toutes les cases du code remplies
  const canSign = code.every((digit) => digit !== "");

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
            <p className="dyneff-p-xs">Électricité · Prix fixe 2 ans</p>
            <p className="dyneff-p-xs" style={{ marginTop: "4px" }}>
              106 € / mois · 1 277 € TTC / an
            </p>
            <p className="dyneff-p-xs" style={{ marginTop: "4px" }}>
              Début souhaité : 02/12/2026
            </p>
          </div>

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
              {data.address?.label ? data.address?.label : data.pdl}
            </p>
            <p className="dyneff-p-xs" style={{ marginTop: "4px" }}>
              •••• •••• ••{" "}
              {data.pdl.slice(data.pdl.length - 5, data.pdl.length)} · 15 kVA
              base
            </p>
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
            disabled={!canValidate}
          />
        </div>

        <p className="dyneff-p-xs">
          Cochez les deux premières cases pour activer la signature.
        </p>
      </div>

      <div className="app-signature-electronic">
        <div className="app-signature-electronic-container">
          <h2 className="dyneff-h4">Signature électronique</h2>
          <p className="app-signature-electronic-container-text dyneff-p-xs">
            Un code à usage unique a été envoyé au{" "}
            <span className="app-signature-electronic-container-phone">
              {data.phone.slice(0, 2)} •• •• •• {data.phone.slice(-2)}
            </span>
            .
          </p>

          <OtpInput value={code} onChange={setCode} length={CODE_LENGTH} />

          <div className="app-signature-electronic-container-resend">
            <p className="dyneff-p-xs">
              Pas reçu ?{" "}
              <button type="button" className="dyneff-link">
                Renvoyer
              </button>
            </p>
            <button type="button" className="dyneff-link dyneff-p-xs">
              <Mail size={14} /> Recevoir par mail
            </button>
          </div>

          <Button
            label="Signer mon contrat"
            logo={Lock}
            size="l"
            className="app-signature-electronic-container-sign"
            disabled={!canSign}
          />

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
    </div>
  );
}
