import { Injectable } from '@nestjs/common';
import type {
  MeterLookupResponse,
  MeterState,
  MeterType,
  OfferEnergy,
} from '@tunnel/shared';
import { EnergycomClient } from '../offers/energycom/energycom.client.js';
import type { DeliveryPoint } from '../offers/energycom/energycom.parser.js';
import {
  NON_RESIDENTIAL_CATEGORIES,
  optionFromGridRate,
} from '../offers/particulier-profile.js';

/**
 * Type de compteur à partir du champ metertype d'Energycom (valeurs vues :
 * SMART_METER, MECHANICAL_METER ; ELECTRONIC… reconnu par précaution)
 */
export function meterTypeOf(code: string | null | undefined): MeterType | null {
  if (!code) return null;
  if (code === 'SMART_METER') return 'smart';
  if (code.includes('ELECTRONIC')) return 'electronic';
  if (code.includes('MECHANICAL')) return 'mechanical';
  return null;
}

/**
 * État du point de livraison (champs state, puis deliverystatus si l'état
 * n'est pas précisé), commun à l'électricité et au gaz
 */
export function meterStateOf(
  point: Pick<DeliveryPoint, 'state' | 'deliveryStatus'>,
): MeterState | null {
  switch (point.state) {
    case 'IN_USE':
      return point.deliveryStatus === 'INACTIVE' ? 'inactive' : 'in_service';
    case 'CUT':
      return 'cut';
    case 'NEVER_ACTIVATED':
      return 'never_activated';
    case 'NOT_IN_USE':
      return 'out_of_service';
    case 'UNDER_CONSTRUCTION':
      return 'under_construction';
  }
  if (point.deliveryStatus === 'ACTIVE') return 'active';
  if (point.deliveryStatus === 'INACTIVE') return 'inactive';
  return null;
}

/**
 * Vérification d'un compteur (PDL / PCE) chez le distributeur, via Energycom,
 * pour un changement de fournisseur.
 */
@Injectable()
export class MetersService {
  constructor(private readonly energycom: EnergycomClient) {}

  async lookup(
    energy: OfferEnergy,
    meterNumber: string,
  ): Promise<MeterLookupResponse> {
    const { point, meterType } = await this.energycom.deliveryPoint(
      energy,
      meterNumber,
    );
    if (!point) return { status: 'not_found' };

    const electricity = energy === 'electricity';
    if (
      electricity &&
      point.category &&
      NON_RESIDENTIAL_CATEGORIES.has(point.category)
    ) {
      return { status: 'not_eligible' };
    }

    return {
      status: 'found',
      meter: {
        energy,
        meterNumber,
        meterType: meterTypeOf(meterType),
        state: meterStateOf(point),
        power: electricity ? point.contractedCapacity : null,
        option: electricity ? optionFromGridRate(point.gridRate) : null,
        address: {
          street: point.street,
          postcode: point.postcode,
          city: point.city,
        },
      },
    };
  }
}
