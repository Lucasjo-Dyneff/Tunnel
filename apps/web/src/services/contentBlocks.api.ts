import "server-only";
import type { ContentBlockDto } from "@tunnel/shared";
import { apiClient, segment } from "@/lib/clientApi";

/**
 * Appels à l'API Nest pour les blocs de contenu (serveur uniquement).
 * Depuis un composant client : `getContentBlock` de src/requests/backend.ts
 * (Route Handler /api/content-blocks/:reference).
 */
export const contentBlocksApi = {
  get: (reference: string) =>
    apiClient
      .get<ContentBlockDto>(`/content-blocks/${segment(reference)}`)
      .then((res) => res.data),
};
