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
