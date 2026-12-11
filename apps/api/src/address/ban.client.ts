import {
  BadGatewayException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.js';

type QueryValue = string | number | boolean | undefined | null;

/** Délai maximal d'une requête vers la BAN */
const TIMEOUT_MS = 10_000;

/**
 * Client HTTP de la Base Adresse Nationale (seule API externe du projet).
 * URL de base : ADDRESS_FR_API_URL (gratuite, sans clé).
 */
@Injectable()
export class BanClient {
  private readonly logger = new Logger('BAN');
  private readonly baseUrl: string;

  constructor(config: ConfigService<Env, true>) {
    const url = config.get('ADDRESS_FR_API_URL', { infer: true });
    this.baseUrl = url.endsWith('/') ? url : `${url}/`;
  }

  /**
   * GET {ADDRESS_FR_API_URL}/{path}?{query} → JSON.
   * Échec (erreur HTTP, BAN injoignable, délai dépassé) → 502.
   */
  async get<T>(
    path: string,
    { query }: { query?: Record<string, QueryValue> } = {},
  ): Promise<T> {
    const url = new URL(path.replace(/^\/+/, ''), this.baseUrl);
    for (const [key, value] of Object.entries(query ?? {})) {
      if (value !== undefined && value !== null) {
        url.searchParams.set(key, String(value));
      }
    }

    let response: Response;
    try {
      response = await fetch(url, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (error) {
      this.logger.error(`Injoignable : ${url} (${String(error)})`);
      throw new BadGatewayException("Le service d'adresses est injoignable");
    }

    if (!response.ok) {
      this.logger.error(`${response.status} sur ${url}`);
      throw new BadGatewayException(
        `Le service d'adresses a répondu ${response.status}`,
      );
    }
    return (await response.json()) as T;
  }
}
