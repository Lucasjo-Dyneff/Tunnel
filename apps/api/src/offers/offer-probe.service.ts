import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { OfferEnergy } from '@tunnel/shared';
import type { Offer } from '@tunnel/database';
import type { Env } from '../config/env.js';
import {
  buildCreateContractRequest,
  buildCreateCustomerRequest,
  buildGenerateDocumentRequest,
  buildUpdateContractOfferRequest,
  type ContractDocument,
} from '../contracts/haugazel/contract-requests.js';
import {
  parseCreatedContract,
  parseCreatedCustomer,
  parsePricing,
} from '../contracts/haugazel/contract-responses.js';
import {
  HaugazelClient,
  HaugazelRequestError,
} from './haugazel/haugazel.client.js';
import type { TechnicalProfile } from './particulier-profile.js';

/** Durée pendant laquelle le résultat du test d'une offre est réutilisé */
const CACHE_TTL_MS = 24 * 60 * 60_000;

export interface OfferProbeInput {
  energy: OfferEnergy;
  offer: Offer;
  profile: TechnicalProfile;
  postcode: string;
  city: string;
  /** N° de PDL / PCE du client s'il est connu, sinon un numéro de test */
  meterNumber?: string | null;
  /** Réponse de simulation de l'offre (prix repris dans le contrat de test) */
  invoiceXml: string;
}

/** Client fictif, créé une seule fois par processus puis réutilisé */
const PROBE_HOLDER = {
  gender: 'MO' as const,
  firstName: 'SONDE',
  lastName: 'VERIFICATION OFFRE',
  birthDate: '1980-01-01',
  email: 'sonde-offres@example.invalid',
  mobile: '0600000000',
};

type Verdict = 'signable' | 'refused' | 'inconclusive';

/**
 * Une offre se signe-t-elle vraiment ? Haugazel peut chiffrer une offre
 * (simulation) mais échouer à générer les documents de son contrat (remise
 * ou produit mal configuré). Le client ne le découvrirait qu'à la signature :
 * on le vérifie ici, pour chaque offre proposée.
 *
 * Aucun contrat n'est créé par offre : un seul contrat de test par énergie
 * (OFFER_PROBE_CONTRACT_ELEC / _GAS, sinon créé une fois au premier besoin) est
 * mis à jour avec le produit de l'offre, comme le fait le tunnel Symfony quand
 * le client change d'offre, puis un document est généré (OFFER_PROBE_DOCUMENTS,
 * CPV par défaut). Le contrat étant partagé, les tests d'une même énergie se
 * font l'un après l'autre.
 *
 * Un seul document suffit : les données du client, du compteur et de la banque
 * sont identiques pour toutes les offres du contrat de test ; seuls le produit,
 * les prix et la remise changent, et le document qui les reprend les exerce.
 *
 * Résultat gardé 24 h par offre. Le test ne dépend que de l'offre, pas du
 * logement du client.
 * - documents refusés par Haugazel → offre masquée ;
 * - changement de produit refusé → test impossible, offre affichée (on ne
 *   cache pas une offre sur un test qui n'a pas pu avoir lieu) ;
 * - Haugazel injoignable → offre masquée, sans mémorisation.
 */
@Injectable()
export class OfferProbeService {
  private readonly logger = new Logger('OfferProbe');
  private readonly cache = new Map<string, { verdict: Verdict; until: number }>();
  private readonly pending = new Map<string, Promise<boolean>>();
  /** Un test à la fois par énergie : le contrat de test est partagé */
  private readonly queues = new Map<OfferEnergy, Promise<unknown>>();
  private readonly contracts = new Map<OfferEnergy, Promise<string>>();
  private customer: Promise<string> | null = null;

  constructor(
    private readonly haugazel: HaugazelClient,
    private readonly config: ConfigService<Env, true>,
  ) {}

  async isSignable(input: OfferProbeInput): Promise<boolean> {
    if (!this.config.get('OFFER_PROBE_ENABLED', { infer: true })) return true;

    const key = `${input.energy}|${input.offer.haugazelCode}`;

    const cached = this.cache.get(key);
    if (cached && cached.until > Date.now()) return cached.verdict !== 'refused';

    // Plusieurs visiteurs en même temps : un seul test par offre
    const running = this.pending.get(key);
    if (running) return running;

    const previous = this.queues.get(input.energy) ?? Promise.resolve();
    const test = previous
      .catch(() => undefined)
      .then(() => this.probe(input, key))
      .finally(() => this.pending.delete(key));
    this.queues.set(input.energy, test);
    this.pending.set(key, test);
    return test;
  }

  private async probe(input: OfferProbeInput, key: string): Promise<boolean> {
    const code = input.offer.haugazelCode;

    let contractNumber: string;
    try {
      contractNumber = await this.probeContract(input);
    } catch (error) {
      this.logger.warn(
        `Offre ${code} masquée : contrat de test indisponible (${String(error)})`,
      );
      return false;
    }

    // 1. L'offre du contrat de test devient celle à vérifier
    try {
      await this.haugazel.call(
        'PUT',
        'contracts/v1/updateContracts',
        buildUpdateContractOfferRequest({
          contractNumber,
          productCode: code,
          contractCategory: input.profile.contractCategory,
          pricing: parsePricing(input.invoiceXml),
        }),
      );
    } catch (error) {
      if (error instanceof HaugazelRequestError) {
        this.logger.warn(
          `Offre ${code} affichée sans test : Haugazel refuse de changer le produit du contrat ${contractNumber} (${String(error)})`,
        );
        this.remember(key, 'inconclusive');
        return true;
      }
      this.logger.warn(`Offre ${code} masquée : test impossible (${String(error)})`);
      return false;
    }

    // 2. Document(s) du contrat : un seul suffit par défaut (le plus chargé en
    // données de l'offre), plusieurs sont générés en parallèle
    const documents = this.config.get('OFFER_PROBE_DOCUMENTS', { infer: true });
    const failed: { type?: ContractDocument } = {};
    try {
      await Promise.all(
        documents.map((type) =>
          this.haugazel
            .call(
              'POST',
              'document/v1/generateDocument',
              buildGenerateDocumentRequest(contractNumber, type),
            )
            .catch((error: unknown) => {
              failed.type ??= type;
              throw error;
            }),
        ),
      );
      this.remember(key, 'signable');
      return true;
    } catch (error) {
      const refused = error instanceof HaugazelRequestError;
      this.logger.warn(
        `Offre ${code} masquée : ${refused ? `document ${failed.type} refusé par Haugazel` : 'test impossible'} (${String(error)})`,
      );
      if (refused) this.remember(key, 'refused');
      return false;
    }
  }

  private remember(key: string, verdict: Verdict) {
    this.cache.set(key, { verdict, until: Date.now() + CACHE_TTL_MS });
  }

  /**
   * Contrat de test de l'énergie : celui de la configuration, sinon un contrat
   * créé une seule fois (son n° est journalisé pour le mettre en configuration
   * et ne plus en créer au prochain démarrage).
   */
  private probeContract(input: OfferProbeInput): Promise<string> {
    const configured = this.config.get(
      input.energy === 'electricity'
        ? 'OFFER_PROBE_CONTRACT_ELEC'
        : 'OFFER_PROBE_CONTRACT_GAS',
      { infer: true },
    );
    if (configured) return Promise.resolve(configured);

    let contract = this.contracts.get(input.energy);
    if (!contract) {
      contract = this.createProbeContract(input).catch((error: unknown) => {
        // Prochain test : nouvelle tentative
        this.contracts.delete(input.energy);
        throw error;
      });
      this.contracts.set(input.energy, contract);
    }
    return contract;
  }

  private async createProbeContract(input: OfferProbeInput): Promise<string> {
    const electricity = input.energy === 'electricity';
    const address = {
      number: '1',
      street: 'RUE DE LA SONDE',
      postcode: input.postcode,
      city: input.city,
    };

    this.customer ??= this.haugazel
      .call(
        'POST',
        'customers/v1/createCustomer',
        buildCreateCustomerRequest({ holder: { ...PROBE_HOLDER, address } }),
      )
      .then(
        (response) =>
          parseCreatedCustomer(response.toString('utf8')).customerNumber,
      )
      .catch((error: unknown) => {
        this.customer = null;
        throw error;
      });
    const customerNumber = await this.customer;

    const created = parseCreatedContract(
      (
        await this.haugazel.call(
          'POST',
          'contracts/v1/createContracts',
          buildCreateContractRequest({
            energy: input.energy,
            customerNumber,
            productCode: input.offer.haugazelCode,
            profile: input.profile,
            pricing: parsePricing(input.invoiceXml),
            durationMonths: input.offer.duration,
            startDate: new Date(),
            today: new Date(),
            gsrn: input.meterNumber ?? '00000000000000',
            changeSupplier: true,
            meterCut: false,
            smartMeter: true,
            consumptionAddress: address,
            invoicingAddress: address,
            holder: PROBE_HOLDER,
            bank: {
              iban: 'FR7630006000011234567890189',
              bic: 'BNPAFRPP',
              holderFirstName: PROBE_HOLDER.firstName,
              holderLastName: PROBE_HOLDER.lastName,
            },
            billingGroup: 5,
            gridOperatorGln: this.config.get(
              electricity
                ? 'HAUGAZEL_GRIDOPERATOR_ELEC'
                : 'ENERGYCOM_GRIDOPERATOR_GAS',
              { infer: true },
            ),
            brpCode: this.config.get(
              electricity ? 'BRP_CODE_ELEC' : 'BRP_CODE_GAS',
              { infer: true },
            ),
            deliveryMode: 'email',
          }),
        )
      ).toString('utf8'),
    );

    this.logger.warn(
      `Contrat de test ${created.contractNumber} créé (${input.energy}) : renseignez OFFER_PROBE_CONTRACT_${electricity ? 'ELEC' : 'GAS'}=${created.contractNumber} pour ne plus en créer au prochain démarrage`,
    );
    return created.contractNumber;
  }
}
