import { NextResponse, type NextRequest } from "next/server";
import type { SimulateOffersRequest } from "@tunnel/shared";
import { badRequest, jsonBody, limitOrNull, unavailable } from "@/lib/route";
import { offersApi } from "@/services/offers.api";

// Une simulation interroge le distributeur puis chiffre chaque offre :
// limite stricte par visiteur (un parcours « Les deux » en fait deux)
const RULES = [
  { limit: 10, windowMs: 60_000 },
  { limit: 60, windowMs: 60 * 60_000 },
];

/**
 * POST /api/offers/simulate (SimulateOffersRequest)
 *
 * Offres proposées et leur prix pour une énergie. L'entrée est validée par
 * l'API Nest (zod). Route Handler : les simulations électricité et gaz
 * partent en parallèle (les Server Actions, elles, s'exécutent une par une).
 */
export async function POST(request: NextRequest) {
  const body = await jsonBody(request);
  if (!body || typeof body !== "object") return badRequest();

  const limited = limitOrNull(request, "offers", RULES);
  if (limited) return limited;

  try {
    return NextResponse.json(
      await offersApi.simulate(body as SimulateOffersRequest),
    );
  } catch {
    return unavailable();
  }
}
