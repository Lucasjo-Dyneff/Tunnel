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
/**
 * Blocage du défilement de la page, partagé par toutes les modales : la page
 * est bloquée à l'ouverture de la première et libérée à la fermeture de la
 * dernière. Sans ce compteur, une modale ouverte pendant qu'une autre se
 * ferme mémorisait la page déjà bloquée comme « état d'origine » et la
 * laissait bloquée (plus de barre de défilement).
 */
let scrollLocks = 0;
let savedBodyStyle = { overflow: "", paddingRight: "" };

function lockScroll() {
  if (scrollLocks++ > 0) return;
  const { overflow, paddingRight } = document.body.style;
  savedBodyStyle = { overflow, paddingRight };
  // On compense la largeur de la barre de défilement qui disparaît, sinon
  // tout le contenu se décale vers la droite
  const scrollbar = window.innerWidth - document.documentElement.clientWidth;
  document.body.style.overflow = "hidden";
  if (scrollbar > 0) {
    const current = parseFloat(getComputedStyle(document.body).paddingRight);
    document.body.style.paddingRight = `${current + scrollbar}px`;
  }
}

function unlockScroll() {
  if (scrollLocks === 0 || --scrollLocks > 0) return;
  document.body.style.overflow = savedBodyStyle.overflow;
  document.body.style.paddingRight = savedBodyStyle.paddingRight;
}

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
  dismissible = true,
  square = false,
}: {
  open: boolean;
  /** Non appelé si la modale n'est pas fermable */
  onClose?: () => void;
  title: string;
  children?: ReactNode;
  /**
   * false : ni croix, ni Échap, ni clic sur le fond (chargement en cours…).
   * La modale se ferme seulement quand le parent passe `open` à false.
   */
  dismissible?: boolean;
  /** Boîte carrée, contenu centré (modale de chargement) */
  square?: boolean;
}) {
  const isClient = useIsClient();
  const titleId = useId();
  const closeRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const close = () => {
    if (dismissible) onClose?.();
  };
  // Libération du défilement, différée à la fin du fondu de fermeture
  const unlockTimer = useRef<number | null>(null);
  // Dernier onClose reçu : l'effet ci-dessous ne dépend que de `open`, il ne
  // se relance donc pas (ni ne reprend le focus) à chaque rendu du parent
  const onCloseRef = useRef(close);
  useEffect(() => {
    onCloseRef.current = close;
  });

  useEffect(() => {
    if (!open) return;

    // Élément qui avait le focus (le bouton d'ouverture), rendu à la fermeture
    const previous = document.activeElement as HTMLElement | null;
    // Focus sur la croix, ou sur la boîte elle-même si elle n'est pas fermable
    (closeRef.current ?? dialogRef.current)?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onCloseRef.current();
    };
    document.addEventListener("keydown", onKeyDown);

    // La page derrière ne défile plus tant que la modale est ouverte.
    // Réouverture pendant le fondu de fermeture : la page est encore bloquée
    // par cette modale, on annule simplement sa libération.
    if (unlockTimer.current !== null) {
      window.clearTimeout(unlockTimer.current);
      unlockTimer.current = null;
    } else {
      lockScroll();
    }

    return () => {
      document.removeEventListener("keydown", onKeyDown);
      previous?.focus();
      // La barre de défilement ne revient qu'une fois le fondu terminé,
      // sinon la modale se recentre (et glisse) pendant qu'elle disparaît
      unlockTimer.current = window.setTimeout(() => {
        unlockTimer.current = null;
        unlockScroll();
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
        if (event.target === event.currentTarget) close();
      }}
    >
      <div
        ref={dialogRef}
        className={`extranet-modal-dialog ${square ? "extranet-modal-dialog--square" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
      >
        <div className="extranet-modal-header">
          <h2 id={titleId} className="dyneff-h4">
            {title}
          </h2>
          {dismissible && (
            <button
              ref={closeRef}
              type="button"
              className="extranet-modal-close"
              aria-label="Fermer"
              onClick={close}
            >
              <X size={18} />
            </button>
          )}
        </div>
        <div className="extranet-modal-body">{children}</div>
      </div>
    </div>,
    document.body,
  );
}
