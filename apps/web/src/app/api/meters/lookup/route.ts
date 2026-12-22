import { NextResponse, type NextRequest } from "next/server";
import type { OfferEnergy } from "@tunnel/shared";
import { badRequest, jsonBody, limitOrNull, unavailable } from "@/lib/route";
import { metersApi } from "@/services/meters.api";

// Chaque vérification interroge le distributeur : limite par visiteur
const RULES = [
  { limit: 20, windowMs: 60_000 },
  { limit: 100, windowMs: 60 * 60_000 },
];

const ENERGIES: OfferEnergy[] = ["electricity", "gas"];

/**
 * POST /api/meters/lookup { energy, meterNumber, details? }
 *
 * Le PDL / PCE existe-t-il chez le distributeur ? Pendant la saisie
 * (details absent) : type de compteur, puissance, option et état, sans
 * l'adresse. À la validation de la page (details: true) : avec l'adresse.
 * POST pour que le n° de compteur n'apparaisse pas dans les URL (journaux).
 * Réservé au changement de fournisseur (l'API Nest refuse l'emménagement).
 */
export async function POST(request: NextRequest) {
  const body = (await jsonBody(request)) as {
    energy?: unknown;
    meterNumber?: unknown;
    details?: unknown;
  } | null;
  const energy = body?.energy as OfferEnergy;
  const digits =
    typeof body?.meterNumber === "string"
      ? body.meterNumber.replace(/\D/g, "")
      : "";
  if (!ENERGIES.includes(energy) || digits.length !== 14) return badRequest();

  const limited = limitOrNull(request, "meters", RULES);
  if (limited) return limited;

  try {
    const result = await metersApi.lookup({
      energy,
      situation: "change",
      meterNumber: digits,
    });
    if (result.status !== "found" || body?.details === true) {
      return NextResponse.json(result);
    }
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { address, ...meter } = result.meter;
    return NextResponse.json({ status: "found", meter });
  } catch {
    return unavailable();
  }
}
