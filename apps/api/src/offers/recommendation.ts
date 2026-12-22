import type { OfferEnergy, OfferProposalDto } from '@tunnel/shared';

/**
 * Choix de l'offre recommandée : celle qui correspond le mieux au profil du
 * client, le prix étant le critère principal. Score sur 100, le plus haut
 * l'emporte ; à égalité, l'ordre du back-office départage.
 *
 * - Prix (70 pts) : 70 pour l'offre la moins chère, puis proportionnel
 *   (une offre 10 % plus chère obtient ~63,6).
 * - Prix fixe (jusqu'à 15 pts) : protège des hausses. Il pèse plus pour un
 *   gros consommateur, dont la facture y est plus exposée.
 * - Engagement (jusqu'à 15 pts) : plus il est court, plus le client garde
 *   sa liberté.
 *
 * Les valeurs sont regroupées ici pour être ajustées facilement.
 */
export const RECOMMENDATION_WEIGHTS = {
  price: 70,
  /** Prix fixe pour un gros consommateur / pour les autres */
  fixedPriceHighUsage: 15,
  fixedPrice: 2,
  /** Sans engagement / engagement ≤ 12 mois / au-delà */
  noCommitment: 15,
  shortCommitment: 8,
  longCommitment: 0,
} as const;

/**
 * Seuil « gros consommateur » (kWh/an) : au-delà, le logement est en général
 * chauffé avec cette énergie (chauffage gaz, chauffage électrique).
 */
export const HIGH_USAGE_KWH: Record<OfferEnergy, number> = {
  electricity: 8_000,
  gas: 10_000,
};

/** Offre à prix fixe : « -FIX- » dans son code Haugazel (ex. G-STD-FIX-SEREIN-PART) */
export const isFixedPrice = (offer: Pick<OfferProposalDto, 'haugazelCode'>) =>
  /-FIX-/i.test(offer.haugazelCode);

export function recommendationScore(
  offer: Pick<
    OfferProposalDto,
    'haugazelCode' | 'yearlyTtc' | 'durationMonths'
  >,
  context: { cheapestYearlyTtc: number; energy: OfferEnergy; totalKwh: number },
): number {
  const w = RECOMMENDATION_WEIGHTS;

  const price =
    offer.yearlyTtc > 0
      ? w.price * Math.min(1, context.cheapestYearlyTtc / offer.yearlyTtc)
      : 0;

  const highUsage = context.totalKwh >= HIGH_USAGE_KWH[context.energy];
  const stability = isFixedPrice(offer)
    ? highUsage
      ? w.fixedPriceHighUsage
      : w.fixedPrice
    : 0;

  const commitment =
    offer.durationMonths < 0
      ? w.noCommitment
      : offer.durationMonths <= 12
        ? w.shortCommitment
        : w.longCommitment;

  return price + stability + commitment;
}

/**
 * Index de l'offre recommandée parmi `offers` (dans l'ordre du back-office),
 * ou -1 s'il n'y a aucune offre.
 */
export function pickRecommended(
  offers: Pick<
    OfferProposalDto,
    'haugazelCode' | 'yearlyTtc' | 'durationMonths'
  >[],
  energy: OfferEnergy,
  totalKwh: number,
): number {
  const prices = offers.map((offer) => offer.yearlyTtc).filter((p) => p > 0);
  if (prices.length === 0) return offers.length > 0 ? 0 : -1;
  const context = {
    cheapestYearlyTtc: Math.min(...prices),
    energy,
    totalKwh,
  };

  let best = -1;
  let bestScore = -Infinity;
  offers.forEach((offer, index) => {
    const score = recommendationScore(offer, context);
    // Strictement supérieur : à égalité, la première (ordre du back-office) reste
    if (score > bestScore) {
      best = index;
      bestScore = score;
    }
  });
  return best;
}
