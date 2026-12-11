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
  // Base Adresse Nationale (autocomplétion des adresses), seule API externe
  ADDRESS_FR_API_URL: z.url().default('https://api-adresse.data.gouv.fr'),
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
