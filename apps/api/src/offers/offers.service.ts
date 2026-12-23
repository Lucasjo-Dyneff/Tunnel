import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Offer } from '@tunnel/database';
import type {
  MissingOfferInfo,
  OfferEnergy,
  OfferProposalDto,
  SimulateOffersRequest,
  SimulateOffersResponse,
  SimulationProfileDto,
} from '@tunnel/shared';
import type { Env } from '../config/env.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { EnergycomClient } from './energycom/energycom.client.js';
import {
  isPointInactive,
  latestEstimate,
} from './energycom/energycom.parser.js';
import {
  HaugazelClient,
  HaugazelSimulationError,
} from './haugazel/haugazel.client.js';
import {
  parseSimulation,
  UnreadableSimulationError,
  type SimulationResult,
} from './haugazel/haugazel.parser.js';
import { buildSimulationRequest } from './haugazel/haugazel.xml.js';
import { OfferProbeService } from './offer-probe.service.js';
import { pickRecommended } from './recommendation.js';
import {
  electricityProfile,
  gasProfile,
  NON_RESIDENTIAL_CATEGORIES,
  optionFromGridRate,
  type TechnicalProfile,
} from './particulier-profile.js';

/** Profil prêt à simuler, ou statut qui arrête la simulation */
type Resolution =
  | {
      profile: TechnicalProfile;
      postcode: string;
      city: string;
      source: SimulationProfileDto['source'];
    }
  | {
      status: Exclude<
        SimulateOffersResponse['status'],
        'ok' | 'no_simulation_zone' | 'consumption_required'
      >;
    }
  | { status: 'consumption_required'; missing: MissingOfferInfo[] };

/** Valeur de la colonne offers.energy pour chaque énergie */
const DB_ENERGY: Record<OfferEnergy, string> = {
  electricity: 'electricite',
  gas: 'gaz',
};

/** Informations manquantes, dans l'ordre où le client les renseigne */
const MISSING_ORDER: MissingOfferInfo[] = ['power', 'address'];

/**
 * Consommation annuelle de gaz (kWh) quand le compteur n'en donne aucune
 * (emménagement, adresse seule, compteur sans relevé) : chauffage au gaz d'un
 * logement de moins de 200 m², l'usage type du tunnel Symfony
 * (GasEstimationType::ESTIMATE_CHOICES). À ajuster si le métier préfère une
 * autre hypothèse.
 */
const DEFAULT_GAS_KWH = 17_000;
const missingInfo = (flags: Partial<Record<MissingOfferInfo, boolean>>) =>
  MISSING_ORDER.filter((info) => flags[info]);

const round2 = (value: number) => Math.round(value * 100) / 100;

/**
 * TEMPORAIRE : n'écarte plus les offres dont les documents de contrat ne se
 * génèrent pas chez Haugazel (remise BIENVENUE24 mal configurée). Ces offres
 * s'affichent, mais leur signature échouera. Repasser à false pour rétablir.
 */
const SKIP_SIGNABLE_PROBE = false;

/**
 * Offres proposées et leur prix :
 * 1. offres de la table `offers` (back du tunnel) de l'énergie choisie et
 *    destinées aux particuliers (isProfessional à false), dans l'ordre du
 *    back-office : une offre créée ou modifiée en base apparaît tout de suite ;
 * 2. profil du logement : compteur (Energycom) ou consommation déclarée ;
 * 3. une simulation Haugazel par offre, uniquement pour le prix : une offre
 *    que Haugazel ne sait pas chiffrer est retirée (pas de prix à afficher) ;
 * 4. offre recommandée : la mieux adaptée au profil (recommendation.ts).
 */
@Injectable()
export class OffersService {
  private readonly logger = new Logger('Offers');

  constructor(
    private readonly prisma: PrismaService,
    private readonly haugazel: HaugazelClient,
    private readonly energycom: EnergycomClient,
    private readonly config: ConfigService<Env, true>,
    private readonly probe: OfferProbeService,
  ) {}

  async simulate(
    request: SimulateOffersRequest,
  ): Promise<SimulateOffersResponse> {
    const { energy } = request;

    const resolution =
      energy === 'electricity'
        ? await this.resolveElectricity(request)
        : await this.resolveGas(request);
    if ('status' in resolution) return { ...resolution, energy };

    const offers = await this.offersOf(energy);

    const today = new Date();
    const start = request.startDate ? new Date(request.startDate) : today;
    const supplierRef = this.config.get(
      energy === 'electricity'
        ? 'HAUGAZEL_ELEC_SUPPLIER_ID'
        : 'HAUGAZEL_GAS_SUPPLIER_ID',
      { infer: true },
    );

    // Une simulation par offre, en parallèle ; un échec ne retire que son offre
    const results = await Promise.allSettled(
      offers.map(async (offer) => {
        const invoiceXml = await this.haugazel.simulate(
          buildSimulationRequest({
            energy,
            productCode: offer.haugazelCode,
            supplierRef,
            profile: resolution.profile,
            postcode: resolution.postcode,
            city: resolution.city,
            start: start < today ? today : start,
            today,
          }),
        );
        return { invoiceXml, simulation: parseSimulation(invoiceXml) };
      }),
    );

    // Commune hors zone : aucune offre possible (NoSimulationZoneException)
    if (
      results.some(
        (result) =>
          result.status === 'rejected' &&
          result.reason instanceof HaugazelSimulationError &&
          result.reason.noSimulationZone,
      )
    ) {
      return { status: 'no_simulation_zone', energy };
    }

    const candidates = results.flatMap((result, index) => {
      if (result.status === 'fulfilled') {
        return [
          {
            offer: offers[index],
            invoiceXml: result.value.invoiceXml,
            proposal: this.toProposal(
              offers[index],
              result.value.simulation,
              resolution.profile.totalKwh,
            ),
          },
        ];
      }
      // Haugazel injoignable (502) : remonte tel quel ; un refus retire l'offre
      if (
        !(result.reason instanceof HaugazelSimulationError) &&
        !(result.reason instanceof UnreadableSimulationError)
      ) {
        throw result.reason;
      }
      this.logger.warn(
        `Offre ${offers[index].haugazelCode} écartée : ${String(result.reason)}`,
      );
      return [];
    });

    // Haugazel sait chiffrer une offre mais peut échouer à générer les documents
    // de son contrat (remise ou produit mal configuré). Chaque offre n'est
    // affichée que si ses documents se génèrent sur le contrat de test
    // (offer-probe.service.ts : aucun contrat créé par offre).
    const signable = await Promise.all(
      candidates.map(async ({ offer, invoiceXml }) =>
        !SKIP_SIGNABLE_PROBE
          ? this.probe.isSignable({
              energy,
              offer,
              profile: resolution.profile,
              postcode: resolution.postcode,
              city: resolution.city,
              meterNumber: request.meterNumber,
              invoiceXml,
            })
          : true,
      ),
    );
    const proposals = candidates
      .filter((_, index) => signable[index])
      .map(({ proposal }) => proposal);

    // Offre mise en avant : celle qui correspond le mieux au profil (prix,
    // prix fixe selon la consommation, engagement), voir recommendation.ts
    const recommended = pickRecommended(
      proposals,
      energy,
      resolution.profile.totalKwh,
    );
    if (recommended >= 0) proposals[recommended].recommended = true;

    return {
      status: 'ok',
      energy,
      profile: {
        source: resolution.source,
        power: resolution.profile.power,
        option:
          energy === 'electricity'
            ? resolution.profile.contractCategory === 'EL.BASE'
              ? 'BASE'
              : 'HPHC'
            : null,
        kwh: resolution.profile.totalKwh,
        postcode: resolution.postcode,
        city: resolution.city,
      },
      offers: proposals,
    };
  }

  /**
   * Offre choisie, profil du logement et facture simulée brute (XML) :
   * ce qu'il faut pour créer le contrat (module contracts). Mêmes règles que
   * simulate(), pour une seule offre ; offre inconnue ou profil incomplet →
   * statut d'échec.
   */
  async simulateChosenOffer(
    request: SimulateOffersRequest,
    haugazelCode: string,
  ): Promise<
    | {
        status: 'ok';
        offer: Offer;
        profile: TechnicalProfile;
        postcode: string;
        city: string;
        invoiceXml: string;
      }
    | {
        status:
          | 'meter_not_found'
          | 'not_eligible'
          | 'consumption_required'
          | 'offer_not_found';
      }
  > {
    const { energy } = request;
    const resolution =
      energy === 'electricity'
        ? await this.resolveElectricity(request)
        : await this.resolveGas(request);
    if ('status' in resolution) return { status: resolution.status };

    const offer = (await this.offersOf(energy)).find(
      (candidate) => candidate.haugazelCode === haugazelCode,
    );
    if (!offer) return { status: 'offer_not_found' as const };

    const today = new Date();
    const start = request.startDate ? new Date(request.startDate) : today;
    const invoiceXml = await this.haugazel.simulate(
      buildSimulationRequest({
        energy,
        productCode: offer.haugazelCode,
        supplierRef: this.config.get(
          energy === 'electricity'
            ? 'HAUGAZEL_ELEC_SUPPLIER_ID'
            : 'HAUGAZEL_GAS_SUPPLIER_ID',
          { infer: true },
        ),
        profile: resolution.profile,
        postcode: resolution.postcode,
        city: resolution.city,
        start: start < today ? today : start,
        today,
      }),
    );
    return {
      status: 'ok',
      offer,
      profile: resolution.profile,
      postcode: resolution.postcode,
      city: resolution.city,
      invoiceXml,
    };
  }

  /** Offres particulier du back du tunnel pour l'énergie, dans l'ordre du back-office */
  private offersOf(energy: OfferEnergy): Promise<Offer[]> {
    return this.prisma.offer.findMany({
      where: { energy: DB_ENERGY[energy], isProfessional: false },
      orderBy: { order: 'asc' },
    });
  }

  /**
   * Électricité. Changement de fournisseur avec un PDL : données du compteur
   * (Energycom), qui priment sur la saisie. Sinon (adresse, emménagement) :
   * puissance et option déclarées par le client.
   */
  private async resolveElectricity(
    request: SimulateOffersRequest,
  ): Promise<Resolution> {
    let meter = null;
    if (request.meterNumber && request.situation === 'change') {
      meter = (
        await this.energycom.deliveryPoint('electricity', request.meterNumber)
      ).point;
      if (!meter) return { status: 'meter_not_found' };
      if (meter.category && NON_RESIDENTIAL_CATEGORIES.has(meter.category)) {
        return { status: 'not_eligible' };
      }
    }

    const declared = request.electricity;
    const power = meter?.contractedCapacity ?? declared?.power;
    // Compteur sans option lisible : Base par défaut (DemandDataInitialiser.php)
    const option = meter
      ? (optionFromGridRate(meter.gridRate) ?? declared?.option ?? 'BASE')
      : declared?.option;
    const postcode = meter?.postcode ?? request.address?.postcode;
    const city = meter?.city ?? request.address?.city;
    const missing = missingInfo({
      power: !power || !option,
      address: !postcode || !city,
    });
    if (missing.length > 0 || !power || !option || !postcode || !city)
      return { status: 'consumption_required', missing };

    return {
      profile: electricityProfile({
        power,
        option,
        // Le compteur ne donne pas la consommation : estimée depuis la puissance
        kwh: meter ? null : declared?.kwh,
        meterGridRate: meter?.gridRate,
        meterCategory: meter?.category,
        meterCapacities: meter?.timeframeCapacities,
      }),
      postcode,
      city,
      source: meter ? 'meter' : 'declared',
    };
  }

  /**
   * Gaz. Avec un PCE : consommation et option tarifaire du distributeur
   * (Energycom), sauf compteur inactif ou en construction. Sinon :
   * consommation déclarée par le client.
   */
  private async resolveGas(
    request: SimulateOffersRequest,
  ): Promise<Resolution> {
    let meter = null;
    let meterKwh: number | null = null;
    if (request.meterNumber) {
      const information = await this.energycom.deliveryPoint(
        'gas',
        request.meterNumber,
      );
      meter = information.point;
      if (!meter) return { status: 'meter_not_found' };
      if (!isPointInactive(meter))
        meterKwh = latestEstimate(information.estimates)?.kwh ?? null;
    }

    // Jamais demandée au client : estimation du compteur, sinon consommation
    // par défaut
    const kwh = meterKwh ?? DEFAULT_GAS_KWH;
    const postcode = meter?.postcode ?? request.address?.postcode;
    const city = meter?.city ?? request.address?.city;
    const missing = missingInfo({ address: !postcode || !city });
    if (missing.length > 0 || !postcode || !city)
      return { status: 'consumption_required', missing };

    return {
      profile: gasProfile(kwh, meter?.gridRate),
      postcode,
      city,
      source: meterKwh !== null ? 'meter' : 'declared',
    };
  }

  private toProposal(
    offer: Offer,
    simulation: SimulationResult,
    totalKwh: number,
  ): OfferProposalDto {
    return {
      id: offer.id,
      name: offer.name,
      haugazelCode: offer.haugazelCode,
      info: offer.percentageInfo,
      description: offer.commercialDescription,
      durationMonths: offer.duration,
      yearlyTtc: simulation.totalTtc,
      // 11 mensualités puis une facture de régularisation (Simulation.php)
      monthlyTtc: round2(simulation.totalTtc / 11),
      subscriptionYearlyTtc: simulation.subscriptionTtc,
      consumptionYearlyTtc: simulation.consumptionTtc,
      kwhPriceTtc:
        totalKwh > 0
          ? Math.round((simulation.consumptionTtc / totalKwh) * 10000) / 10000
          : 0,
      discountYearlyTtc: simulation.discountTtc,
      recommended: false,
    };
  }
}
