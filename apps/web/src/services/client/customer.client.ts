import { clientHttp } from "./http";
import type { Address } from "@/component/addressSelect/address.types";
import type { CustomerByAddressResult } from "../types/customer.types";

export async function getCustomerByAddr(
  address: string,
): Promise<CustomerByAddressResult> {
  const { data } = await clientHttp.get<CustomerByAddressResult>(
    "customers/by-address",
    {
      params: { address },
      timeout: 30_000,
      validateStatus: (status) => status === 200 || status === 404,
    },
  );
  return data;
}

// Durée du cache côté API (5 min), avec une marge
const PREFETCH_TTL_MS = 4 * 60 * 1000;
// Zone (code postal + ville) → instant du dernier préchargement
const prefetched = new Map<string, number>();

/**
 * Précharge côté API les clients des zones des premières suggestions
 * d'adresse : au choix de l'adresse, getCustomerByAddr répond sans attendre
 * Dyneff. Sans effet sur l'interface, même en cas d'échec.
 */
export function prefetchCustomers(addresses: Address[]): void {
  for (const { postcode, city } of addresses.slice(0, 3)) {
    const key = `${postcode}|${city}`;
    const at = prefetched.get(key);
    if (!postcode || (at && Date.now() - at < PREFETCH_TTL_MS)) continue;
    prefetched.set(key, Date.now());
    clientHttp
      .post("customers/prefetch", { postcode, city })
      .catch(() => prefetched.delete(key));
  }
}
