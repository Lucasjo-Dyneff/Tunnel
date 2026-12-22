import { BadGatewayException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../config/env.js';
import { isNoSimulationZoneError } from './haugazel.parser.js';

/** Délai maximal d'une requête vers Haugazel */
const TIMEOUT_MS = 20_000;

/** Simulation refusée par Haugazel (offre non chiffrable ou commune hors zone) */
export class HaugazelSimulationError extends Error {
  constructor(
    readonly status: number,
    readonly noSimulationZone: boolean,
  ) {
    super(`Simulation Haugazel refusée (${status})`);
    this.name = 'HaugazelSimulationError';
  }
}

/**
 * Client HTTP de Haugazel (CRM Haulogy).
 * URL de base : HAUGAZEL_BASE_URL, authentification Basic.
 */
@Injectable()
export class HaugazelClient {
  private readonly logger = new Logger('Haugazel');
  private readonly baseUrl: string;
  private readonly authorization: string;

  constructor(config: ConfigService<Env, true>) {
    const url = config.get('HAUGAZEL_BASE_URL', { infer: true });
    this.baseUrl = url.endsWith('/') ? url : `${url}/`;
    const user = config.get('HAUGAZEL_AUTH_USER', { infer: true });
    const password = config.get('HAUGAZEL_AUTH_PASSWORD', { infer: true });
    this.authorization = `Basic ${Buffer.from(`${user}:${password}`).toString('base64')}`;
  }

  /**
   * POST tarif-simulation/v1 : facture simulée (XML) pour une offre.
   * Refus de Haugazel → HaugazelSimulationError ; Haugazel injoignable → 502.
   */
  async simulate(body: string): Promise<string> {
    const url = new URL('tarif-simulation/v1', this.baseUrl);
    let response: Response;
    try {
      response = await fetch(url, {
        method: 'POST',
        headers: {
          Authorization: this.authorization,
          'Content-Type': 'application/xml; charset=utf-8',
        },
        body,
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (error) {
      this.logger.error(`Injoignable : ${url} (${String(error)})`);
      throw new BadGatewayException(
        'Le service de tarification est injoignable',
      );
    }

    const content = await response.text();
    if (!response.ok) {
      throw new HaugazelSimulationError(
        response.status,
        isNoSimulationZoneError(content),
      );
    }
    return content;
  }
}
