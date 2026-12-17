import "server-only";
import axios, { type AxiosError } from "axios";

/**
 * Instance axios vers l'API NestJS. Les objets par ressource (usersApi,
 * contentBlocksApi…) l'utilisent pour leurs appels.
 *
 * Sécurité :
 * - Côté serveur uniquement (`server-only`) : l'importer dans un composant
 *   client fait échouer le build. Le navigateur n'appelle jamais Nest : il
 *   passe par un Server Component, une Server Action ou une route /api de Next.
 * - API_URL n'a pas de préfixe NEXT_PUBLIC_ : l'adresse de Nest n'est jamais
 *   envoyée au navigateur.
 * - Délai maximal, pas de redirection suivie, taille de réponse plafonnée.
 * - Erreurs converties en ApiError (méthode, chemin, statut) : l'erreur axios
 *   d'origine contient la config et les en-têtes, à ne jamais exposer.
 * - Les segments d'URL dynamiques passent par `segment()` (ou
 *   encodeURIComponent) : un id ne peut pas changer la route appelée.
 */
export const apiClient = axios.create({
  headers: { Accept: "application/json", "Content-Type": "application/json" },
  timeout: 10_000,
  maxRedirects: 0,
  maxContentLength: 5 * 1024 * 1024,
});

// URL lue à chaque requête (pas à l'import) : une variable manquante fait
// échouer l'appel avec un message clair, sans casser le build
apiClient.interceptors.request.use((config) => {
  const url = process.env.API_URL;
  if (!url) throw new Error("API_URL manquant (voir apps/web/.env.example).");
  config.baseURL = url;
  return config;
});

/** Erreur d'appel à l'API Nest : `status` vaut 0 si elle n'a pas répondu */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly method: string,
    readonly path: string,
  ) {
    super(`API ${status || "injoignable"} sur ${method} ${path}`);
    this.name = "ApiError";
  }
}

apiClient.interceptors.response.use(
  (response) => response,
  (error: AxiosError) =>
    Promise.reject(
      new ApiError(
        error.response?.status ?? 0,
        error.config?.method?.toUpperCase() ?? "",
        error.config?.url ?? "",
      ),
    ),
);

/** Encode un segment d'URL dynamique : segment("a/b") → "a%2Fb" */
export const segment = (value: string | number) =>
  encodeURIComponent(String(value));
