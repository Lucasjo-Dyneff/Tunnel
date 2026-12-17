"use server";

import type { ContentBlockDto } from "@tunnel/shared";
import { headers } from "next/headers";
import { getClientIp, rateLimit } from "@/lib/rate-limit";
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
 * Bloc de contenu par sa référence, appelable depuis un composant client.
 * S'exécute sur le serveur : le navigateur ne voit ni l'API Nest ni son URL.
 *
 * Une Server Action est aussi joignable par une requête POST directe : on
 * valide donc l'entrée et on limite le nombre d'appels. Renvoie null si la
 * référence est invalide, inconnue, ou si le contenu est indisponible.
 *
 * @example const block = await getContentBlock("mes.info.enedis");
 */
export async function getContentBlock(
  reference: string,
): Promise<ContentBlockDto | null> {
  if (typeof reference !== "string" || !REFERENCE.test(reference)) return null;

  const ip = getClientIp(await headers());
  if (rateLimit(`content-blocks:${ip}`, RULES).limited) return null;

  try {
    const block = await contentBlocksApi.get(reference);
    // Le contenu est du HTML : nettoyé ici pour pouvoir l'afficher sans risque
    return {
      id: block.id,
      reference: block.reference,
      content: sanitizeHtml(block.content),
    };
  } catch {
    return null;
  }
}
