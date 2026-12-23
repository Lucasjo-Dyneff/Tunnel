import { z } from 'zod';

/**
 * Variables d'environnement requises par l'API, validées au démarrage :
 * l'application refuse de démarrer si la configuration est invalide.
 */
export const envSchema = z.object({
  NODE_ENV: z
    .enum(['development', 'test', 'production'])
    .default('development'),
  API_PORT: z.coerce.number().int().positive().default(3001),
  DATABASE_URL: z.url(),
  CORS_ORIGINS: z
    .string()
    .default('')
    .transform((value) =>
      value
        .split(',')
        .map((origin) => origin.trim())
        .filter(Boolean),
    ),
  // Base Adresse Nationale (autocomplétion des adresses)
  ADDRESS_FR_API_URL: z.url().default('https://api-adresse.data.gouv.fr'),

  // Haugazel (CRM Haulogy) : catalogue des produits et simulation de prix
  HAUGAZEL_BASE_URL: z.url(),
  HAUGAZEL_AUTH_USER: z.string().min(1),
  HAUGAZEL_AUTH_PASSWORD: z.string().min(1),
  // Identifiants fournisseur Dyneff envoyés dans les simulations
  HAUGAZEL_ELEC_SUPPLIER_ID: z.string().min(1),
  HAUGAZEL_GAS_SUPPLIER_ID: z.string().min(1),

  // Création des contrats Haugazel (signature) : GLN du GRD électricité côté
  // Haugazel (différent de celui d'Energycom) et codes des responsables
  // d'équilibre (BRP)
  HAUGAZEL_GRIDOPERATOR_ELEC: z.string().min(1),
  BRP_CODE_ELEC: z.string().min(1),
  BRP_CODE_GAS: z.string().min(1),

  // Test de chaque offre avant affichage : un contrat de test (par énergie)
  // est mis à jour avec le produit de l'offre, puis ses documents sont
  // générés ; une offre dont les documents échouent est masquée. Aucun
  // contrat n'est créé par offre. À désactiver (false) une fois la
  // configuration des remises corrigée dans Haugazel.
  OFFER_PROBE_ENABLED: z.stringbool().default(true),
  // Documents générés pour tester une offre, séparés par des virgules
  // (DEVIS, CPV, CGV, SEPA). Un seul suffit, celui qui reprend les données de
  // l'offre (produit, prix, remise) : les autres ne dépendent pas de l'offre.
  // Plusieurs documents sont générés en parallèle.
  OFFER_PROBE_DOCUMENTS: z
    .string()
    .default('CPV')
    .transform((value) =>
      value
        .split(',')
        .map((type) => type.trim().toUpperCase())
        .filter(Boolean),
    )
    .pipe(z.array(z.enum(['DEVIS', 'CPV', 'CGV', 'SEPA'])).min(1)),
  // N° d'un contrat de test existant par énergie (créé à la main ou lors d'un
  // premier démarrage : voir les logs « OfferProbe »). Sans lui, un contrat de
  // test est créé au démarrage de l'API, une seule fois par énergie.
  OFFER_PROBE_CONTRACT_ELEC: z.string().trim().min(1).optional(),
  OFFER_PROBE_CONTRACT_GAS: z.string().trim().min(1).optional(),

  // Calinda (Sell&Sign) : signature électronique du contrat
  CALINDA_BASE_URL: z.url().default('https://cloud.sellandsign.com'),
  CALINDA_J_TOKEN: z.string().min(1),
  CALINDA_CONTRACT_DEFINITION_ID: z.coerce.number().int().positive(),
  CALINDA_SIGNATAIRE_ACTOR_ID: z.coerce.number().int().positive(),
  // Identifiant du vendeur chez Sell&Sign (pas toujours une adresse e-mail)
  CALINDA_VENDOR_EMAIL: z.string().min(1),

  // Energycom (passerelle Haulogy vers Enedis / GRDF) : données d'un compteur
  ENERGYCOM_BASE_URL: z.url(),
  ENERGYCOM_AUTH_USER: z.string().min(1),
  ENERGYCOM_AUTH_PASSWORD: z.string().min(1),
  ENERGYCOM_GRIDOPERATOR_ELEC: z.string().min(1),
  ENERGYCOM_GRIDOPERATOR_GAS: z.string().min(1),
  // Réponses simulées par Energycom (recette uniquement, ignoré en production)
  ENERGYCOM_MOCK_RESPONSE_ELEC: z.stringbool().default(false),
  ENERGYCOM_MOCK_RESPONSE_GAS: z.stringbool().default(false),
});

export type Env = z.infer<typeof envSchema>;

export function validateEnv(config: Record<string, unknown>) {
  const result = envSchema.safeParse(config);
  if (!result.success) {
    throw new Error(
      `Configuration invalide (voir .env.example) :\n${z.prettifyError(result.error)}`,
    );
  }
  return { ...config, ...result.data };
}
