import { Zap } from "lucide-react";
import "./offersLoading.scss";

export default function OffersLoading({
  checksMeters,
}: {
  checksMeters: boolean;
}) {
  return (
    <div className="app-offers-loading" role="status" aria-live="polite">
      <div className="app-offers-loading-spinner" aria-hidden>
        <span className="app-offers-loading-spinner__ring" />
        <Zap className="app-offers-loading-spinner__icon" size={22} />
      </div>
      <p className="dyneff-subtitle-m app-offers-loading__title">
        Nous calculons vos prix…
      </p>
      <p className="dyneff-p-xs app-offers-loading__text">
        {checksMeters
          ? "Lecture des données de votre compteur et calcul de chaque offre. Cela peut prendre quelques secondes."
          : "Calcul de chaque offre selon votre logement. Cela peut prendre quelques secondes."}
      </p>
      <div className="app-offers-loading-bar" aria-hidden>
        <span className="app-offers-loading-bar__fill" />
      </div>
    </div>
  );
}
