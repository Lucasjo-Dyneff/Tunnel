import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { getClientIp, rateLimit } from "@/lib/rate-limit";

type Rules = Parameters<typeof rateLimit>[1];

/**
 * Limite d'appels par visiteur pour un Route Handler : réponse 429 si elle
 * est atteinte, sinon null.
 */
export function limitOrNull(
  request: NextRequest,
  key: string,
  rules: Rules,
): NextResponse | null {
  const { limited, retryAfter } = rateLimit(
    `${key}:${getClientIp(request.headers)}`,
    rules,
  );
  return limited
    ? NextResponse.json(
        { message: "Trop de demandes, patientez quelques secondes." },
        { status: 429, headers: { "Retry-After": String(retryAfter) } },
      )
    : null;
}

/**
 * Corps JSON d'une requête POST, ou null s'il est absent ou illisible.
 * Le Content-Type application/json est exigé : un autre site ne peut pas
 * l'envoyer sans autorisation CORS (que ces routes ne donnent pas), ce qui
 * les protège des requêtes forgées depuis une autre origine.
 */
export async function jsonBody(request: NextRequest): Promise<unknown> {
  if (!request.headers.get("content-type")?.startsWith("application/json")) {
    return null;
  }
  try {
    return await request.json();
  } catch {
    return null;
  }
}

export const badRequest = () =>
  NextResponse.json({ message: "Demande invalide" }, { status: 400 });

export const unavailable = () =>
  NextResponse.json({ message: "Service indisponible" }, { status: 502 });
