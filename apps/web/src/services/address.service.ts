import "server-only";
import { http } from "./http";
import type { Address } from "@/component/addressSelect/address.types";

export async function searchAddresses(
  q: string,
  limit = 50,
): Promise<Address[]> {
  const { data } = await http.get<Address[]>("addresses", {
    params: { q, limit },
  });
  return data;
}
