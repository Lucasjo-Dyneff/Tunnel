"use client";

import { createContext, useContext, useEffect, useState } from "react";

type PersistentData = {
  firstName: string;
  lastName: string;
};

const empty: PersistentData = { firstName: "", lastName: "" };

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

  useEffect(() => {
    const saved = sessionStorage.getItem("persistent");
    if (saved) setData(JSON.parse(saved));
  }, []);

  const update = (patch: Partial<PersistentData>) =>
    setData((prev) => {
      const next = { ...prev, ...patch };
      sessionStorage.setItem("persistent", JSON.stringify(next));
      return next;
    });

  return (
    <DataContext.Provider value={{ data, update }}>
      {children}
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
