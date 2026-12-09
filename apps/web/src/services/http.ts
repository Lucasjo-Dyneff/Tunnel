import "server-only";
import axios, { AxiosError } from "axios";

/**
 * Instance axios vers l'API NestJS, partagée par tous les services de ce
 * dossier.
 *
 * Côté serveur uniquement (Route Handlers, Server Components, Server Actions) :
 * API_URL n'a pas de préfixe NEXT_PUBLIC_ et n'est jamais envoyée au
 * navigateur. Un composant client passe par une route /api/... de Next.
 */
function apiUrl(): string {
  const url = process.env.API_URL;
  if (!url) {
    throw new Error("API_URL manquant (voir apps/web/.env.example).");
  }
  return url.endsWith("/") ? url : `${url}/`;
}

export const http = axios.create({
  timeout: 10_000,
  headers: { Accept: "application/json" },
});

// baseURL lu à chaque requête (et pas à l'import) : une variable manquante
// fait échouer l'appel avec un message clair, sans casser le build
http.interceptors.request.use((config) => {
  config.baseURL = apiUrl();
  // Chemin relatif à la racine : "/items" écraserait un éventuel préfixe
  config.url = config.url?.replace(/^\/+/, "");
  return config;
});

/** Erreur d'appel à l'API Nest, avec le statut HTTP quand il existe */
export class ApiError extends Error {
  constructor(
    readonly status: number | null,
    readonly path: string,
  ) {
    super(`API ${status ?? "injoignable"} sur ${path}`);
    this.name = "ApiError";
  }
}

http.interceptors.response.use(undefined, (error: unknown) => {
  if (error instanceof AxiosError) {
    throw new ApiError(error.response?.status ?? null, error.config?.url ?? "");
  }
  throw error;
});
