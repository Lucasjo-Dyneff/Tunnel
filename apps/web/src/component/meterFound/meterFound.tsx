import type { MeterState, MeterSummaryDto } from "@tunnel/shared";
import { Check } from "lucide-react";
import "./meterFound.scss";

/** N° masqué : « •••• •••• 7447 » (4 derniers chiffres) */
const maskNumber = (meterNumber: string) =>
  `•••• •••• ${meterNumber.replace(/\D/g, "").slice(-4)}`;

/** Type de compteur donné par le distributeur */
function meterLabel(meter: MeterSummaryDto) {
  switch (meter.meterType) {
    case "smart":
      return meter.energy === "electricity" ? "Linky" : "Gazpar";
    case "electronic":
      return "Électronique";
    case "mechanical":
      return "Mécanique";
    default:
      // Type non précisé par le distributeur
      return meter.energy === "electricity"
        ? "Compteur électricité"
        : "Compteur gaz";
  }
}

/** État du point de livraison chez le distributeur */
const STATE_LABEL: Record<MeterState, string> = {
  in_service: "En service",
  active: "Actif",
  inactive: "Inactif",
  cut: "Coupé",
  never_activated: "Jamais activé",
  out_of_service: "Hors service",
  under_construction: "En construction",
};

const stateLabel = (meter: MeterSummaryDto) =>
  meter.state ? STATE_LABEL[meter.state] : "Non précisé";

/** « 6 kVA · Heures creuses » ; sans puissance ni option : « - · Tarif unique » */
function powerLabel(meter: MeterSummaryDto) {
  const power = meter.power ? `${meter.power} kVA` : "-";
  const option =
    meter.option === "BASE"
      ? "Base"
      : meter.option === "HPHC"
        ? "Heures creuses"
        : "Tarif unique";
  return `${power} · ${option}`;
}

/**
 * Récapitulatif d'un compteur retrouvé chez le distributeur (changement de
 * fournisseur), affiché sous le nom et le prénom.
 */
export default function MeterFound({
  meter,
  onReject,
}: {
  meter: MeterSummaryDto;
  /** « Ce n'est pas mon logement » */
  onReject: () => void;
}) {
  const electricity = meter.energy === "electricity";
  // Colonne de gauche : compteur puis puissance / option ; à droite : n° et
  // état (une seule colonne sur mobile, dans cet ordre)
  const rows: [string, string][] = [
    ["Compteur", meterLabel(meter)],
    ["Puissance / option", powerLabel(meter)],
    [electricity ? "N° PDL" : "N° PCE", maskNumber(meter.meterNumber)],
    ["État", stateLabel(meter)],
  ];

  return (
    <section className="extranet-meterFound" aria-live="polite">
      <h3 className="extranet-meterFound-title">
        <span className="extranet-meterFound-title__icon" aria-hidden>
          <Check size={14} strokeWidth={3} />
        </span>
        {electricity ? "Compteur électrique trouvé" : "Compteur gaz trouvé"}
      </h3>

      <dl className="extranet-meterFound-list">
        {rows.map(([label, value]) => (
          <div key={label} className="extranet-meterFound-row">
            <dt className="extranet-meterFound-row__label">{label}</dt>
            <dd className="extranet-meterFound-row__value">{value}</dd>
          </div>
        ))}
      </dl>

      <button
        type="button"
        className="extranet-meterFound-reject"
        onClick={onReject}
      >
        Ce n&apos;est pas mon logement
      </button>
    </section>
  );
}
