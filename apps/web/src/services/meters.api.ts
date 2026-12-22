import "server-only";
import type { MeterLookupRequest, MeterLookupResponse } from "@tunnel/shared";
import { apiClient } from "@/lib/clientApi";

/**
 * Appels à l'API Nest pour les compteurs (serveur uniquement).
 * Depuis un composant client : src/requests/backend.ts
 * (Route Handler /api/meters/lookup).
 */
export const metersApi = {
  // Appel synchrone au distributeur via Energycom : délai plus long
  lookup: (body: MeterLookupRequest) =>
    apiClient
      .post<MeterLookupResponse>("/meters/lookup", body, { timeout: 40_000 })
      .then((res) => res.data),
};
