"use client";

import { ChangeEvent } from "react";
import { Building2, CookingPot, Gauge, House, ShowerHead } from "lucide-react";
import Card from "@/component/card/card";
import Input from "@/component/input/input";
import "./gasUsageChoice.scss";

/**
 * Consommations annuelles type d'un particulier au gaz (kWh), reprises du
 * tunnel Symfony (GasEstimationType::ESTIMATE_CHOICES).
 */
export const GAS_USAGES = [
  {
    kwh: 660,
    title: "Cuisine uniquement",
    subtitle: "Gazinière ou plaque de cuisson",
    logo: CookingPot,
  },
  {
    kwh: 3100,
    title: "Cuisine et eau chaude",
    subtitle: "Avec un chauffe-eau au gaz",
    logo: ShowerHead,
  },
  {
    kwh: 17000,
    title: "Chauffage, moins de 200 m²",
    subtitle: "Avec ou sans cuisine et eau chaude",
    logo: House,
  },
  {
    kwh: 64300,
    title: "Chauffage, plus de 200 m²",
    subtitle: "Avec ou sans cuisine et eau chaude",
    logo: Building2,
  },
] as const;

const MAX_KWH = 1_000_000;

/**
 * Consommation de gaz annuelle : usage type, ou valeur exacte si le client
 * la connaît (facture). `value` vaut null tant que rien n'est choisi.
 */
export default function GasUsageChoice({
  value,
  onChange,
}: {
  value: number | null;
  onChange: (kwh: number | null) => void;
}) {
  const usage = GAS_USAGES.find((item) => item.kwh === value);
  // Valeur saisie : affichée seulement si elle ne correspond pas à un usage type
  const typed = value !== null && !usage ? String(value) : "";

  const handleTyped = (event: ChangeEvent<HTMLInputElement>) => {
    const digits = event.target.value.replace(/\D/g, "").slice(0, 7);
    const kwh = Number(digits);
    onChange(digits && kwh > 0 && kwh <= MAX_KWH ? kwh : null);
  };

  return (
    <div className="extranet-gasUsage">
      <div className="extranet-gasUsage-choices">
        {GAS_USAGES.map((item) => (
          <Card
            key={item.kwh}
            title={item.title}
            subtitle={item.subtitle}
            logo={item.logo}
            active={usage?.kwh === item.kwh}
            onClick={() => onChange(item.kwh)}
          />
        ))}
      </div>
      <Input
        label="Ou votre consommation annuelle, si vous la connaissez (kWh)"
        message="Indiquée sur votre dernière facture de régularisation."
        logo={Gauge}
        size="m"
        name="gasKwh"
        placeholder="Ex. : 12 000"
        status={typed ? "success" : "info"}
        value={typed}
        onChange={handleTyped}
      />
    </div>
  );
}
