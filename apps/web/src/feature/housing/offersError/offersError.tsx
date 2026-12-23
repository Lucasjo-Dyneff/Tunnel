import { X } from "lucide-react";
import "./offersError.scss";

/** Contenu de la modale d'erreur : rond rouge barré d'une croix, titre, texte */
export default function OffersError({
  title,
  text,
  children,
}: {
  title: string;
  text: string;
  /** Actions sous le texte (bouton « Fermer »…) */
  children?: React.ReactNode;
}) {
  return (
    <div className="app-offers-error" role="alert">
      <div className="app-offers-error-badge" aria-hidden>
        <span className="app-offers-error-badge__halo" />
        <X className="app-offers-error-badge__icon" size={34} strokeWidth={3} />
      </div>
      <p className="dyneff-subtitle-m app-offers-error__title">{title}</p>
      <p className="dyneff-p-xs app-offers-error__text">{text}</p>
      {children}
    </div>
  );
}
