import type { OfferEnergy } from '@tunnel/shared';
import type { TechnicalProfile } from '../particulier-profile.js';
import { escapeXml as x } from '../xml.js';

const isoDate = (date: Date) => date.toISOString().slice(0, 10);

export interface SimulationRequestInput {
  energy: OfferEnergy;
  productCode: string;
  supplierRef: string;
  profile: TechnicalProfile;
  postcode: string;
  city: string;
  /** Début du contrat simulé ; la fin est un an plus tard */
  start: Date;
  /** Date du jour (souscription) */
  today: Date;
}

/**
 * Body de POST tarif-simulation/v1 pour un particulier
 * (templates/webservices/haugazel/{electricity,gas}/post_tarif_simulation.xml.twig).
 */
export function buildSimulationRequest(input: SimulationRequestInput): string {
  const { energy, profile } = input;
  const end = new Date(input.start);
  end.setFullYear(end.getFullYear() + 1);

  const electricityPoint =
    energy === 'electricity'
      ? `
    <dpparam:deliveryPointCategoryCode>${x(profile.deliveryPointCategory ?? 'C5')}</dpparam:deliveryPointCategoryCode>
    <dpparam:capacities>${[profile.power ?? 0, ...profile.extraCapacities]
      .map(
        (value) => `
      <dpcc:contractedCapacity><dpcc:value>${x(value)}</dpcc:value><dpcc:unitCode>kVA</dpcc:unitCode></dpcc:contractedCapacity>`,
      )
      .join('')}
    </dpparam:capacities>`
      : '';

  const estimates = profile.estimates
    .map(
      (estimate) => `
    <estparam:estimateParameter><estparam:value>${x(estimate.value)}</estparam:value><estparam:timeframeCode>${estimate.timeframe}</estparam:timeframeCode></estparam:estimateParameter>`,
    )
    .join('');

  return `<v11:tarifSimulationParameter
    xmlns:estparam="http://haulogy.net/haugazel/api/model/parameters/estimate/v1"
    xmlns:custparam="http://haulogy.net/haugazel/api/model/parameters/customer/v1"
    xmlns:ctrparam="http://haulogy.net/haugazel/api/model/parameters/contract/v1"
    xmlns:dpparam="http://haulogy.net/haugazel/api/model/parameters/deliverypoint/v1"
    xmlns:dpcc="http://haulogy.net/haugazel/model/deliverypoint/contractedcapacity/v1"
    xmlns:v11="http://haulogy.net/haugazel/api/services/tarifsimulation/interfaces/v1">
  <v11:enableDegressiveFedTax>false</v11:enableDegressiveFedTax>
  <v11:customer>
    <custparam:individual>true</custparam:individual>
  </v11:customer>
  <v11:contract>
    <ctrparam:supplierRef>${x(input.supplierRef)}</ctrparam:supplierRef>
    <ctrparam:contractCategoryCode>${x(profile.contractCategory)}</ctrparam:contractCategoryCode>
    <ctrparam:subscriptionDate>${isoDate(input.today)}</ctrparam:subscriptionDate>
    <ctrparam:effectiveStartDate>${isoDate(input.start)}</ctrparam:effectiveStartDate>
    <ctrparam:effectiveEndDate>${isoDate(end)}</ctrparam:effectiveEndDate>
    <ctrparam:productCode>${x(input.productCode)}</ctrparam:productCode>
    <ctrparam:internalDeliveryCategory>commercial</ctrparam:internalDeliveryCategory>
    <ctrparam:invoiceDeliveryModeCode>email</ctrparam:invoiceDeliveryModeCode>
    <ctrparam:instalmentPeriodicityCode>1</ctrparam:instalmentPeriodicityCode>
    <ctrparam:settlementPeriodicityCode>12</ctrparam:settlementPeriodicityCode>
  </v11:contract>
  <v11:deliveryPoint>
    <dpparam:deliveryPointPostalCode>${x(input.postcode)}</dpparam:deliveryPointPostalCode>
    <dpparam:deliveryPointCity>${x(input.city)}</dpparam:deliveryPointCity>
    <dpparam:deliveryPointCountryIso>FR</dpparam:deliveryPointCountryIso>
    <dpparam:directionCode>CONSUMPTION</dpparam:directionCode>
    <dpparam:grdCode>${energy === 'electricity' ? 'ENEDIS' : 'GRDF'}</dpparam:grdCode>
    <dpparam:switchingCategoryCode>YEAR</dpparam:switchingCategoryCode>
    <dpparam:gridRateCode>${x(profile.gridRate)}</dpparam:gridRateCode>
    <dpparam:slpCode>${x(profile.slp)}</dpparam:slpCode>${electricityPoint}
  </v11:deliveryPoint>
  <v11:estimates>${estimates}
  </v11:estimates>
</v11:tarifSimulationParameter>`;
}
