"use client";

import { ComponentProps, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Button from "@/component/button/button";

type StepSubmitProps = Omit<ComponentProps<typeof Button>, "onClick"> & {
  /** Page suivante du tunnel (parcours normal) */
  next: string;
  /** Enregistre les données de la page, appelé avant la navigation */
  onSave: () => void;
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

  return (
    <Button
      {...buttonProps}
      label={edit ? EDIT_LABEL : label}
      onClick={() => {
        onSave();
        // Mode édition : retour direct à la signature au lieu de l'étape suivante
        router.push(edit ? EDIT_RETURN : next);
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
