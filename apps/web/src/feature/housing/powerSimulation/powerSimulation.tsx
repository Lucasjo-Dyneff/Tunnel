"use client";

import { ChangeEvent, ReactNode, useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Car,
  Check,
  CircleHelp,
  CircleOff,
  Droplets,
  Flame,
  House,
  RotateCcw,
  Ruler,
  TreePalm,
  Zap,
} from "lucide-react";
import Card from "@/component/card/card";
import Input from "@/component/input/input";
import Button from "@/component/button/button";
import {
  type Extra,
  type Heating,
  type Occupants,
  type PowerAnswers,
  type PowerEstimate,
  type Residence,
  type WaterHeating,
  SURFACE_MAX,
  SURFACE_MIN,
  estimatePower,
} from "./powerSimulation.calc";
import { celebrate } from "./celebrate";
import "./powerSimulation.scss";

type Answers = Partial<Omit<PowerAnswers, "surface" | "extras">> & {
  /** Saisie brute du champ surface (validée avant usage) */
  surface: string;
  extras: Extra[];
};

const OCCUPANTS: { value: Occupants; label: string }[] = [
  { value: "1-2", label: "1-2 personne(s)" },
  { value: "3-4", label: "3-4 personnes" },
  { value: "5-6", label: "5-6 personnes" },
  { value: "7+", label: "7+ personnes" },
];

const EXTRAS: { value: Extra; label: string }[] = [
  { value: "induction", label: "Plaques à induction" },
  { value: "dryer", label: "Sèche-linge" },
  { value: "air-conditioning", label: "Climatisation" },
  { value: "pool", label: "Piscine ou spa" },
  { value: "heat-pump", label: "Pompe à chaleur" },
];

/** Surface valide : nombre entier entre SURFACE_MIN et SURFACE_MAX m² */
function parseSurface(raw: string): number | null {
  if (!/^\d+$/.test(raw.trim())) return null;
  const value = Number(raw);
  return value >= SURFACE_MIN && value <= SURFACE_MAX ? value : null;
}

/** Toutes les réponses obligatoires sont-elles valides ? */
function toPowerAnswers(answers: Answers): PowerAnswers | null {
  const surface = parseSurface(answers.surface);
  const { heating, waterHeating, occupants, residence, electricVehicle } =
    answers;
  if (
    !heating ||
    !waterHeating ||
    surface === null ||
    !occupants ||
    !residence ||
    electricVehicle === undefined
  ) {
    return null;
  }
  return {
    heating,
    waterHeating,
    surface,
    occupants,
    residence,
    electricVehicle,
    extras: answers.extras,
  };
}

/** Bouton de choix compact (même langage visuel que les cartes) */
function Option({
  selected,
  onClick,
  children,
  multiple = false,
}: {
  selected: boolean;
  onClick: () => void;
  children: ReactNode;
  /** Choix multiple : case cochée plutôt que bouton radio */
  multiple?: boolean;
}) {
  return (
    <button
      type="button"
      role={multiple ? "checkbox" : "radio"}
      aria-checked={selected}
      className={`app-power-simulation-option ${
        selected ? "app-power-simulation-option--selected" : ""
      }`}
      onClick={onClick}
    >
      {multiple && (
        <span className="app-power-simulation-option__box" aria-hidden>
          {selected && <Check size={12} strokeWidth={3} />}
        </span>
      )}
      {children}
    </button>
  );
}

/** Écran de résultat : confettis et effets de succès à l'affichage */
function SimulationResult({
  result,
  onRestart,
  onChoose,
}: {
  result: PowerEstimate;
  onRestart: () => void;
  onChoose: () => void;
}) {
  // Une seule explosion, quand l'écran apparaît (la ref évite le double
  // déclenchement du mode strict de React en développement)
  const celebrated = useRef(false);
  useEffect(() => {
    if (celebrated.current) return;
    celebrated.current = true;
    celebrate();
  }, []);

  return (
    <div className="app-power-simulation app-power-simulation-result">
      <span className="app-power-simulation-result__badge" aria-hidden>
        <Check size={26} strokeWidth={3} />
      </span>
      <p className="dyneff-eyebrow app-power-simulation-result__eyebrow">
        Votre puissance idéale
      </p>
      <p className="app-power-simulation-result__power">
        {result.power}
        <span> kVA</span>
      </p>
      <p className="dyneff-p-s app-power-simulation-result__text">
        Option conseillée :{" "}
        <strong>
          {result.tariffOption === "hphc" ? "Heures creuses" : "Base"}
        </strong>
      </p>
      {result.exceedsMax && (
        <p className="dyneff-p-xs app-power-simulation-result__warning">
          Vos besoins dépassent 36 kVA : un conseiller vous recontactera pour
          une offre adaptée.
        </p>
      )}
      <div className="app-power-simulation-actions">
        <Button
          type="button"
          variant="ghost"
          size="m"
          label="Recommencer"
          logo={RotateCcw}
          onClick={onRestart}
        />
        <Button
          type="button"
          size="m"
          label={`Choisir ${result.power} kVA`}
          logo={Check}
          onClick={onChoose}
        />
      </div>
    </div>
  );
}

/**
 * Parcours rapide pour estimer la puissance électrique à souscrire.
 * Une question par écran ; « Suivant » n'est actif qu'avec une réponse
 * valide. À la fin, `onResult` reçoit la puissance et l'option conseillées.
 */
export default function PowerSimulation({
  onResult,
}: {
  onResult: (result: PowerEstimate) => void;
}) {
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState<Answers>({ surface: "", extras: [] });
  const [surfaceTouched, setSurfaceTouched] = useState(false);

  const set = <K extends keyof Answers>(key: K, value: Answers[K]) =>
    setAnswers((prev) => ({ ...prev, [key]: value }));

  const toggleExtra = (extra: Extra) =>
    setAnswers((prev) => ({
      ...prev,
      extras: prev.extras.includes(extra)
        ? prev.extras.filter((e) => e !== extra)
        : [...prev.extras, extra],
    }));

  const surface = parseSurface(answers.surface);
  const complete = toPowerAnswers(answers);
  const result = complete ? estimatePower(complete) : null;

  // Une question par étape : titre, contenu, réponse valide ?
  const steps: {
    title: string;
    hint?: string;
    valid: boolean;
    content: ReactNode;
  }[] = [
    {
      title: "Quel est votre type de chauffage ?",
      valid: answers.heating !== undefined,
      content: (
        <div className="app-power-simulation-cards" role="radiogroup">
          {(
            [
              ["gas", "Individuel gaz", Flame],
              ["electric", "Individuel électrique", Zap],
              ["collective", "Collectif", Building2],
              ["other", "Autre", CircleHelp],
            ] as const
          ).map(([value, title, logo]) => (
            <Card
              key={value}
              title={title}
              logo={logo}
              active={answers.heating === value}
              onClick={() => set("heating", value as Heating)}
            />
          ))}
        </div>
      ),
    },
    {
      title: "Comment chauffez-vous votre eau ?",
      valid: answers.waterHeating !== undefined,
      content: (
        <div className="app-power-simulation-cards" role="radiogroup">
          {(
            [
              ["gas", "Gaz", Flame],
              ["electric", "Ballon d'eau chaude électrique", Droplets],
              ["other", "Autre", CircleHelp],
            ] as const
          ).map(([value, title, logo]) => (
            <Card
              key={value}
              title={title}
              logo={logo}
              active={answers.waterHeating === value}
              onClick={() => set("waterHeating", value as WaterHeating)}
            />
          ))}
        </div>
      ),
    },
    {
      title: "Quelle est la surface de votre logement ?",
      valid: surface !== null,
      content: (
        <Input
          label="Surface habitable (m²)"
          type="number"
          size="m"
          logo={Ruler}
          min={SURFACE_MIN}
          max={SURFACE_MAX}
          placeholder="Ex : 75"
          name="surface"
          value={answers.surface}
          status={
            surface !== null
              ? "success"
              : surfaceTouched && answers.surface !== ""
                ? "error"
                : "info"
          }
          message={
            surfaceTouched && answers.surface !== "" && surface === null
              ? `Indiquez un nombre entier entre ${SURFACE_MIN} et ${SURFACE_MAX} m².`
              : "Surface habitable, hors garage et dépendances."
          }
          onChange={(event: ChangeEvent<HTMLInputElement>) => {
            setSurfaceTouched(true);
            set(
              "surface",
              event.target.value.replace(/[^\d]/g, "").slice(0, 4),
            );
          }}
        />
      ),
    },
    {
      title: "Combien de personnes occupent ce logement ?",
      valid: answers.occupants !== undefined,
      content: (
        <div className="app-power-simulation-options" role="radiogroup">
          {OCCUPANTS.map(({ value, label }) => (
            <Option
              key={value}
              selected={answers.occupants === value}
              onClick={() => set("occupants", value)}
            >
              {label}
            </Option>
          ))}
        </div>
      ),
    },
    {
      title: "Votre type de résidence ?",
      valid: answers.residence !== undefined,
      content: (
        <div className="app-power-simulation-cards" role="radiogroup">
          {(
            [
              ["main", "Principale", House],
              ["secondary", "Secondaire", TreePalm],
            ] as const
          ).map(([value, title, logo]) => (
            <Card
              key={value}
              title={title}
              logo={logo}
              active={answers.residence === value}
              onClick={() => set("residence", value as Residence)}
            />
          ))}
        </div>
      ),
    },
    {
      title: "Rechargez-vous un véhicule électrique à votre domicile ?",
      valid: answers.electricVehicle !== undefined,
      content: (
        <div className="app-power-simulation-cards" role="radiogroup">
          <Card
            title="Oui"
            logo={Car}
            active={answers.electricVehicle === true}
            onClick={() => set("electricVehicle", true)}
          />
          <Card
            title="Non"
            logo={CircleOff}
            active={answers.electricVehicle === false}
            onClick={() => set("electricVehicle", false)}
          />
        </div>
      ),
    },
    {
      title: "Vos équipements annexes",
      hint: "Facultatif : cochez ceux que vous utilisez.",
      valid: true,
      content: (
        <div className="app-power-simulation-options" role="group">
          {EXTRAS.map(({ value, label }) => (
            <Option
              key={value}
              multiple
              selected={answers.extras.includes(value)}
              onClick={() => toggleExtra(value)}
            >
              {label}
            </Option>
          ))}
        </div>
      ),
    },
  ];

  const isResult = step === steps.length;
  const current = steps[step];

  if (isResult && result) {
    return (
      <SimulationResult
        result={result}
        onRestart={() => setStep(0)}
        onChoose={() => onResult(result)}
      />
    );
  }

  return (
    <div className="app-power-simulation">
      <div className="app-power-simulation-progress">
        <span className="dyneff-p-xs">
          Question {step + 1} sur {steps.length}
        </span>
        <div
          className="app-power-simulation-progress__track"
          role="progressbar"
          aria-valuemin={1}
          aria-valuemax={steps.length}
          aria-valuenow={step + 1}
        >
          <div
            className="app-power-simulation-progress__bar"
            style={{ width: `${((step + 1) / steps.length) * 100}%` }}
          />
        </div>
      </div>

      {/* key : rejoue l'animation d'entrée à chaque question */}
      <div key={step} className="app-power-simulation-step">
        <h3 className="dyneff-h5">{current.title}</h3>
        {current.hint && (
          <p className="dyneff-p-xs app-power-simulation-step__hint">
            {current.hint}
          </p>
        )}
        <div className="app-power-simulation-step__content">
          {current.content}
        </div>
      </div>

      <div className="app-power-simulation-actions">
        {step > 0 && (
          <Button
            type="button"
            variant="ghost"
            size="m"
            label="Précédent"
            logo={ArrowLeft}
            onClick={() => setStep(step - 1)}
          />
        )}
        <Button
          type="button"
          size="m"
          label={step === steps.length - 1 ? "Voir ma puissance" : "Suivant"}
          logo={ArrowRight}
          logo_direction="right"
          // Dernière étape : toutes les réponses obligatoires doivent être valides
          disabled={!current.valid || (step === steps.length - 1 && !result)}
          onClick={() => setStep(step + 1)}
        />
      </div>
    </div>
  );
}
