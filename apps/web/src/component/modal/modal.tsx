"use client";

import {
  ReactNode,
  useEffect,
  useId,
  useRef,
  useSyncExternalStore,
} from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import "./modal.scss";

// Vrai seulement dans le navigateur : le portail vers <body> n'existe pas
// côté serveur (sans setState dans un effet, ni écart d'hydratation)
const noop = () => () => {};

/** Durée du fondu de fermeture, en ms (= $modal-duration dans modal.scss) */
const CLOSE_DURATION = 280;
const useIsClient = () =>
  useSyncExternalStore(
    noop,
    () => true,
    () => false,
  );

export default function Modal({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children?: ReactNode;
}) {
  const isClient = useIsClient();
  const titleId = useId();
  const closeRef = useRef<HTMLButtonElement>(null);
  // Rend à la page son défilement (différé à la fin du fondu de fermeture)
  const unlockRef = useRef<(() => void) | null>(null);
  const unlockTimer = useRef<number | null>(null);
  // Dernier onClose reçu : l'effet ci-dessous ne dépend que de `open`, il ne
  // se relance donc pas (ni ne reprend le focus) à chaque rendu du parent
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    if (!open) return;

    // Élément qui avait le focus (le bouton d'ouverture), rendu à la fermeture
    const previous = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onCloseRef.current();
    };
    document.addEventListener("keydown", onKeyDown);

    // Réouverture pendant le fondu de fermeture : on libère d'abord la page
    // pour repartir de ses styles d'origine (même tâche, aucun rendu visible)
    if (unlockTimer.current !== null) {
      window.clearTimeout(unlockTimer.current);
      unlockTimer.current = null;
      unlockRef.current?.();
    }

    // La page derrière ne défile plus tant que la modale est ouverte
    // On compense la largeur de la barre de défilement qui disparaît,
    // sinon tout le contenu se décale vers la droite
    const { overflow, paddingRight } = document.body.style;
    const scrollbar = window.innerWidth - document.documentElement.clientWidth;
    document.body.style.overflow = "hidden";
    if (scrollbar > 0) {
      const current = parseFloat(getComputedStyle(document.body).paddingRight);
      document.body.style.paddingRight = `${current + scrollbar}px`;
    }
    unlockRef.current = () => {
      document.body.style.overflow = overflow;
      document.body.style.paddingRight = paddingRight;
    };

    return () => {
      document.removeEventListener("keydown", onKeyDown);
      previous?.focus();
      // La barre de défilement ne revient qu'une fois le fondu terminé,
      // sinon la modale se recentre (et glisse) pendant qu'elle disparaît
      unlockTimer.current = window.setTimeout(() => {
        unlockTimer.current = null;
        unlockRef.current?.();
        unlockRef.current = null;
      }, CLOSE_DURATION);
    };
  }, [open]);

  if (!isClient) return null;

  return createPortal(
    <div
      className={`extranet-modal ${open ? "extranet-modal--open" : ""}`}
      inert={!open}
      aria-hidden={!open}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className="extranet-modal-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <div className="extranet-modal-header">
          <h2 id={titleId} className="dyneff-h4">
            {title}
          </h2>
          <button
            ref={closeRef}
            type="button"
            className="extranet-modal-close"
            aria-label="Fermer"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>
        <div className="extranet-modal-body">{children}</div>
      </div>
    </div>,
    document.body,
  );
}
