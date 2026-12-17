import "server-only";
import type { ContentBlockDto } from "@tunnel/shared";
import { apiClient, segment } from "@/lib/clientApi";

/**
 * Appels à l'API Nest pour les blocs de contenu (serveur uniquement).
 * Depuis un composant client, passer par la Server Action
 * `getContentBlock` (src/actions/contentBlocks.actions.ts).
 */
export const contentBlocksApi = {
  get: (reference: string) =>
    apiClient
      .get<ContentBlockDto>(`/content-blocks/${segment(reference)}`)
      .then((res) => res.data),
};
