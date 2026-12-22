import { randomUUID } from 'node:crypto';
import { BadGatewayException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { OfferEnergy } from '@tunnel/shared';
import type { Env } from '../../config/env.js';
import {
  parseDeliveryPointResponse,
  type DeliveryPointInformation,
} from './energycom.parser.js';
import { buildDeliveryPointRequest } from './energycom.xml.js';

/** Délai maximal d'une requête vers Energycom (appel synchrone au distributeur) */
const TIMEOUT_MS = 30_000;

/**
 * Client HTTP d'Energycom (passerelle Haulogy vers Enedis / GRDF) : données
 * réelles d'un compteur à partir de son n° de PDL ou de PCE.
 */
@Injectable()
export class EnergycomClient {
  private readonly logger = new Logger('Energycom');
  private readonly baseUrl: string;
  private readonly authorization: string;

  constructor(private readonly config: ConfigService<Env, true>) {
    const url = config.get('ENERGYCOM_BASE_URL', { infer: true });
    this.baseUrl = url.endsWith('/') ? url : `${url}/`;
    const user = config.get('ENERGYCOM_AUTH_USER', { infer: true });
    const password = config.get('ENERGYCOM_AUTH_PASSWORD', { infer: true });
    this.authorization = `Basic ${Buffer.from(`${user}:${password}`).toString('base64')}`;
  }

  /**
   * Données du compteur. `point` vaut null si le distributeur ne le connaît
   * pas (Symfony : erreur serveur ou réponse sans GeneralMasterData).
   * Energycom injoignable, requête refusée (HTTP ou message Request /
   * Invalid) → 502.
   */
  async deliveryPoint(
    energy: OfferEnergy,
    meterNumber: string,
  ): Promise<DeliveryPointInformation> {
    const electricity = energy === 'electricity';
    const body = buildDeliveryPointRequest({
      energy,
      meterNumber,
      supplierId: this.config.get(
        electricity ? 'HAUGAZEL_ELEC_SUPPLIER_ID' : 'HAUGAZEL_GAS_SUPPLIER_ID',
        { infer: true },
      ),
      gridOperator: this.config.get(
        electricity
          ? 'ENERGYCOM_GRIDOPERATOR_ELEC'
          : 'ENERGYCOM_GRIDOPERATOR_GAS',
        { infer: true },
      ),
      transactionId: randomUUID(),
      mockResponse:
        this.config.get('NODE_ENV', { infer: true }) !== 'production' &&
        this.config.get(
          electricity
            ? 'ENERGYCOM_MOCK_RESPONSE_ELEC'
            : 'ENERGYCOM_MOCK_RESPONSE_GAS',
          { infer: true },
        ),
    });

    const url = new URL(
      'message/deliveryPointsInformationRequest/run',
      this.baseUrl,
    );
    url.searchParams.set('withContent', 'true');
    url.searchParams.set('sync', 'true');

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
      this.logger.error(`Injoignable : ${url.pathname} (${String(error)})`);
      throw new BadGatewayException('Le service des compteurs est injoignable');
    }

    // Erreur serveur = compteur inconnu du distributeur (comme Symfony)
    if (response.status >= 500) return { point: null, estimates: [] };
    if (!response.ok) {
      this.logger.error(`${response.status} sur ${url.pathname}`);
      throw new BadGatewayException(
        `Le service des compteurs a répondu ${response.status}`,
      );
    }
    const information = parseDeliveryPointResponse(await response.text());
    if (information.rejected) {
      this.logger.error(
        `Demande ${energy} refusée par Energycom (Request/Invalid)`,
      );
      throw new BadGatewayException(
        'Le service des compteurs a refusé la demande',
      );
    }
    return information;
  }
}
