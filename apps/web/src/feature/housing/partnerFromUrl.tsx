"use client";

import { Suspense, useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { usePersistentData } from "@/provider/persistentData";

function PartnerToken() {
  const token = useSearchParams().get("partner")?.trim();
  const { data, update } = usePersistentData();

  useEffect(() => {
    // Lien partenaire (?partner=token) : ses offres remplacent celles du
    // partenaire par défaut pour toute la souscription
    if (token && token !== data.partnerToken) update({ partnerToken: token });
  }, [token, data.partnerToken, update]);

  return null;
}

/**
 * Retient le partenaire de l'URL d'arrivée. Sans ?partner=, le partenaire
 * déjà retenu est gardé ; à défaut, l'API applique le partenaire par défaut.
 *
 * Avec cacheComponents, lire l'URL (useSearchParams) doit se faire sous un
 * <Suspense> : seul ce composant attend l'URL.
 */
export default function PartnerFromUrl() {
  return (
    <Suspense fallback={null}>
      <PartnerToken />
    </Suspense>
  );
}
