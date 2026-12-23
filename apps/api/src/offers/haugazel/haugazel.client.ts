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

  /**
   * Appel libre d'un service Haugazel (création de client / contrat, mise à
   * jour du statut, génération de documents…). Retourne le corps brut : XML,
   * ou PDF pour document/v1/generateDocument. Refus de Haugazel →
   * HaugazelRequestError ; Haugazel injoignable → 502.
   */
  async call(
    method: 'POST' | 'PUT',
    path: string,
    body: string,
  ): Promise<Buffer> {
    const url = new URL(path, this.baseUrl);
    let response: Response;
    try {
      response = await fetch(url, {
        method,
        headers: {
          Authorization: this.authorization,
          'Content-Type': 'application/xml; charset=utf-8',
        },
        body,
        signal: AbortSignal.timeout(TIMEOUT_MS * 3),
      });
    } catch (error) {
      this.logger.error(`Injoignable : ${url} (${String(error)})`);
      throw new BadGatewayException('Haugazel est injoignable');
    }

    const content = Buffer.from(await response.arrayBuffer());
    if (!response.ok) {
      // Les déclarations xmlns de Haugazel occupent à elles seules les 500
      // premiers caractères : on les retire pour garder le message d'erreur
      const detail = content
        .toString('utf8')
        .replace(/\s+xmlns(:\w+)?="[^"]*"/g, '')
        .replace(/\s+/g, ' ')
        .slice(0, 1000);
      this.logger.error(`${method} ${path} refusé (${response.status}) : ${detail}`);
      throw new HaugazelRequestError(response.status, path);
    }
    return content;
  }
}

/** Requête refusée par Haugazel (hors simulation) */
export class HaugazelRequestError extends Error {
  constructor(
    readonly status: number,
    readonly path: string,
  ) {
    super(`Haugazel a refusé ${path} (${status})`);
    this.name = 'HaugazelRequestError';
  }
}
