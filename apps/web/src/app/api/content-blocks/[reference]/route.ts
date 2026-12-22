import { NextResponse, type NextRequest } from "next/server";
import { badRequest, limitOrNull, unavailable } from "@/lib/route";
import { sanitizeHtml } from "@/lib/sanitizeHtml";
import { contentBlocksApi } from "@/services/contentBlocks.api";

/**
 * Lettres, chiffres, « . », « _ », « - », en commençant par une lettre ou un
 * chiffre (exclut « .. » et tout caractère inattendu).
 */
const REFERENCE = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,99}$/;

// Par visiteur : 30 appels / 10 s et 300 / 10 min
const RULES = [
  { limit: 30, windowMs: 10_000 },
  { limit: 300, windowMs: 10 * 60_000 },
];

/**
 * GET /api/content-blocks/:reference
 *
 * Bloc de contenu (HTML nettoyé) relayé depuis l'API Nest. Route Handler et
 * non Server Action : Next exécute les Server Actions une par une, un texte
 * attendait donc la fin d'un appel lent (compteur, calcul des prix).
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ reference: string }> },
) {
  const { reference } = await params;
  if (!REFERENCE.test(reference)) return badRequest();

  const limited = limitOrNull(request, "content-blocks", RULES);
  if (limited) return limited;

  try {
    const block = await contentBlocksApi.get(reference);
    // Le contenu est du HTML : nettoyé ici pour pouvoir l'afficher sans risque
    return NextResponse.json({
      id: block.id,
      reference: block.reference,
      content: sanitizeHtml(block.content),
    });
  } catch {
    return unavailable();
  }
}
