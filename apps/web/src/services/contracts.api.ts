import "server-only";
import type {
  CompleteSignatureRequest,
  CreateSignatureSessionRequest,
  CreateSignatureSessionResponse,
} from "@tunnel/shared";
import { apiClient } from "@/lib/clientApi";

/**
 * Appels à l'API Nest pour le contrat et sa signature (serveur uniquement).
 * Depuis un composant client : `createSignatureSession` et
 * `completeSignature` de src/requests/backend.ts.
 */
export const contractsApi = {
  // Client et contrat Haugazel, documents, puis contrat Calinda : une dizaine
  // d'appels à la suite, bien plus long que le délai par défaut de apiClient
  createSignatureSession: (body: CreateSignatureSessionRequest) =>
    apiClient
      .post<CreateSignatureSessionResponse>(
        "/contracts/signature-session",
        body,
        { timeout: 120_000 },
      )
      .then((res) => res.data),

  completeSignature: (body: CompleteSignatureRequest) =>
    apiClient
      .post("/contracts/signature-result", body, { timeout: 30_000 })
      .then(() => undefined),
};
