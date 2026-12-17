import "server-only";
import sanitize from "sanitize-html";

/**
 * Nettoie un contenu HTML venant de la base avant de l'afficher avec
 * dangerouslySetInnerHTML : on ne garde que des balises de mise en forme.
 * Tout le reste (script, iframe, style, attributs on*, liens javascript:…)
 * est retiré, ce qui empêche l'injection de code dans la page (XSS).
 */
export function sanitizeHtml(html: string): string {
  return sanitize(html, {
    allowedTags: ["p", "br", "strong", "b", "em", "i", "u", "ul", "ol", "li", "a", "span"],
    allowedAttributes: { a: ["href", "target", "rel"] },
    allowedSchemes: ["http", "https", "mailto", "tel"],
    // Un lien qui ouvre un nouvel onglet ne peut pas contrôler la page d'origine
    transformTags: {
      a: sanitize.simpleTransform("a", { rel: "noopener noreferrer" }),
    },
  });
}
