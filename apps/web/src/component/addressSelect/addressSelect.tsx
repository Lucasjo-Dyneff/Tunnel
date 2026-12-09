"use client";

import { KeyboardEvent, useEffect, useId, useState } from "react";
import { Check, CircleAlert, Info, Loader2, MapPin } from "lucide-react";
import type { Address } from "./address.types";
import "../input/input.scss";
import "./addressSelect.scss";

const MIN_CHARS = 3;
const DEBOUNCE_MS = 250;

/** Résultat d'une recherche, rattaché à la saisie qui l'a produit */
type Search = {
  query: string;
  results: Address[];
  /** Message d'erreur à afficher sous le champ (null si la recherche a réussi) */
  error: string | null;
};

/**
 * Champ d'adresse avec autocomplétion (adresses de France).
 * La recherche passe par /api/addresses → API Nest → Base Adresse Nationale.
 *
 * Composant contrôlé : le parent garde l'adresse choisie (`value`) et la
 * reçoit via `onChange` (null tant qu'aucune adresse n'est sélectionnée).
 */
export default function AddressSelect({
  label,
  value,
  onChange,
  placeholder,
  size = "m",
  message,
  required,
  onSuggestions,
  error: externalError,
}: {
  /** Erreur imposée par le parent (ex : aucun client à cette adresse) */
  error?: string | null;
  label: string;
  value: Address | null;
  onChange: (address: Address | null) => void;
  /** Suggestions affichées (et adresse survolée), avant tout choix */
  onSuggestions?: (addresses: Address[]) => void;
  placeholder?: string;
  size?: "s" | "m" | "l" | "xl";
  message?: string;
  required?: boolean;
}) {
  const id = useId();
  const listId = `${id}-list`;

  const [query, setQuery] = useState(value?.label ?? "");
  const [search, setSearch] = useState<Search | null>(null);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  // Adresse choisie sans numéro de voie : refusée tant qu'il n'est pas ajouté
  const [missingNumber, setMissingNumber] = useState(false);

  const q = query.trim();
  // On ne cherche que si l'adresse n'est pas encore choisie et assez longue
  const searchable = !value && q.length >= MIN_CHARS;

  // Valeurs dérivées : rien à stocker ni à remettre à zéro dans l'effet
  const current = searchable && search?.query === q ? search : null;
  const results = current?.results ?? [];
  const error = current?.error ?? null;
  const failed = error !== null;
  const loading = searchable && !current;

  // Recherche après un court délai sans frappe ; la requête précédente est annulée
  useEffect(() => {
    if (!searchable) return;

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(
          `/api/addresses?${new URLSearchParams({ q })}`,
          { signal: controller.signal },
        );
        if (response.status === 429) {
          // Trop de recherches : limite anti-abus atteinte
          setSearch({
            query: q,
            results: [],
            error: "Trop de recherches, patientez quelques secondes.",
          });
        } else if (!response.ok) {
          throw new Error(String(response.status));
        } else {
          const results: Address[] = await response.json();
          setSearch({ query: q, results, error: null });
          onSuggestions?.(results);
        }
      } catch (err) {
        if ((err as Error).name === "AbortError") return;
        setSearch({
          query: q,
          results: [],
          error: "Recherche indisponible pour le moment, réessayez.",
        });
      }
      setActiveIndex(-1);
    }, DEBOUNCE_MS);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
    // onSuggestions volontairement absent : une fonction recréée à chaque
    // rendu du parent relancerait la recherche
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, searchable]);

  const select = (address: Address) => {
    setOpen(false);

    // Voie sans numéro (« Rue des Oliviers ») : on garde la voie dans le champ
    // pour que l'utilisateur n'ait plus qu'à taper le numéro devant
    if (!address.housenumber) {
      setQuery(`${address.street} ${address.postcode} ${address.city}`);
      setMissingNumber(true);
      onChange(null);
      return;
    }

    setQuery(address.label);
    setMissingNumber(false);
    onChange(address);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (!open || results.length === 0) return;

    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((i) => (i + 1) % results.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((i) => (i <= 0 ? results.length - 1 : i - 1));
    } else if (event.key === "Enter" && activeIndex >= 0) {
      event.preventDefault();
      select(results[activeIndex]);
    } else if (event.key === "Escape") {
      setOpen(false);
    }
  };

  const numberError = missingNumber
    ? "Indiquez le numéro de la voie, ex : 12 rue des Oliviers."
    : null;
  const status =
    failed || numberError || externalError
      ? "error"
      : value
        ? "success"
        : "info";
  const hint = error ?? numberError ?? externalError ?? message;
  const showList = open && searchable;

  return (
    <div className="extranet-input extranet-address">
      <label htmlFor={id} className="extranet-input-label">
        {label}
        {required && <span className="extranet-input-label__required">*</span>}
      </label>

      <div className={`extranet-input-wrapper extranet-input-wrapper-${size}`}>
        <input
          id={id}
          type="text"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={showList}
          aria-controls={listId}
          aria-activedescendant={
            activeIndex >= 0 ? `${listId}-${activeIndex}` : undefined
          }
          // Désactive les suggestions du navigateur (adresses enregistrées,
          // historique) qui recouvriraient notre liste :
          // - Chrome ignore "off" sur les champs qu'il reconnaît comme une
          //   adresse, mais n'auto-remplit pas un jeton qu'il ne connaît pas
          // - name neutre : ne contient pas « address », que Chrome repère
          autoComplete="dyneff-address-search"
          name={`search-${id}`}
          // Gestionnaires de mots de passe (1Password, LastPass, Bitwarden)
          data-1p-ignore
          data-lpignore="true"
          data-bwignore
          data-form-type="other"
          spellCheck={false}
          required={required}
          value={query}
          placeholder={placeholder}
          onChange={(event) => {
            setQuery(event.target.value);
            setOpen(true);
            setActiveIndex(-1);
            setMissingNumber(false);
            // L'adresse est modifiée à la main : plus de sélection valide
            if (value) onChange(null);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onKeyDown={handleKeyDown}
          className={`extranet-input-wrapper-field extranet-input-wrapper-field-${status} extranet-input-wrapper-field-padding-${size} extranet-input-wrapper-field-${size}`}
        />

        {status === "success" && (
          // Même zone droite que <Input> : pastille centrée verticalement
          <div className="extranet-input-end" aria-hidden>
            <span className="extranet-input-logSuccess">
              <Check size="72%" />
            </span>
          </div>
        )}

        {loading && (
          <span className="extranet-address-loader" aria-hidden>
            <Loader2 size={18} />
          </span>
        )}

        <div className={`extranet-input-logo extranet-input-logo-${size}`}>
          <MapPin size={size === "s" ? 18 : size === "xl" ? 24 : 20} />
        </div>

        {showList && (
          <ul id={listId} role="listbox" className="extranet-address-list">
            {results.map((address, index) => (
              <li
                key={address.id}
                id={`${listId}-${index}`}
                role="option"
                aria-selected={index === activeIndex}
                className={`extranet-address-option${index === activeIndex ? " extranet-address-option__active" : ""}`}
                // mousedown (et pas click) : se déclenche avant le blur du champ
                onMouseDown={(event) => {
                  event.preventDefault();
                  select(address);
                }}
                onMouseEnter={() => {
                  setActiveIndex(index);
                  onSuggestions?.([address]);
                }}
              >
                <MapPin size={16} className="extranet-address-option__icon" />
                <span className="extranet-address-option__text">
                  <span className="extranet-address-option__street">
                    {address.street}
                  </span>
                  <span className="extranet-address-option__city">
                    {address.postcode} {address.city}
                    {!address.housenumber && (
                      <span className="extranet-address-option__missing">
                        {" "}· numéro à préciser
                      </span>
                    )}
                  </span>
                </span>
              </li>
            ))}

            {loading && results.length === 0 && (
              <li className="extranet-address-empty">Recherche…</li>
            )}

            {!loading && !failed && results.length === 0 && (
              <li className="extranet-address-empty">Aucune adresse trouvée</li>
            )}

            {/* Une même rue existe dans des centaines de communes : seules les
                plus pertinentes sont listées, d'où l'astuce pour affiner */}
            {results.length > 0 && (
              <li className="extranet-address-hint" aria-hidden>
                Votre ville n&apos;apparaît pas ? Ajoutez le code postal ou la
                commune.
              </li>
            )}
          </ul>
        )}
      </div>

      {hint && (
        <p
          className={`extranet-input-message extranet-input-message-${status} extranet-input-message-${size}`}
        >
          {status === "error" ? <CircleAlert size="1em" /> : <Info size="1em" />}
          {hint}
        </p>
      )}
    </div>
  );
}
