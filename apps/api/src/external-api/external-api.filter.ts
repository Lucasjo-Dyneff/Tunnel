import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Response } from 'express';
import { ExternalApiError } from './external-api.client.js';

/**
 * Traduit l'échec d'un appel à une API externe en réponse HTTP explicite,
 * au lieu du « 500 Internal server error » générique de Nest.
 *
 * - Logs serveur : statut, URL appelée et corps de la réponse externe
 * - Réponse : 504 si l'API externe n'a pas répondu à temps, 502 sinon, avec le
 *   statut renvoyé par l'API externe (utile pour diagnostiquer un 401, 404…).
 *   Le corps de la réponse externe n'est PAS renvoyé : il peut contenir des
 *   détails internes.
 */
@Catch(ExternalApiError)
export class ExternalApiExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger('ExternalApi');

  catch(error: ExternalApiError, host: ArgumentsHost) {
    this.logger.error(
      `${error.message}${error.responseBody ? `\n${error.responseBody.slice(0, 2000)}` : ''}`,
    );

    const response = host.switchToHttp().getResponse<Response>();
    response.status(HttpStatus.BAD_GATEWAY).json({
      statusCode: HttpStatus.BAD_GATEWAY,
      message:
        error.status === 0
          ? `L'API ${error.apiName} est injoignable`
          : `L'API ${error.apiName} a répondu ${error.status}`,
      upstreamStatus: error.status,
      // Sans réponse (statut 0), le détail est la cause côté client
      // (« fetch failed », DNS, timeout…), pas un contenu de l'API externe
      ...(error.status === 0 && { detail: error.responseBody }),
    });
  }
}
