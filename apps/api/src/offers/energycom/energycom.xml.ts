import type { OfferEnergy } from '@tunnel/shared';
import { escapeXml as x } from '../xml.js';

export interface DeliveryPointRequestInput {
  energy: OfferEnergy;
  /** N° de PDL (électricité) ou de PCE (gaz) */
  meterNumber: string;
  supplierId: string;
  gridOperator: string;
  /** Identifiant unique de la demande */
  transactionId: string;
  /** Demande une réponse simulée par Energycom (recette) */
  mockResponse: boolean;
}

/**
 * Body de POST message/deliveryPointsInformationRequest/run
 * (templates/webservices/energycom/post_{pdl,pce}_request.xml.twig).
 * Électricité : appelé pour un changement de fournisseur, d'où
 * globalauthorization à true (accord du client pour lire les données).
 */
export function buildDeliveryPointRequest(
  input: DeliveryPointRequestInput,
): string {
  const electricity = input.energy === 'electricity';

  const mockFile = electricity
    ? input.meterNumber === '00000000000012'
      ? 'ConsulterDonneesPointResponse-Radia'
      : `ConsulterDonneesPointReponse-${input.meterNumber}`
    : `RecupererDonneesPCEReponse-${input.meterNumber}`;

  const request = electricity
    ? `
    <generalInformation>true</generalInformation>
    <contractAmendment>true</contractAmendment>
    <ongoingInterventions>true</ongoingInterventions>
    <transactionHistory>true</transactionHistory>
    <futureMeteringdata>true</futureMeteringdata>
    <lastIndex>true</lastIndex>
    <globalauthorization>true</globalauthorization>`
    : `
    <meteringHistory>false</meteringHistory>
    <contractauthorization>true</contractauthorization>
    <consumptionauthorization>BILLABLE</consumptionauthorization>
    <historicalconsumptionauthorization>true</historicalconsumptionauthorization>`;

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<DeliveryPoints_Information_Request xmlns="EnergyComm-in-bo">
  <transactionid>${x(input.transactionId)}</transactionid>${
    input.mockResponse
      ? `
  <transactionid context="MockResponse">${x(mockFile)}</transactionid>`
      : ''
  }
  <supplier>${x(input.supplierId)}</supplier>
  <nature>FULL</nature>
  <market>${electricity ? 'EL' : 'NG'}</market>
  <informationrequest>
    <gsrn>${x(input.meterNumber)}</gsrn>${request}
  </informationrequest>
  <gridoperator>${x(input.gridOperator)}</gridoperator>
  <context>SWITCH</context>
</DeliveryPoints_Information_Request>`;
}
