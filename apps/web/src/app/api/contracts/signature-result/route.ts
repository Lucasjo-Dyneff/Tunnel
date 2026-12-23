import { NextResponse, type NextRequest } from "next/server";
import type { CompleteSignatureRequest } from "@tunnel/shared";
import { badRequest, jsonBody, limitOrNull, unavailable } from "@/lib/route";
import { contractsApi } from "@/services/contracts.api";

const RULES = [
  { limit: 10, windowMs: 60_000 },
  { limit: 30, windowMs: 60 * 60_000 },
];

/**
 * POST /api/contracts/signature-result (CompleteSignatureRequest)
 *
 * Signé ou refusé, tel qu'annoncé par l'iframe : met à jour le statut du
 * contrat. L'entrée est validée par l'API Nest (zod).
 */
export async function POST(request: NextRequest) {
  const body = await jsonBody(request);
  if (!body || typeof body !== "object") return badRequest();

  const limited = limitOrNull(request, "contracts-result", RULES);
  if (limited) return limited;

  try {
    await contractsApi.completeSignature(body as CompleteSignatureRequest);
    return NextResponse.json({ ok: true });
  } catch {
    return unavailable();
  }
}
