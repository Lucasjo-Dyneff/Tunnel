"use client";

import { ClipboardEvent, KeyboardEvent, useRef } from "react";
import "./otpInput.scss";

/**
 * Saisie d'un code à usage unique, une case par chiffre.
 * - un chiffre tapé passe à la case suivante
 * - Retour arrière sur une case vide revient à la précédente
 * - coller « 123456 » remplit toutes les cases
 *
 * Composant contrôlé : `value` est un tableau de `length` chaînes ("" = vide).
 */
export default function OtpInput({
  value,
  onChange,
  length = 6,
  disabled,
  label = "Code de vérification",
}: {
  value: string[];
  onChange: (value: string[]) => void;
  length?: number;
  disabled?: boolean;
  /** Nom accessible du groupe (lu par les lecteurs d'écran) */
  label?: string;
}) {
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  const focus = (index: number) =>
    refs.current[Math.max(0, Math.min(index, length - 1))]?.focus();

  const setDigit = (index: number, digit: string) => {
    const next = [...value];
    next[index] = digit;
    onChange(next);
  };

  const handleInput = (index: number, raw: string) => {
    // On garde le dernier chiffre tapé (la case peut déjà en contenir un)
    const digit = raw.replace(/\D/g, "").slice(-1);
    setDigit(index, digit);
    if (digit) focus(index + 1);
  };

  const handleKeyDown = (index: number, event: KeyboardEvent) => {
    if (event.key === "Backspace" && !value[index]) {
      event.preventDefault();
      setDigit(index - 1, "");
      focus(index - 1);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      focus(index - 1);
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      focus(index + 1);
    }
  };

  const handlePaste = (event: ClipboardEvent) => {
    const digits = event.clipboardData
      .getData("text")
      .replace(/\D/g, "")
      .slice(0, length);
    if (!digits) return;
    event.preventDefault();
    onChange(Array.from({ length }, (_, i) => digits[i] ?? ""));
    focus(digits.length);
  };

  return (
    <div className="extranet-otp" role="group" aria-label={label}>
      {Array.from({ length }, (_, index) => (
        <input
          key={index}
          ref={(el) => {
            refs.current[index] = el;
          }}
          className={`extranet-otp-digit${value[index] ? " extranet-otp-digit__filled" : ""}`}
          type="text"
          inputMode="numeric"
          // Permet aux mobiles de proposer le code reçu par SMS
          autoComplete={index === 0 ? "one-time-code" : "off"}
          maxLength={2}
          aria-label={`Chiffre ${index + 1} sur ${length}`}
          value={value[index] ?? ""}
          disabled={disabled}
          onChange={(event) => handleInput(index, event.target.value)}
          onKeyDown={(event) => handleKeyDown(index, event)}
          onPaste={handlePaste}
          onFocus={(event) => event.target.select()}
        />
      ))}
    </div>
  );
}
