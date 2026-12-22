"use client";

import { ComponentProps, Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Button from "@/component/button/button";

type StepSubmitProps = Omit<ComponentProps<typeof Button>, "onClick"> & {
  /** Page suivante du tunnel (parcours normal) */
  next: string;
  /**
   * Enregistre les données de la page, appelé avant la navigation. S'il
   * renvoie une promesse, la navigation attend sa fin. Renvoyer false reste
   * sur la page (information à compléter avant de continuer…).
   * `edit` : mode édition (?edit=true), retour à la signature ensuite.
   */
  onSave: (context: {
    edit: boolean;
  }) => void | boolean | Promise<void | boolean>;
};

const EDIT_LABEL = "Appliquer les modifications";
const EDIT_RETURN = "/signature";

function SubmitButton({
  edit,
  label,
  next,
  onSave,
  ...buttonProps
}: StepSubmitProps & { edit: boolean }) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);

  return (
    <Button
      {...buttonProps}
      label={edit ? EDIT_LABEL : label}
      disabled={buttonProps.disabled || saving}
      onClick={async () => {
        setSaving(true);
        try {
          if ((await onSave({ edit })) === false) return;
          // Mode édition : retour direct à la signature au lieu de l'étape suivante
          router.push(edit ? EDIT_RETURN : next);
        } finally {
          setSaving(false);
        }
      }}
    />
  );
}

function SubmitButtonFromUrl(props: StepSubmitProps) {
  // ?edit=true est ajouté par les liens « Modifier » de la page Signature
  const edit = useSearchParams().get("edit") === "true";
  return <SubmitButton {...props} edit={edit} />;
}

/**
 * Bouton de validation d'une étape du tunnel.
 * - parcours normal : `label`, puis navigation vers `next`
 * - mode édition (?edit=true) : « Appliquer les modifications », puis retour
 *   à la signature
 *
 * Avec cacheComponents, lire l'URL (useSearchParams) doit se faire sous un
 * <Suspense> : seul ce bouton attend l'URL, le reste de la page reste
 * prérendu. Le fallback (bouton du parcours normal) est remplacé dès
 * l'hydratation.
 */
export default function StepSubmit(props: StepSubmitProps) {
  return (
    <Suspense fallback={<SubmitButton {...props} edit={false} />}>
      <SubmitButtonFromUrl {...props} />
    </Suspense>
  );
}
