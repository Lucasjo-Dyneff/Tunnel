"use client";

import {
  createContext,
  Fragment,
  useContext,
  useEffect,
  useState,
} from "react";
import type {
  MeterDetailsDto,
  OfferEnergy,
  SimulateOffersResponse,
} from "@tunnel/shared";
import type { Address } from "@/component/addressSelect/address.types";

/** Offre retenue pour une énergie (prix issus de la simulation Haugazel) */
export type SelectedOffer = {
  id: string;
  name: string;
  haugazelCode: string;
  monthlyTtc: number;
  yearlyTtc: number;
};

/** Contrat en cours de signature : adresse de l'iframe Calinda et n°s utiles */
export type SigningSession = {
  energy: OfferEnergy;
  contractNumber: string;
  calindaContractId: string;
  signatureUrl: string;
};

/** Avancement de la signature, partagé entre /signature et /signature/contrat */
export type SignatureState = {
  /** Contrat à signer à l'écran ; null si aucune signature n'est ouverte */
  session: SigningSession | null;
  /** Nombre de contrats déjà signés (un par énergie) */
  signedCount: number;
  /** Dernier résultat, affiché au retour sur /signature */
  outcome: "done" | "refused" | "error" | null;
  message: string | null;
};

export type PersistentData = {
  signature: SignatureState;
  /** Civilité du titulaire (codes Haugazel : MO monsieur, MA madame) */
  gender: "MO" | "MA" | null;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  /** BIC du compte (8 ou 11 caractères), exigé par le mandat SEPA */
  bic: string;
  iban_fr: string;
  iban_last: string;
  address: Address | null;
  withholding: "5" | "15" | null;
  energy: "electricity" | "gas" | "dual" | null;
  situation: "change" | "movedIn" | null;
  consumption: "address" | "meter" | null;
  /** Offres choisies, une par énergie souscrite */
  offers: {
    electricity: SelectedOffer | null;
    gas: SelectedOffer | null;
  };
  /** Token du partenaire (?partner= dans l'URL d'arrivée) */
  partnerToken: string | null;
  /** Consommation de gaz annuelle déclarée (kWh), sans n° de PCE */
  gasKwh: number | null;
  billing_address: Address | null;
  start_contract: string;
  iban: string;
  firstName_holder: string;
  lastName_holder: string;
  pdl: string;
  pce: string;
  power: number | null;
  tariffOption: "base" | "hphc" | null;
  /**
   * Données des compteurs lues chez le distributeur (Energycom) à la
   * validation de la page logement, changement de fournisseur uniquement
   */
  meters: {
    electricity: MeterDetailsDto | null;
    gas: MeterDetailsDto | null;
  };
  /**
   * Offres calculées au clic sur « Voir mon prix » (page logement), reprises
   * par la page des offres sans nouveau calcul. `key` : demandes envoyées,
   * pour vérifier qu'elles correspondent toujours aux réponses du client.
   * null par énergie : calcul impossible (la page des offres propose de
   * réessayer).
   */
  offerResults: {
    key: string;
    results: Partial<Record<OfferEnergy, SimulateOffersResponse | null>>;
  } | null;
};

const empty: PersistentData = {
  signature: { session: null, signedCount: 0, outcome: null, message: null },
  gender: null,
  firstName: "",
  lastName: "",
  email: "",
  phone: "",
  bic: "",
  iban_fr: "",
  iban_last: "",
  address: null,
  withholding: null,
  energy: null,
  situation: null,
  consumption: null,
  offers: { electricity: null, gas: null },
  partnerToken: null,
  gasKwh: null,
  billing_address: null,
  start_contract: "",
  iban: "",
  pdl: "",
  pce: "",
  power: null,
  tariffOption: null,
  meters: { electricity: null, gas: null },
  offerResults: null,
  firstName_holder: "",
  lastName_holder: "",
};

const DataContext = createContext<{
  data: PersistentData;
  update: (patch: Partial<PersistentData>) => void;
} | null>(null);

export function PersistentProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [data, setData] = useState<PersistentData>(empty);
  // false tant que la sauvegarde n'est pas lue (premier rendu, serveur compris)
  const [loaded, setLoaded] = useState(false);

  // sessionStorage n'existe que dans le navigateur : lu après le premier rendu
  useEffect(() => {
    const saved = sessionStorage.getItem("persistent");
    if (saved) setData({ ...empty, ...JSON.parse(saved) });
    setLoaded(true);
  }, []);

  const update = (patch: Partial<PersistentData>) =>
    setData((prev) => {
      const next = { ...prev, ...patch };
      sessionStorage.setItem("persistent", JSON.stringify(next));
      return next;
    });

  return (
    <DataContext.Provider value={{ data, update }}>
      {/* Les pages font useState(data.xxx) : la valeur initiale n'est lue qu'au
          montage, donc avec les données vides du premier rendu. Changer la key
          une fois la sauvegarde chargée remonte les pages (une seule fois, au
          chargement de l'app) et leurs useState repartent des bonnes valeurs. */}
      <Fragment key={loaded ? "loaded" : "loading"}>{children}</Fragment>
    </DataContext.Provider>
  );
}

export function usePersistentData() {
  const ctx = useContext(DataContext);
  if (!ctx)
    throw new Error(
      "usePersistentData doit être utilisé dans <UsePersistentDataProvider>",
    );
  return ctx;
}
