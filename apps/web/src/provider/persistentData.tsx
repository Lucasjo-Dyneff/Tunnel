"use client";

import {
  createContext,
  Fragment,
  useContext,
  useEffect,
  useState,
} from "react";
import type { Address } from "@/component/addressSelect/address.types";
import { CustomerByAddressResult } from "@/services/types/customer.types";

type PersistentData = {
  firstName: string;
  lastName: string;
  email: string;
  customer: CustomerByAddressResult | null;
  phone: string;
  iban_fr: string;
  iban_last: string;
  address: Address | null;
  withholding: "5" | "15" | null;
  energy: "electricity" | "gas" | "dual" | null;
  situation: "change" | "movedIn" | null;
  consumption: "address" | "meter" | null;
  offer: {
    id: string;
    title: string;
    subtitle: string;
    monthlyPrice: string;
    yearlyPrice: string;
    info: string;
  };
  billing_address: Address | null;
  start_contract: string;
  iban: string;
  firstName_holder: string;
  lastName_holder: string;
  pdl: string;
};

const empty: PersistentData = {
  firstName: "",
  lastName: "",
  email: "",
  customer: null,
  phone: "",
  iban_fr: "",
  iban_last: "",
  address: null,
  withholding: null,
  energy: null,
  situation: null,
  consumption: null,
  offer: {
    id: "",
    title: "",
    subtitle: "",
    monthlyPrice: "",
    yearlyPrice: "",
    info: "",
  },
  billing_address: null,
  start_contract: "",
  iban: "",
  pdl: "",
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
