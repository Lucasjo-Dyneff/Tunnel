// Types partagés entre l'API Nest (apps/api) et le front Next (apps/web).
// Après une modification : `pnpm --filter @tunnel/shared build` (ou `pnpm dev`,
// qui recompile automatiquement).
// Ne rien mettre ici qui dépende de Node, de Nest, de React ou d'un secret.
export * from "./content-block.schema.js";
export * from "./offer-simulation.schema.js";
export * from "./meter-lookup.schema.js";
export * from "./contract-signature.schema.js";
