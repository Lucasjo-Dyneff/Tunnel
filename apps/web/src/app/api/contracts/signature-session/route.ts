import { NextResponse, type NextRequest } from "next/server";
import type { CreateSignatureSessionRequest } from "@tunnel/shared";
import { badRequest, jsonBody, limitOrNull, unavailable } from "@/lib/route";
import { contractsApi } from "@/services/contracts.api";

// Chaque appel crée un client et un contrat chez Haugazel : limite stricte
// par visiteur (un parcours « Les deux » en fait deux)
const RULES = [
  { limit: 4, windowMs: 60_000 },
  { limit: 12, windowMs: 60 * 60_000 },
];

/**
 * POST /api/contracts/signature-session (CreateSignatureSessionRequest)
 *
 * Crée le contrat et la signature ; retourne l'adresse de l'iframe Calinda.
 * L'entrée est validée par l'API Nest (zod).
 */
export async function POST(request: NextRequest) {
  const body = await jsonBody(request);
  if (!body || typeof body !== "object") return badRequest();

  const limited = limitOrNull(request, "contracts", RULES);
  if (limited) return limited;

  try {
    return NextResponse.json(
      await contractsApi.createSignatureSession(
        body as CreateSignatureSessionRequest,
      ),
    );
  } catch {
    return unavailable();
  }
}
