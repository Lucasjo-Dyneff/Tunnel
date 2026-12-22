"use client";

import { useState, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, Moon, Sun } from "lucide-react";
import type { MissingOfferInfo } from "@tunnel/shared";
import Button from "@/component/button/button";
import Card from "@/component/card/card";
import AddressSelect from "@/component/addressSelect/addressSelect";
import type { Address } from "@/component/addressSelect/address.types";
import GasUsageChoice from "@/component/gasUsageChoice/gasUsageChoice";
import StepSubmit from "@/component/stepSubmit/stepSubmit";
import { POWER_STEPS } from "../powerSimulation/powerSimulation.calc";
import "./missingInfo.scss";

type TariffOption = "base" | "hphc";

/**
 * Parcours des informations manquantes au calcul des prix (une étape par
 * information), ouvert quand l'API répond consumption_required. La dernière
 * étape valide la page : nouveau calcul puis page des offres.
 */
export default function MissingInfo({
  missing,
  power,
  onPower,
  tariffOption,
  onTariffOption,
  gasKwh,
  onGasKwh,
  address,
  onAddress,
  next,
  onSubmit,
}: {
  missing: MissingOfferInfo[];
  power: number | null;
  onPower: (kva: number) => void;
  tariffOption: TariffOption | null;
  onTariffOption: (option: TariffOption) => void;
  gasKwh: number | null;
  onGasKwh: (kwh: number | null) => void;
  address: Address | null;
  onAddress: (address: Address | null) => void;
  /** Page suivante du tunnel, atteinte une fois les prix calculés */
  next: string;
  /** Recalcule les prix ; false si une information manque encore */
  onSubmit: () => Promise<boolean>;
}) {
  const [step, setStep] = useState(0);

  const steps: Record<
    MissingOfferInfo,
    { title: string; hint: string; valid: boolean; content: ReactNode }
  > = {
    power: {
      title: "Votre puissance et votre option",
      hint: "Votre compteur ne nous les donne pas. Elles figurent sur votre facture d'électricité.",
      valid: power !== null && tariffOption !== null,
      content: (
        <>
          <div
            className="app-housing-main-step-power"
            role="radiogroup"
            aria-label="Puissance souscrite"
          >
            {POWER_STEPS.map((kva) => (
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
                onClick={() => onPower(kva)}
              >
                {kva}
                <span className="app-housing-main-step-power__unit">kVA</span>
              </button>
            ))}
          </div>
          <div className="app-missing-info-options">
            <Card
              title="Base"
              subtitle="Même prix du kWh toute la journée"
              logo={Sun}
              active={tariffOption === "base"}
              onClick={() => onTariffOption("base")}
            />
            <Card
              title="Heures creuses"
              subtitle="kWh moins cher aux heures creuses"
              logo={Moon}
              active={tariffOption === "hphc"}
              onClick={() => onTariffOption("hphc")}
            />
          </div>
        </>
      ),
    },
    gasUsage: {
      title: "Votre usage du gaz",
      hint: "Votre compteur ne nous donne pas votre consommation de gaz.",
      valid: gasKwh !== null,
      content: <GasUsageChoice value={gasKwh} onChange={onGasKwh} />,
    },
    address: {
      title: "L'adresse de votre logement",
      hint: "Elle nous indique les tarifs applicables dans votre commune.",
      valid: address !== null,
      content: (
        <AddressSelect
          label="Adresse du logement"
          size="m"
          placeholder="12 rue des Oliviers, 34000 Montpellier"
          value={address}
          onChange={onAddress}
        />
      ),
    },
  };

  // Liste raccourcie par un nouveau calcul : on reste dans les bornes
  const index = Math.min(step, missing.length - 1);
  const current = steps[missing[index]];
  const isLast = index === missing.length - 1;
  const allValid = missing.every((info) => steps[info].valid);

  // Rien à demander (modale fermée avant le premier calcul) : rien à afficher
  if (!current) return null;

  return (
    <div className="app-missing-info">
      <p className="dyneff-p-s app-missing-info__intro">
        Il nous manque{" "}
        {missing.length > 1 ? "quelques informations" : "une information"} pour
        calculer vos prix.
      </p>

      {missing.length > 1 && (
        <div className="app-missing-info-progress">
          <span className="dyneff-p-xs">
            Étape {index + 1} sur {missing.length}
          </span>
          <div
            className="app-missing-info-progress__track"
            role="progressbar"
            aria-valuemin={1}
            aria-valuemax={missing.length}
            aria-valuenow={index + 1}
          >
            <div
              className="app-missing-info-progress__bar"
              style={{ width: `${((index + 1) / missing.length) * 100}%` }}
            />
          </div>
        </div>
      )}

      {/* key : rejoue l'animation d'entrée à chaque étape */}
      <div key={missing[index]} className="app-missing-info-step">
        <h3 className="dyneff-h5">{current.title}</h3>
        <p className="dyneff-p-xs app-missing-info-step__hint">
          {current.hint}
        </p>
        <div className="app-missing-info-step__content">{current.content}</div>
      </div>

      <div className="app-missing-info-actions">
        {index > 0 && (
          <Button
            type="button"
            variant="ghost"
            size="m"
            label="Précédent"
            logo={ArrowLeft}
            onClick={() => setStep(index - 1)}
          />
        )}
        {isLast ? (
          <StepSubmit
            next={next}
            onSave={onSubmit}
            label="Voir mes prix"
            size="m"
            logo={ArrowRight}
            logo_direction="right"
            disabled={!allValid}
          />
        ) : (
          <Button
            type="button"
            size="m"
            label="Suivant"
            logo={ArrowRight}
            logo_direction="right"
            disabled={!current.valid}
            onClick={() => setStep(index + 1)}
          />
        )}
      </div>
    </div>
  );
}
