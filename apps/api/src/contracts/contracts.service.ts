import {
  BadGatewayException,
  Injectable,
  Logger,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type {
  CompleteSignatureRequest,
  CreateSignatureSessionRequest,
  CreateSignatureSessionResponse,
} from '@tunnel/shared';
import type { Env } from '../config/env.js';
import {
  HaugazelClient,
  HaugazelRequestError,
} from '../offers/haugazel/haugazel.client.js';
import { OffersService } from '../offers/offers.service.js';
import {
  CalindaClient,
  CalindaError,
  SignatureMode,
  type CalindaPerson,
} from './calinda/calinda.client.js';
import {
  buildCreateContractRequest,
  buildCreateCustomerRequest,
  buildGenerateDocumentRequest,
  buildUpdateContractStatusRequest,
  contractStatusAfterSignature,
  CONTRACT_DOCUMENTS,
  type PostalAddress,
} from './haugazel/contract-requests.js';
import {
  parseCreatedContract,
  parseCreatedCustomer,
  parsePricing,
  UnreadableHaugazelResponseError,
} from './haugazel/contract-responses.js';
import { mergePdfs } from './pdf-merger.js';

const GENDER_TO_CIVILITY = { MO: 'MONSIEUR', MA: 'MADAME' } as const;

const toPostal = (address: CreateSignatureSessionRequest['invoicingAddress']) =>
  ({
    number: address.number,
    street: address.street,
    postcode: address.postcode,
    city: address.city,
    complement: address.complement ?? null,
  }) satisfies PostalAddress;

/**
 * Signature du contrat d'un particulier, dans l'ordre du tunnel Symfony
 * (SignatureController, CalindaManager::createContractAndToken) :
 * 1. client et contrat Haugazel (statut « à signer ») ;
 * 2. documents du contrat générés par Haugazel puis fusionnés en un PDF ;
 * 3. client, contrat, signataire et jeton chez Calinda (Sell&Sign), PDF envoyé ;
 * 4. n° du contrat Calinda enregistré dans Haugazel (transactionCertifier).
 * Le front ouvre ensuite l'iframe de signature avec le jeton ; à son retour,
 * completeSignature() met à jour le statut du contrat.
 */
@Injectable()
export class ContractsService {
  private readonly logger = new Logger('Contracts');

  constructor(
    private readonly offers: OffersService,
    private readonly haugazel: HaugazelClient,
    private readonly calinda: CalindaClient,
    private readonly config: ConfigService<Env, true>,
  ) {}

  async createSignatureSession(
    request: CreateSignatureSessionRequest,
  ): Promise<CreateSignatureSessionResponse> {
    return this.guard(async () => {
      const { energy, holder } = request;
      const electricity = energy === 'electricity';

      // Profil du logement et prix : mêmes règles qu'à l'étape des offres
      const quote = await this.offers.simulateChosenOffer(
        {
          energy,
          situation: request.situation,
          partnerToken: request.partnerToken,
          meterNumber: request.meterNumber,
          address: request.address,
          startDate: request.startDate,
          electricity: request.electricity,
          gas: request.gas,
        },
        request.haugazelCode,
      );
      if (quote.status !== 'ok') {
        throw new UnprocessableEntityException(quote.status);
      }
      const pricing = parsePricing(quote.invoiceXml);

      // 1. Client et contrat Haugazel
      const { customerNumber } = parseCreatedCustomer(
        (
          await this.haugazel.call(
            'POST',
            'customers/v1/createCustomer',
            buildCreateCustomerRequest({
              holder: { ...holder, address: toPostal(request.invoicingAddress) },
            }),
          )
        ).toString('utf8'),
      );

      const created = parseCreatedContract(
        (
          await this.haugazel.call(
            'POST',
            'contracts/v1/createContracts',
            buildCreateContractRequest({
              energy,
              customerNumber,
              productCode: quote.offer.haugazelCode,
              profile: quote.profile,
              pricing,
              durationMonths: quote.offer.duration,
              startDate: request.startDate
                ? new Date(request.startDate)
                : new Date(),
              today: new Date(),
              gsrn: request.meterNumber,
              changeSupplier: request.situation === 'change',
              meterCut: request.meterState === 'cut',
              smartMeter: request.smartMeter ?? true,
              consumptionAddress: toPostal(request.consumptionAddress),
              invoicingAddress: toPostal(request.invoicingAddress),
              holder,
              bank: {
                iban: request.bank.iban,
                bic: request.bank.bic,
                holderFirstName:
                  request.bank.holderFirstName ?? holder.firstName,
                holderLastName: request.bank.holderLastName ?? holder.lastName,
              },
              billingGroup: request.billingDay,
              partnerToken: request.partnerToken,
              gridOperatorGln: electricity
                ? this.config.get('HAUGAZEL_GRIDOPERATOR_ELEC', { infer: true })
                : this.config.get('ENERGYCOM_GRIDOPERATOR_GAS', { infer: true }),
              brpCode: this.config.get(
                electricity ? 'BRP_CODE_ELEC' : 'BRP_CODE_GAS',
                { infer: true },
              ),
              deliveryMode: 'email',
            }),
          )
        ).toString('utf8'),
      );

      // 2. Documents du contrat, fusionnés dans l'ordre de CONTRACT_DOCUMENTS
      const documents = await Promise.all(
        CONTRACT_DOCUMENTS.map((type) =>
          this.haugazel.call(
            'POST',
            'document/v1/generateDocument',
            buildGenerateDocumentRequest(created.contractNumber, type),
          ),
        ),
      );
      const pdf = await mergePdfs(documents);

      // 3. Calinda : client, contrat, PDF, signataire, jeton
      const person: CalindaPerson = {
        customerNumber,
        civility: GENDER_TO_CIVILITY[holder.gender ?? 'MO'],
        firstName: holder.firstName,
        lastName: holder.lastName,
        email: holder.email,
        cellPhone: holder.mobile,
        phone: holder.phone ?? '',
        address1: `${request.consumptionAddress.number}, ${request.consumptionAddress.street}`,
        address2: request.consumptionAddress.complement ?? '',
        postalCode: request.consumptionAddress.postcode,
        city: request.consumptionAddress.city,
      };
      await this.calinda.createClient(person);
      const calindaContractId = await this.calinda.createContract(
        customerNumber,
      );
      await this.calinda.addContractProperty(
        calindaContractId,
        'type',
        request.situation === 'change' ? 'chf' : 'mes',
      );
      await this.calinda.addContractProperty(calindaContractId, 'canal', 'web');
      const uploadedId = await this.calinda.uploadContract(
        calindaContractId,
        pdf,
        `${created.contractNumber}.pdf`,
      );
      const signataireId = await this.calinda.createSignataire(person);
      const contractorId = await this.calinda.addSignataireToContract(
        signataireId,
        uploadedId,
        // Tunnel web : signature à l'écran (CalindaManager::createContractAndToken)
        SignatureMode.FACE_TO_FACE,
      );
      const token = await this.calinda.createTemporaryToken(
        customerNumber,
        uploadedId,
        contractorId,
      );

      // 4. Lien du contrat Haugazel avec le contrat Calinda
      await this.haugazel.call(
        'PUT',
        'contracts/v1/updateContracts',
        buildUpdateContractStatusRequest({
          contractNumber: created.contractNumber,
          calindaContractId: token.contractId,
        }),
      );

      return {
        status: 'ok' as const,
        contractNumber: created.contractNumber,
        token,
        signatureUrl: this.calinda.signatureUrl(token),
      };
    });
  }

  /**
   * Résultat de la signature annoncé par l'iframe : contrat « à signer »
   * (refus) ou prêt à être traité par le back-office (signé).
   */
  async completeSignature(request: CompleteSignatureRequest): Promise<void> {
    await this.guard(async () => {
      await this.haugazel.call(
        'PUT',
        'contracts/v1/updateContracts',
        buildUpdateContractStatusRequest({
          contractNumber: request.contractNumber,
          calindaContractId: request.calindaContractId,
          status: contractStatusAfterSignature({
            outcome: request.signed ? 'signed' : 'refused',
            changeSupplier: request.situation === 'change',
            meterCut: request.meterState === 'cut',
          }),
        }),
      );
    });
  }

  /** Erreurs des services externes → 502, sans exposer leur contenu */
  private async guard<T>(run: () => Promise<T>): Promise<T> {
    try {
      return await run();
    } catch (error) {
      if (
        error instanceof HaugazelRequestError ||
        error instanceof CalindaError ||
        error instanceof UnreadableHaugazelResponseError
      ) {
        this.logger.error(error.message);
        throw new BadGatewayException(
          'La création du contrat a échoué, réessayez dans un instant',
        );
      }
      throw error;
    }
  }
}
