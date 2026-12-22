import "server-only";
import type {
  SimulateOffersRequest,
  SimulateOffersResponse,
} from "@tunnel/shared";
import { apiClient } from "@/lib/clientApi";

/**
 * Appels à l'API Nest pour les offres (serveur uniquement).
 * Depuis un composant client : `simulateOffers` de src/requests/backend.ts
 * (Route Handler /api/offers/simulate).
 */
export const offersApi = {
  // Lecture du compteur (Energycom) puis une simulation Haugazel par offre :
  // délai plus long que la valeur par défaut de apiClient
  simulate: (body: SimulateOffersRequest) =>
    apiClient
      .post<SimulateOffersResponse>("/offers/simulate", body, {
        timeout: 60_000,
      })
      .then((res) => res.data),
};
