import "server-only";
import { http } from "./http";
import type { CustomerByAddressResult } from "./types/customer.types";

export async function getCustomerByAddr(
  address: string,
): Promise<CustomerByAddressResult> {
  const { data } = await http.get<CustomerByAddressResult>(
    "customers/by-address",
    {
      params: { address },
      timeout: 30_000,
      // 404 = aucun client : réponse attendue { success: false, message }
      validateStatus: (status) => status === 200 || status === 404,
    },
  );
  return data;
}

/** Demande à l'API de mettre en cache les clients d'un code postal et d'une ville */
export async function prefetchCustomers(
  postcode: string,
  city: string,
): Promise<void> {
  await http.post("customers/prefetch", { postcode, city });
}
