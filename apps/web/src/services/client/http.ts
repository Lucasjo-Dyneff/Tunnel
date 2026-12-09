import axios from "axios";

/**
 * Instance axios pour les composants client ("use client").
 *
 * Elle appelle les routes /api/... de Next (src/app/api), jamais l'API Nest
 * directement : ces routes relaient côté serveur vers les services de
 * src/services/*.service.ts (server-only), qui détiennent API_URL.
 */
export const clientHttp = axios.create({
  baseURL: "/api/",
  timeout: 10_000,
  headers: { Accept: "application/json" },
});
