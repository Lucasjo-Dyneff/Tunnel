import { Zap } from "lucide-react";
import "./offersLoading.scss";

/**
 * Rond de chargement des modales d'attente. Par défaut : calcul des prix ;
 * `title` et `text` servent aux autres attentes (création du contrat…).
 */
export default function OffersLoading({
  checksMeters = false,
  title = "Nous calculons vos prix…",
  text,
}: {
  checksMeters?: boolean;
  title?: string;
  text?: string;
}) {
  return (
    <div className="app-offers-loading" role="status" aria-live="polite">
      <div className="app-offers-loading-spinner" aria-hidden>
        <span className="app-offers-loading-spinner__ring" />
        <Zap className="app-offers-loading-spinner__icon" size={30} />
      </div>
      <p className="dyneff-subtitle-m app-offers-loading__title">{title}</p>
      <p className="dyneff-p-xs app-offers-loading__text">
        {text ??
          (checksMeters
            ? "Lecture des données de votre compteur et calcul de chaque offre. Cela peut prendre quelques secondes."
            : "Calcul de chaque offre selon votre logement. Cela peut prendre quelques secondes.")}
      </p>
    </div>
  );
}
