"use client";

import Pin from "@/component/pin/pin";
import {
  ArrowRight,
  Check,
  Flame,
  Gauge,
  Info,
  MapPin,
  Moon,
  Phone,
  RefreshCcw,
  ShieldCheck,
  Sparkles,
  Sun,
  Zap,
} from "lucide-react";
import Card from "@/component/card/card";
import { ChangeEvent, useEffect, useState } from "react";
import Input from "@/component/input/input";
import AddressSelect from "@/component/addressSelect/addressSelect";
import type { Address } from "@/component/addressSelect/address.types";
import Checkbox from "@/component/checkbox/checkbox";
import Button from "@/component/button/button";
import StepSubmit from "@/component/stepSubmit/stepSubmit";
import Bubble from "@/component/bubble/bubble";
import Modal from "@/component/modal/modal";
import PowerSimulation from "./powerSimulation/powerSimulation";
import { POWER_STEPS } from "./powerSimulation/powerSimulation.calc";
import { usePersistentData } from "@/provider/persistentData";
import { getContentBlock } from "@/actions/contentBlocks.actions";
import "./housing.scss";

// Puissances souscrites proposées (kVA), pour l'électricité
const POWERS = POWER_STEPS;

export default function Housing() {
  const [rgbpd, setRgpd] = useState(false);
  const [checkStepMandat, setCheckStepMandat] = useState(false);
  const { data } = usePersistentData();
  const { update } = usePersistentData();

  const [situation, setSituation] = useState<"change" | "movedIn" | null>(
    data.situation,
  );
  const [estimate, setEstimate] = useState<"address" | "meter" | null>(
    data.consumption,
  );
  const [energy, setEnergy] = useState<"electricity" | "gas" | "dual" | null>(
    data.energy ?? null,
  );
  const [power, setPower] = useState<number | null>(data.power ?? null);
  const [tariffOption, setTariffOption] = useState<"base" | "hphc" | null>(
    data.tariffOption ?? null,
  );
  const [powerSimulationOpen, setPowerSimulationOpen] = useState(false);
  // Change à chaque ouverture : le parcours repart de la première question
  const [powerSimulationRun, setPowerSimulationRun] = useState(0);
  const openPowerSimulation = () => {
    setPowerSimulationRun((run) => run + 1);
    setPowerSimulationOpen(true);
  };

  const [commissioning, setCommissioning] = useState<string | null>(null);
  const [stepMandat, setStepMandat] = useState("");
  const [legalNotices, setLegalNotices] = useState("");

  const [form, setForm] = useState<{
    firstName: string;
    lastName: string;
    address: Address | null;
    pdl: string;
    pce: string;
  }>({
    firstName: data.firstName || "",
    lastName: data.lastName || "",
    address: data.address || null,
    pdl: data.pdl || "",
    pce: data.pce || "",
  });

  const needsPdl = energy === "electricity" || energy === "dual";
  const needsPce = energy === "gas" || energy === "dual";
  const isMeterNumber = (value: string) =>
    value.replace(/\D/g, "").length === 14;

  const formatPdl = (raw: string) =>
    raw
      .replace(/\D/g, "")
      .slice(0, 14)
      .replace(/(\d{4})(?=\d)/g, "$1 ");

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    const { name } = event.target;
    const value =
      name === "pdl" || name === "pce"
        ? formatPdl(event.target.value)
        : event.target.value;
    setForm((prev) => ({ ...prev, [name]: value }));
  };

  // AddressSelect renvoie l'adresse choisie (ou null), pas un événement d'input
  const handleAddressChange = (address: Address | null) => {
    setForm((prev) => ({ ...prev, address }));
  };

  // Navigation gérée par StepSubmit (étape suivante ou retour à la signature)
  const handleSave = () => {
    update({
      firstName: form.firstName,
      lastName: form.lastName,
      address: estimate === "meter" ? null : form.address,
      // On ne garde que les numéros utiles à l'énergie choisie
      pdl: estimate === "meter" && needsPdl ? form.pdl : "",
      pce: estimate === "meter" && needsPce ? form.pce : "",
      situation,
      consumption: estimate,
      energy,
      power: needsPdl ? power : null,
      tariffOption: needsPdl ? tariffOption : null,
    });
  };

  const energyChoices = async (choice: "electricity" | "gas" | "dual") => {
    setEnergy(choice);

    let reference;

    switch (choice) {
      case "gas":
        reference = "gas_off_or_reason_mes";
        break;
      case "electricity":
        reference = "mes.info.enedis";
        break;
      case "dual":
        reference = "mes.info.dual";
        break;
      default:
        break;
    }

    if (reference) {
      const result = await getContentBlock(reference);
      setCommissioning(result?.content ?? null);
    } else {
      setCommissioning(null);
    }
  };

  useEffect(() => {
    const fetch = async () => {
      const [mandat, legal_Notices] = await Promise.all([
        getContentBlock("step1.mandat"),
        getContentBlock("mentions.legales"),
      ]);
      setStepMandat(mandat?.content ?? "");
      setLegalNotices(legal_Notices?.content ?? "");
    };

    fetch();
  }, []);

  return (
    <div className="app-housing">
      <div className="app-housing-main">
        <div className="app-housing-main-title">
          <div className="app-housing-main-title__content">
            <h1 className="dyneff-h1">Trouvons votre compteur</h1>
            <p className="dyneff-subtitle-l">
              30 secondes, sans avoir besoin de votre facture.
            </p>
            <Pin
              label="Données sécurisée"
              type="success"
              logo={ShieldCheck}
              className="app-housing-main-title__pin"
            />
          </div>
        </div>

        <div className="app-housing-main-step">
          <h2 className="dyneff-h4">Votre situation</h2>
          <div className="app-housing-main-step-container">
            <Card
              title="Je change de fournisseur"
              subtitle="Sans coupure, sans déplacement"
              logo={RefreshCcw}
              active={situation === "change"}
              onClick={() => setSituation("change")}
            />
            <Card
              title="J'emménage"
              subtitle="Mise en service à votre date"
              logo={MapPin}
              active={situation === "movedIn"}
              onClick={() => {
                setSituation("movedIn");
                if (estimate === "address") setEstimate(null);
              }}
            />
          </div>

          <h2 className="dyneff-h4">Quelle énergie ?</h2>
          <p className="dyneff-p-xs app-housing-main-step-p">
            Vous pouvez souscrire aux deux en une seule démarche.
          </p>
          <div className="app-housing-main-step-container">
            <Card
              title="Électricité"
              subtitle="Compteur Linky"
              logo={Zap}
              active={energy === "electricity"}
              onClick={() => energyChoices("electricity")}
            />
            <Card
              title="Gaz"
              subtitle="Compteur gaz"
              logo={Flame}
              active={energy === "gas"}
              onClick={() => energyChoices("gas")}
            />
            <Card
              title="Les deux"
              subtitle="Électricité + Gaz"
              logo={Sparkles}
              active={energy === "dual"}
              onClick={() => energyChoices("dual")}
            />
          </div>
          {commissioning && situation === "movedIn" && (
            <div className="dyneff-p-xs app-housing-main-step-container-fees">
              <Info size={14} />
              <div
                className="dyneff-p-xs app-housing-main-step-container-fees__p"
                dangerouslySetInnerHTML={{ __html: commissioning }}
              />
            </div>
          )}

          {needsPdl && (
            <>
              <h2 className="dyneff-h4">Puissance à souscrire</h2>
              <p className="dyneff-p-xs app-housing-main-step-p">
                Choisissez la puissance adaptée à vos équipements électriques.
              </p>
              <div
                className="app-housing-main-step-power"
                role="radiogroup"
                aria-label="Puissance à souscrire"
              >
                {POWERS.map((kva) => (
                  <button
                    key={kva}
                    type="button"
                    role="radio"
                    aria-checked={power === kva}
                    className={`app-housing-main-step-power__option ${
                      power === kva
                        ? "app-housing-main-step-power__option--selected"
                        : ""
                    }`}
                    onClick={() => setPower(kva)}
                  >
                    {kva}
                    <span className="app-housing-main-step-power__unit">
                      kVA
                    </span>
                  </button>
                ))}
              </div>

              <h3 className="dyneff-label app-housing-main-step-subtitle">
                Option tarifaire
              </h3>
              <div className="app-housing-main-step-container">
                <Card
                  title="Base"
                  subtitle="Même prix du kWh toute la journée"
                  logo={Sun}
                  active={tariffOption === "base"}
                  onClick={() => setTariffOption("base")}
                />
                <Card
                  title="Heures creuses"
                  subtitle="kWh moins cher aux heures creuses"
                  logo={Moon}
                  active={tariffOption === "hphc"}
                  onClick={() => setTariffOption("hphc")}
                />
              </div>
              <p className="dyneff-p-xs app-housing-main-step-power-help">
                Du mal à choisir votre puissance ?{" "}
                <button
                  type="button"
                  className="dyneff-link"
                  aria-haspopup="dialog"
                  onClick={openPowerSimulation}
                >
                  Faites une simulation en 30 secondes
                  <ArrowRight size={14} />
                </button>
              </p>
            </>
          )}

          {energy !== null && (
            <>
              <h2 className="dyneff-h4">
                Estimation de votre consommation depuis
              </h2>
              <p className="dyneff-p-xs app-housing-main-step-p">
                Le compteur donne l'estimation la plus juste. L'adresse suffit
                pour démarrer.
              </p>
              <div className="app-housing-main-step-container">
                <Card
                  title="Votre adresse"
                  subtitle="On retrouve votre compteur"
                  logo={MapPin}
                  active={estimate === "address"}
                  disabled={situation === "movedIn"}
                  onClick={() => setEstimate("address")}
                />

                <Card
                  title="Votre compteur"
                  subtitle="J'ai mon numéro PDL/PRM"
                  logo={Flame}
                  active={estimate === "meter"}
                  onClick={() => setEstimate("meter")}
                />
              </div>
              {estimate === "address" ? (
                <AddressSelect
                  label="Adresse du logement"
                  size="m"
                  placeholder="12 rue des Oliviers, 34000 Montpellier"
                  value={form.address}
                  onChange={handleAddressChange}
                />
              ) : (
                estimate === "meter" && (
                  <div className="app-housing-main-step-meters">
                    {needsPdl && (
                      <Input
                        label="Numéro de compteur électricité (PDL/PRM)"
                        message="14 chiffres, indiqués sur votre facture ou votre compteur."
                        logo={Gauge}
                        size="m"
                        status={isMeterNumber(form.pdl) ? "success" : "info"}
                        placeholder="1234 5678 9012 34"
                        name="pdl"
                        value={form.pdl}
                        onChange={handleChange}
                      />
                    )}
                    {needsPce && (
                      <Input
                        label="Numéro de compteur gaz (PCE)"
                        message="14 chiffres, indiqués sur votre facture ou votre compteur gaz."
                        logo={Flame}
                        size="m"
                        status={isMeterNumber(form.pce) ? "success" : "info"}
                        placeholder="1234 5678 9012 34"
                        name="pce"
                        value={form.pce}
                        onChange={handleChange}
                      />
                    )}
                  </div>
                )
              )}

              {(estimate === "meter" || estimate === "address") && (
                <>
                  <div className="app-housing-main-step-input">
                    <Input
                      label="Prénom"
                      size="m"
                      status={form.firstName.length > 0 ? "success" : "info"}
                      placeholder="Jean"
                      name="firstName"
                      value={form.firstName}
                      onChange={handleChange}
                    />
                    <Input
                      label="Nom"
                      size="m"
                      status={form.lastName.length > 0 ? "success" : "info"}
                      placeholder="Martin"
                      name="lastName"
                      value={form.lastName}
                      onChange={handleChange}
                    />
                  </div>
                </>
              )}
            </>
          )}

          <div className="app-housing-main-step-rgbpd">
            <Checkbox
              className="app-housing-main-step-rgbpd__check"
              checked={rgbpd}
              onChange={setRgpd}
            />

            <p
              className="app-housing-main-step-rgbpd__btn dyneff-p-s"
              onClick={() => setRgpd(!rgbpd)}
            >
              Je reconnais avoir lu et accepté les conditions générales
              d'utilisation et la politique de confidentialité de Dyneff. Les
              documents sont accessibles sur notre page Conditions Générales
              d'utilisation et sur notre page Politique de Confidentialité.
            </p>
          </div>

          <div className="app-housing-main-step-rgbpd">
            <Checkbox
              className="app-housing-main-step-rgbpd__check"
              checked={checkStepMandat}
              onChange={setCheckStepMandat}
            />

            <p
              className="app-housing-main-step-rgbpd__btn dyneff-p-s"
              onClick={() => setCheckStepMandat(!checkStepMandat)}
            >
              {stepMandat}
            </p>
          </div>
          <div className="app-housing-main-step-rgbpd-footer">
            <p className="app-housing-main-step-rgbpd-footer__question dyneff-p-s">
              Pas de compteur trouvé ? Estimer en 4 questions
            </p>
            <StepSubmit
              label="Voir mon prix"
              logo={ArrowRight}
              logo_direction="right"
              size="l"
              next="/offres"
              onSave={handleSave}
              disabled={
                energy === null ||
                situation === null ||
                estimate === null ||
                // Puissance et option tarifaire obligatoires dès qu'il y a de
                // l'électricité (seule ou en duo)
                (needsPdl && (power === null || tariffOption === null)) ||
                !(form.firstName.length > 0) ||
                !(form.lastName.length > 0) ||
                (estimate === "address"
                  ? form.address === null
                  : (needsPdl && !isMeterNumber(form.pdl)) ||
                    (needsPce && !isMeterNumber(form.pce))) ||
                !rgbpd ||
                !checkStepMandat
              }
            />
          </div>
        </div>
      </div>
      <div className="app-housing-info">
        <div className="app-housing-info-global">
          <div className="app-housing-info-global-bloc">
            <div className="app-housing-info-global-bloc-title">
              <h2 className="dyneff-h5">Votre simulation</h2>
              <Pin label="En cours" type="incoming" />
            </div>
            <div className="app-housing-info-global-bloc-element">
              <div className="app-housing-info-simulation">
                <div className="app-housing-info-simulation-logo">
                  <RefreshCcw size={14} />
                </div>
                <span className="app-housing-info-simulation__element dyneff-p-s">
                  {situation === "change"
                    ? "Changement de fournisseur"
                    : situation === "movedIn"
                      ? "J'emménage"
                      : "━━"}
                </span>
              </div>

              <div className="app-housing-info-simulation">
                <div className="app-housing-info-simulation-logo">
                  <Zap size={14} />
                </div>
                <span className="app-housing-info-simulation__element dyneff-p-s">
                  {energy === "electricity"
                    ? "Électricité"
                    : energy === "gas"
                      ? "Gaz"
                      : energy === "dual"
                        ? "Les deux"
                        : "━━"}
                </span>
              </div>

              <div className="app-housing-info-simulation">
                <div className="app-housing-info-simulation-logo">
                  <MapPin size={14} />
                </div>
                <span className="app-housing-info-simulation__element dyneff-p-s">
                  {energy === null ? "━━" : "Linky"}
                </span>
              </div>
            </div>
            <p className="app-housing-info-simulation__border dyneff-p-xs">
              Votre prix s'affiche à l'étape suivante, sans engagement.
            </p>
          </div>
        </div>

        <div className="app-housing-info-global">
          <div className="app-housing-info-global-bloc">
            <h2 className="dyneff-h5">Changer, c'est simple</h2>
            <div className="app-housing-info-global-bloc-element">
              <ul className="app-housing-info-change">
                <li className="app-housing-info-change__li dyneff-p-xs">
                  <Check size={14} color="#0fa678" strokeWidth={3} />
                  Aucune coupure, aucun déplacement
                </li>
                <li className="app-housing-info-change__li dyneff-p-xs">
                  <Check size={14} color="#0fa678" />
                  Ancien contrat résilié automatiquement
                </li>
                <li className="app-housing-info-change__li dyneff-p-xs">
                  <Check size={14} color="#0fa678" />
                  14 jours pour changer d'avis
                </li>
                <li className="app-housing-info-change__li dyneff-p-xs">
                  <Check size={14} color="#0fa678" />
                  Prix garanti 30 jours après simulation
                </li>
              </ul>
            </div>
          </div>
        </div>

        <Bubble
          className="app-housing-call"
          title="Besoin d'aide ?"
          type="info"
          logo={Phone}
        >
          <p className="dyneff-p-xs">
            Un conseiller vous rappelle gratuitement.
          </p>
          <Button
            className="app-housing-call__btn"
            label="Être rappelé"
            logo={Phone}
            variant="secondary"
            size="m"
          />
        </Bubble>
      </div>
      <div className="app-housing-notices">{legalNotices}</div>

      <Modal
        open={powerSimulationOpen}
        onClose={() => setPowerSimulationOpen(false)}
        title="Simuler ma puissance"
      >
        <PowerSimulation
          key={powerSimulationRun}
          onResult={(result) => {
            setPower(result.power);
            setTariffOption(result.tariffOption);
            setPowerSimulationOpen(false);
          }}
        />
      </Modal>
    </div>
  );
}
