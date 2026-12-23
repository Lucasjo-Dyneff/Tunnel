import type { OfferEnergy } from '@tunnel/shared';
import type { TechnicalProfile } from '../../offers/particulier-profile.js';
import { escapeXml as x } from '../../offers/xml.js';

/**
 * Corps des requêtes Haugazel de création du contrat d'un particulier, repris
 * des templates du tunnel Symfony (templates/webservices/haugazel/…) :
 * post_create_customer, {electricity,gas}/post_create_contract,
 * post_generate_document, put_update_contract_status,
 * put_update_contract_sepa_doc_info.
 */

const date = (value: Date) => value.toISOString().slice(0, 10);

/** Montant au format du back (virgule décimale, sans séparateur de milliers) */
const amount = (value: number, digits: number) =>
  value.toFixed(digits).replace('.', ',');

/** Valeur de la balise, ou rien si elle est vide */
const optional = (tag: string, value: string | null | undefined) =>
  value ? `<${tag}>${x(value)}</${tag}>` : '';

export interface PostalAddress {
  /** N° dans la voie (« 8 », « 12 bis ») */
  number: string;
  street: string;
  postcode: string;
  city: string;
  /** Complément (bâtiment, étage…) */
  complement?: string | null;
}

export interface Holder {
  /** Code civilité Haugazel (« MO » monsieur, « MA » madame) */
  gender?: string | null;
  firstName: string;
  lastName: string;
  /** AAAA-MM-JJ */
  birthDate?: string | null;
  email: string;
  mobile: string;
  phone?: string | null;
  /** Adresse de facturation */
  address: PostalAddress;
}

export interface CustomerRequestInput {
  holder: Holder;
}

/** POST customers/v1/createCustomer (particulier) */
export function buildCreateCustomerRequest({
  holder,
}: CustomerRequestInput): string {
  const a = holder.address;
  return `<?xml version="1.0" encoding="utf-8"?>
<v1:customer xmlns:v16="http://haulogy.net/haugazel/model/customer/contact/v1"
             xmlns:v15="http://haulogy.net/haugazel/model/common/address/v1"
             xmlns:v14="http://haulogy.net/haugazel/model/customer/person/v1"
             xmlns:v13="http://haulogy.net/haugazel/model/customer/company/v1"
             xmlns:v12="http://haulogy.net/haugazel/model/customer/detail/v1"
             xmlns:v11="http://haulogy.net/haugazel/model/customer/v1"
             xmlns:v1="http://haulogy.net/haugazel/api/services/customer/interfaces/v1">
  <v11:customerNbr/>
  <v11:detail>
    <v12:customerCategoryCode>customerIndividual</v12:customerCategoryCode>
    <v12:languageCode>FR</v12:languageCode>
    <v12:individual>true</v12:individual>
    <v12:customerDataStatusCode>toValidate</v12:customerDataStatusCode>
    <v12:confidentialData>false</v12:confidentialData>
  </v11:detail>
  <v11:individual>
    ${optional('v14:titleCode', holder.gender)}
    <v14:lastName>${x(holder.lastName.toUpperCase())}</v14:lastName>
    <v14:firstName>${x(holder.firstName.toUpperCase())}</v14:firstName>
    ${optional('v14:birthdate', holder.birthDate)}
  </v11:individual>
  <v11:address>
    <v15:addressStructureType>UNSTRUCTURED</v15:addressStructureType>
    <v15:countryCode>FR</v15:countryCode>
    <v15:postalCode>${x(a.postcode)}</v15:postalCode>
    <v15:townName>${x(a.city.toUpperCase())}</v15:townName>
    <v15:street>${x(a.street.toUpperCase())}</v15:street>
    <v15:streetNumber>${x(a.number.toUpperCase())}</v15:streetNumber>
    <v15:streetBox>${x((a.complement ?? '').toUpperCase())}</v15:streetBox>
  </v11:address>
  <v11:contact>
    <v16:customerContactModeCode>email</v16:customerContactModeCode>
    <v16:email>${x(holder.email)}</v16:email>
    <v16:phone1>${x(holder.mobile)}</v16:phone1>
    <v16:phone2>${x(holder.phone ?? '')}</v16:phone2>
    <v16:newsletter>false</v16:newsletter>
    <v16:marketing>false</v16:marketing>
  </v11:contact>
</v1:customer>`;
}

/** Prix de vente repris de la simulation (champs « saleprice.* » du contrat) */
export interface SalePricing {
  /** Référence de la facture simulée */
  invoiceReference: string;
  /** Abonnement annuel */
  subscription: { amount: number; ttc: number };
  /** Prix du kWh de fourniture (HP + HC additionnés en heures pleines/creuses) */
  energyUnitPrice: { amount: number; ttc: number };
  /** Facture mensuelle TTC (estimation forcée du contrat) */
  monthlyTtc: number;
}

export interface ContractRequestInput {
  energy: OfferEnergy;
  customerNumber: string;
  /** Code produit Haugazel de l'offre choisie */
  productCode: string;
  /** Catégorie, option réseau, profil et estimations du point de livraison */
  profile: TechnicalProfile;
  pricing: SalePricing;
  /** Durée d'engagement de l'offre, en mois (-1 sans engagement) */
  durationMonths: number;
  /** Date de début souhaitée */
  startDate: Date;
  today: Date;
  /** PDL (électricité) ou PCE (gaz), 14 chiffres */
  gsrn: string;
  /** Emménagement : pas de changement de fournisseur */
  changeSupplier: boolean;
  /** Compteur coupé chez le distributeur */
  meterCut: boolean;
  smartMeter: boolean;
  /** Adresse du logement desservi */
  consumptionAddress: PostalAddress;
  /** Adresse de facturation */
  invoicingAddress: PostalAddress;
  holder: { firstName: string; lastName: string; email: string };
  bank: { iban: string; bic: string; holderFirstName: string; holderLastName: string };
  /** Jour de prélèvement : 5 ou 15 */
  billingGroup: number;
  partnerToken?: string | null;
  gridOperatorGln: string;
  brpCode: string;
  /** Mode de transmission du contrat et des factures */
  deliveryMode: 'email' | 'post';
}

/**
 * Fréquence de relève du compteur. Électricité : mensuelle (compteur
 * communicant, valeur par défaut du tunnel Symfony). Gaz : mensuelle avec un
 * compteur communicant (Gazpar), sinon semestrielle.
 */
const readingFrequency = (input: ContractRequestInput) =>
  input.energy === 'gas' && !input.smartMeter ? 'HALF_YEAR' : 'MONTH';

/** Canal de souscription du tunnel web (Demand::ONLINE_MODE) */
const ONLINE_CHANNEL = 'Tunnel souscription web';

const TIMEFRAME_CODE: Record<string, string> = {
  TOTAL_HOUR: 'TOTAL_HOUR',
  HIGH: 'HIGH',
  LOW: 'LOW',
};

/** POST contracts/v1/createContracts (particulier, électricité ou gaz) */
export function buildCreateContractRequest(input: ContractRequestInput): string {
  const { energy, profile, pricing } = input;
  const electricity = energy === 'electricity';
  const inv = input.invoicingAddress;
  const cons = input.consumptionAddress;
  const iban = input.bank.iban.replace(/\s/g, '');

  const estimates = profile.estimates
    .map(
      (e) => `
              <e:estimate>
                <e:value>${x(e.value)}</e:value>
                <e:timeframeCode>${TIMEFRAME_CODE[e.timeframe]}</e:timeframeCode>
                <e:unit>ACTIVE_ENERGY</e:unit>
              </e:estimate>`,
    )
    .join('');
  const volumes = profile.estimates
    .map(
      (e) => `
              <fev:volume>
                <fev:forcedEstimateTimeframeCode>${TIMEFRAME_CODE[e.timeframe]}</fev:forcedEstimateTimeframeCode>
                <fev:forcedEstimateUnit>ACTIVE_ENERGY</fev:forcedEstimateUnit>
                <fev:forcedEstimateValue>${x(e.value)}</fev:forcedEstimateValue>
              </fev:volume>`,
    )
    .join('');

  const capacities = electricity
    ? `
        <dp:capacities>
          <cap:contractedCapacity>
            <cap:value>${x(profile.power ?? 0)}</cap:value>
            <cap:unitCode>kVA</cap:unitCode>
          </cap:contractedCapacity>${profile.extraCapacities
            .map(
              (value) => `
          <cap:contractedCapacity>
            <cap:value>${x(value)}</cap:value>
            <cap:unitCode>kVA</cap:unitCode>
          </cap:contractedCapacity>`,
            )
            .join('')}
        </dp:capacities>`
    : '';

  const now = input.today;
  const nextYear = new Date(now);
  nextYear.setFullYear(nextYear.getFullYear() + 1);
  // Contrat signé sur le web : début demandé, au plus tôt aujourd'hui
  const start = input.startDate < now ? now : input.startDate;

  return `<v1:contracts xmlns:comenum="http://haulogy.net/haugazel/model/common/enumeration/v1"
              xmlns:ctypes="http://haulogy.net/haugazel/model/common/types/v1"
              xmlns:addr="http://haulogy.net/haugazel/model/common/address/v1"
              xmlns:idx="http://haulogy.net/haugazel/model/deliverypoint/index/v1"
              xmlns:fe="http://haulogy.net/haugazel/model/metering/forcedestimate/v1"
              xmlns:cap="http://haulogy.net/haugazel/model/deliverypoint/contractedcapacity/v1"
              xmlns:inter="http://haulogy.net/haugazel/model/deliverypoint/intervention/v1"
              xmlns:ctr="http://haulogy.net/haugazel/model/contract/v1"
              xmlns:inv="http://haulogy.net/haugazel/model/contract/invoicing/v1"
              xmlns:cuf="http://haulogy.net/haugazel/model/contract/contractuserfield/v1"
              xmlns:tp="http://haulogy.net/haugazel/model/thirdparty/v1"
              xmlns:cdt="http://haulogy.net/haugazel/model/contract/detail/v1"
              xmlns:dp="http://haulogy.net/haugazel/model/deliverypoint/v1"
              xmlns:fev="http://haulogy.net/haugazel/model/metering/forcedestimatevolume/v1"
              xmlns:uf="http://haulogy.net/haugazel/model/common/userfield/v1"
              xmlns:v1="http://haulogy.net/haugazel/api/services/contract/interfaces/v1"
              xmlns:e="http://haulogy.net/haugazel/model/metering/estimate/v1"
              xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
  <v1:contract>
    <ctr:contractNbr></ctr:contractNbr>
    <ctr:customerNbr>${x(input.customerNumber)}</ctr:customerNbr>
    <ctr:detail>
      <cdt:framework>false</cdt:framework>
      <cdt:billingContract>false</cdt:billingContract>
      <cdt:energyType>${electricity ? 'EL' : 'NG'}</cdt:energyType>
      <cdt:deliveryCategoryCode>conso</cdt:deliveryCategoryCode>
      <cdt:productCode>${x(input.productCode)}</cdt:productCode>
      <cdt:contractCategory>${x(profile.contractCategory)}</cdt:contractCategory>
      <cdt:subscriptionDate>${date(now)}</cdt:subscriptionDate>
      <cdt:subscriptionChannelCode>${ONLINE_CHANNEL}</cdt:subscriptionChannelCode>
      <cdt:contractStatusCode>a_signer</cdt:contractStatusCode>
      <cdt:deliveryModeCode>${input.deliveryMode}</cdt:deliveryModeCode>
      <cdt:contractualStartDate>${date(start)}</cdt:contractualStartDate>
      <cdt:durationCode>${x(input.durationMonths)}</cdt:durationCode>
      <cdt:instalmentPeriodicityCode>1</cdt:instalmentPeriodicityCode>
      <cdt:settlementPeriodicityCode>12</cdt:settlementPeriodicityCode>
      <cdt:allowIntermediateBill>false</cdt:allowIntermediateBill>
      <cdt:gridFeeStrategy>COMPUTED</cdt:gridFeeStrategy>
      <cdt:secondaryResidence>false</cdt:secondaryResidence>
      <cdt:billingGroupCode>${x(input.billingGroup)}</cdt:billingGroupCode>
    </ctr:detail>
    <ctr:invoicing>
      <inv:paymentModeCode>U</inv:paymentModeCode>
      <inv:holderFirstName>${x(input.bank.holderFirstName.toUpperCase())}</inv:holderFirstName>
      <inv:holderLastName>${x(input.bank.holderLastName.toUpperCase())}</inv:holderLastName>
      <inv:domiciliationStatusCode>active</inv:domiciliationStatusCode>
      <inv:ibanNumber>${x(iban)}</inv:ibanNumber>
      <inv:bicCode>${x(input.bank.bic.replace(/\s/g, ''))}</inv:bicCode>
      <inv:invoiceDeliveryModeCode>${input.deliveryMode}</inv:invoiceDeliveryModeCode>
      <inv:invoicingEmail>${x(input.holder.email)}</inv:invoicingEmail>
      <inv:paymentTermCode>15</inv:paymentTermCode>
      <inv:vatApplication>N</inv:vatApplication>
      <inv:languageCode>FR</inv:languageCode>
      <inv:address>
        <addr:addressStructureType>UNSTRUCTURED</addr:addressStructureType>
        <addr:countryCode>FR</addr:countryCode>
        <addr:postalCode>${x(inv.postcode)}</addr:postalCode>
        <addr:townName>${x(inv.city.toUpperCase())}</addr:townName>
        <addr:street>${x(inv.street.toUpperCase())}</addr:street>
        <addr:streetNumber>${x(inv.number.toUpperCase())}</addr:streetNumber>
        <addr:streetBox>${x((inv.complement ?? '').toUpperCase())}</addr:streetBox>
        <inv:invoicingFirstName>${x(input.holder.firstName.toUpperCase())}</inv:invoicingFirstName>
        <inv:invoicingLastName>${x(input.holder.lastName.toUpperCase())}</inv:invoicingLastName>
      </inv:address>
      <inv:simulationInvoiceReference>${x(pricing.invoiceReference)}</inv:simulationInvoiceReference>
    </ctr:invoicing>
    <ctr:customizedInformations>
      <cuf:contractUserField>
        <uf:code>saleprice.subscription</uf:code>
        <uf:value>${amount(pricing.subscription.amount, 2)}</uf:value>
      </cuf:contractUserField>
      <cuf:contractUserField>
        <uf:code>saleprice.subscriptionWithVAT</uf:code>
        <uf:value>${amount(pricing.subscription.ttc, 2)}</uf:value>
      </cuf:contractUserField>
      <cuf:contractUserField>
        <uf:code>saleprice.energy</uf:code>
        <uf:value>${amount(pricing.energyUnitPrice.amount, 5)}</uf:value>
      </cuf:contractUserField>
      <cuf:contractUserField>
        <uf:code>saleprice.energyWithVAT</uf:code>
        <uf:value>${amount(pricing.energyUnitPrice.ttc, 5)}</uf:value>
      </cuf:contractUserField>
      <cuf:contractUserField>
        <uf:code>MandatRgpdGrdf</uf:code>
        <uf:value>true</uf:value>
      </cuf:contractUserField>${
        input.partnerToken
          ? `
      <cuf:contractUserField>
        <uf:code>CodePartenaire</uf:code>
        <uf:value>${x(input.partnerToken)}</uf:value>
      </cuf:contractUserField>`
          : ''
      }
    </ctr:customizedInformations>
    <ctr:deliveryPoints>
      <dp:deliveryPoint>
        <dp:gsrn>${x(input.gsrn)}</dp:gsrn>
        <dp:direction>CONSUMPTION</dp:direction>
        <dp:gridOperatorGln>${x(input.gridOperatorGln)}</dp:gridOperatorGln>
        <dp:isAChangeOfOwnerShip>false</dp:isAChangeOfOwnerShip>
        <dp:slp>${x(profile.slp)}</dp:slp>
        <dp:readingFrequency>${readingFrequency(input)}</dp:readingFrequency>
        <dp:gridRate>${x(profile.gridRate)}</dp:gridRate>
        <dp:address>
          <addr:addressStructureType>UNSTRUCTURED</addr:addressStructureType>
          <addr:countryCode>FR</addr:countryCode>
          <addr:postalCode>${x(cons.postcode)}</addr:postalCode>
          <addr:townName>${x(cons.city)}</addr:townName>
          <addr:street>${x(cons.street)}</addr:street>
          <addr:streetNumber>${x(cons.number)}</addr:streetNumber>
          <addr:streetBox>${x(cons.complement ?? '')}</addr:streetBox>
        </dp:address>
        <dp:meterIsOpen>${input.meterCut ? 'false' : 'true'}</dp:meterIsOpen>
        <dp:isAMove>${input.changeSupplier ? 'false' : 'true'}</dp:isAMove>
        <dp:emptyHouse>${input.changeSupplier ? 'true' : 'false'}</dp:emptyHouse>
        <dp:brpCode>${x(input.brpCode)}</dp:brpCode>
        <dp:deliveryPointCategory>${x(profile.deliveryPointCategory ?? '')}</dp:deliveryPointCategory>
        <dp:forcedEstimates>
          <fe:forcedEstimate>
            <fe:forcedEstimateFromDate>${date(now)}</fe:forcedEstimateFromDate>
            <fe:forcedEstimateToDate>${date(nextYear)}</fe:forcedEstimateToDate>
            <fe:volumes>${volumes}
            </fe:volumes>
          </fe:forcedEstimate>
        </dp:forcedEstimates>${capacities}
        <dp:smartMeter>${input.smartMeter ? 'true' : 'false'}</dp:smartMeter>
        <dp:annualEstimate>
          <e:estimates>${estimates}
          </e:estimates>
        </dp:annualEstimate>
      </dp:deliveryPoint>
    </ctr:deliveryPoints>
  </v1:contract>
</v1:contracts>`;
}

/** Documents du contrat, dans l'ordre de la fusion (Document::getTypes) */
export const CONTRACT_DOCUMENTS = ['DEVIS', 'CPV', 'CGV', 'SEPA'] as const;
export type ContractDocument = (typeof CONTRACT_DOCUMENTS)[number];

/** POST document/v1/generateDocument : un document du contrat */
export function buildGenerateDocumentRequest(
  contractNumber: string,
  type: ContractDocument,
): string {
  return `<v1:documentParameter xmlns:v1="http://haulogy.net/haugazel/api/services/document/interfaces/v1"
                      xmlns:v11="http://haulogy.net/haugazel/model/common/userfield/v1"
                      xmlns:v12="http://haulogy.net/haugazel/model/eventuserfield/v1">
  <v1:contractNbr>${x(contractNumber)}</v1:contractNbr>
  <v1:eventTypeCode>${type}</v1:eventTypeCode>
</v1:documentParameter>`;
}

/** Statut du contrat après la signature (put_update_contract_status) */
export type ContractSignatureOutcome = 'refused' | 'signed';

export function contractStatusAfterSignature(input: {
  outcome: ContractSignatureOutcome;
  changeSupplier: boolean;
  meterCut: boolean;
}): string {
  if (input.outcome === 'refused') return 'a_signer';
  // Emménagement, ou compteur coupé : à vérifier avant la mise en service
  return !input.changeSupplier || input.meterCut ? 'a_verifier' : 'initialized';
}

/**
 * PUT contracts/v1/updateContracts : statut du contrat (si connu) et n° du
 * contrat Calinda (« transactionCertifier »)
 */
export function buildUpdateContractStatusRequest(input: {
  contractNumber: string;
  calindaContractId: string;
  /** Absent : seul le lien avec le contrat Calinda est enregistré */
  status?: string | null;
}): string {
  return `<ctr:contractsUpdate
    xmlns:uf="http://haulogy.net/haugazel/model/common/userfield/v1"
    xmlns:ctr="http://haulogy.net/haugazel/api/services/contract/interfaces/v1"
    xmlns:inv="http://haulogy.net/haugazel/model/contract/invoicing/v1">
  <ctr:contract>
    <ctr:contractNbr>${x(input.contractNumber)}</ctr:contractNbr>
    <ctr:detail>${optional('ctr:contractStatusCode', input.status)}</ctr:detail>
    <ctr:customizedInformations>
      <ctr:deleteAllBeforeUpdate>false</ctr:deleteAllBeforeUpdate>
      <ctr:customizedInformation>
        <uf:code>transactionCertifier</uf:code>
        <uf:value>${x(input.calindaContractId)}</uf:value>
        <ctr:actionType>insertOrUpdate</ctr:actionType>
      </ctr:customizedInformation>
    </ctr:customizedInformations>
  </ctr:contract>
</ctr:contractsUpdate>`;
}

/**
 * PUT contracts/v1/updateContracts : change l'offre d'un contrat existant
 * (produit, catégorie, référence de simulation et prix de vente), comme le
 * tunnel Symfony quand le client change d'offre (put_update_contract).
 */
export function buildUpdateContractOfferRequest(input: {
  contractNumber: string;
  productCode: string;
  contractCategory: string;
  pricing: SalePricing;
}): string {
  const field = (code: string, value: string) => `
      <v1:customizedInformation>
        <uf:code>${code}</uf:code>
        <uf:value>${value}</uf:value>
        <v1:actionType>insertOrUpdate</v1:actionType>
      </v1:customizedInformation>`;
  return `<v1:contractsUpdate
    xmlns:uf="http://haulogy.net/haugazel/model/common/userfield/v1"
    xmlns:inv="http://haulogy.net/haugazel/model/contract/invoicing/v1"
    xmlns:v1="http://haulogy.net/haugazel/api/services/contract/interfaces/v1">
  <v1:contract>
    <v1:contractNbr>${x(input.contractNumber)}</v1:contractNbr>
    <v1:detail>
      <v1:productCode>${x(input.productCode)}</v1:productCode>
      <v1:contractCategory>${x(input.contractCategory)}</v1:contractCategory>
    </v1:detail>
    <v1:invoicing>
      <inv:simulationInvoiceReference>${x(input.pricing.invoiceReference)}</inv:simulationInvoiceReference>
    </v1:invoicing>
    <v1:customizedInformations>
      <v1:deleteAllBeforeUpdate>false</v1:deleteAllBeforeUpdate>${field('saleprice.subscription', amount(input.pricing.subscription.amount, 2))}${field('saleprice.subscriptionWithVAT', amount(input.pricing.subscription.ttc, 2))}${field('saleprice.energy', amount(input.pricing.energyUnitPrice.amount, 5))}${field('saleprice.energyWithVAT', amount(input.pricing.energyUnitPrice.ttc, 5))}
    </v1:customizedInformations>
  </v1:contract>
</v1:contractsUpdate>`;
}
