"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import type {
  OfferEnergy,
  OfferProposalDto,
  SimulateOffersRequest,
  SimulateOffersResponse,
} from "@tunnel/shared";
import {
  ArrowRight,
  Check,
  FileText,
  Flame,
  Mail,
  RefreshCcw,
  SlidersHorizontal,
  Zap,
} from "lucide-react";
import Pin from "@/component/pin/pin";
import OfferCard from "@/component/offerCard/offerCard";
import Button from "@/component/button/button";
import StepSubmit from "@/component/stepSubmit/stepSubmit";
import GasUsageChoice from "@/component/gasUsageChoice/gasUsageChoice";
import { simulateOffers, type SimulateOffersResult } from "@/requests/backend";
import {
  usePersistentData,
  type SelectedOffer,
} from "@/provider/persistentData";
import {
  formatEuros,
  formatEurosCents,
  formatKwh,
  formatKwhPrice,
  maskMeter,
} from "./offer.format";
import { buildRequests, energiesOf } from "./offer.requests";
import "./offer.scss";

type OkResult = Extract<SimulateOffersResponse, { status: "ok" }>;

const ENERGY_LABEL: Record<OfferEnergy, string> = {
  electricity: "Électricité",
  gas: "Gaz",
};
const ENERGY_ICON = { electricity: Zap, gas: Flame } as const;

const durationLabel = (months: number) =>
  months < 0 ? "Sans engagement" : `Engagement ${months} mois`;

const toSelected = (offer: OfferProposalDto): SelectedOffer => ({
  id: offer.id,
  name: offer.name,
  haugazelCode: offer.haugazelCode,
  monthlyTtc: offer.monthlyTtc,
  yearlyTtc: offer.yearlyTtc,
});

export default function OfferFeature() {
  const { data, update } = usePersistentData();
  const energies = energiesOf(data.energy);

  // Consommation de gaz précisée sur cette page (compteur sans estimation)
  const [gasKwh, setGasKwh] = useState<number | null>(null);
  const [gasKwhDraft, setGasKwhDraft] = useState<number | null>(null);
  // Choix faits sur cette page, par énergie
  const [picked, setPicked] = useState<Partial<Record<OfferEnergy, string>>>(
    {},
  );
  const [activeEnergy, setActiveEnergy] = useState<OfferEnergy | null>(null);
  // « Réessayer » : demandes concernées et nombre de relances
  const [retried, setRetried] = useState<{ key: string | null; count: number }>(
    { key: null, count: 0 },
  );
  // Résultats calculés sur cette page, avec la demande qui les a produits
  const [fetched, setFetched] = useState<{
    key: string;
    results: Partial<Record<OfferEnergy, SimulateOffersResult>>;
  }>({ key: "", results: {} });

  // Clé des demandes : une nouvelle simulation dès qu'une réponse change
  const requestsKey = JSON.stringify(buildRequests(data, gasKwh));
  const fetchKey = `${requestsKey}#${retried.count}`;
  // Offres déjà calculées sur la page logement (« Voir mon prix ») pour ces
  // mêmes demandes, sauf si le client a demandé à réessayer
  const usesPreloaded =
    data.offerResults?.key === requestsKey && retried.key !== requestsKey;

  // Next garde cette page en mémoire quand on la quitte : les résultats sont
  // déduits de la demande en cours, jamais conservés d'une visite à l'autre
  // (sinon un nouveau PDL saisi au retour afficherait les anciens prix).
  // Absent pour une énergie tant que sa simulation est en cours.
  const results: Partial<Record<OfferEnergy, SimulateOffersResult>> =
    usesPreloaded
      ? (data.offerResults?.results ?? {})
      : fetched.key === fetchKey
        ? fetched.results
        : {};

  useEffect(() => {
    const requests = JSON.parse(requestsKey) as SimulateOffersRequest[];
    if (requests.length === 0 || usesPreloaded) return;
    let cancelled = false;

    for (const request of requests) {
      void simulateOffers(request).then((result) => {
        if (cancelled) return;
        setFetched((prev) => ({
          key: fetchKey,
          results: {
            ...(prev.key === fetchKey ? prev.results : {}),
            [request.energy]: result,
          },
        }));
      });
    }
    return () => {
      cancelled = true;
    };
  }, [requestsKey, fetchKey, usesPreloaded]);

  const retry = () => {
    setRetried((prev) => ({ key: requestsKey, count: prev.count + 1 }));
  };

  const okResult = (energy: OfferEnergy): OkResult | null => {
    const result = results[energy];
    return result?.status === "ok" ? result : null;
  };

  // Offre retenue par énergie, par ordre de priorité :
  // 1. celle choisie ici   2. celle sauvegardée (si elle est toujours proposée)
  // 3. la recommandée      4. aucune
  const selectedOf = (energy: OfferEnergy): OfferProposalDto | null => {
    const offers = okResult(energy)?.offers ?? [];
    const byId = (id?: string | null) =>
      offers.find((offer) => offer.id === id);
    return (
      byId(picked[energy]) ??
      byId(data.offers[energy]?.id) ??
      offers.find((offer) => offer.recommended) ??
      null
    );
  };

  const shownEnergy =
    activeEnergy ?? energies.find((energy) => selectedOf(energy)) ?? null;
  const shownOffer = shownEnergy ? selectedOf(shownEnergy) : null;
  const shownProfile = shownEnergy ? okResult(shownEnergy)?.profile : null;

  const selections = energies.map((energy) => selectedOf(energy));
  const allSelected =
    energies.length > 0 && selections.every((offer) => offer !== null);
  const monthlyTotal = selections.reduce(
    (sum, offer) => sum + (offer?.monthlyTtc ?? 0),
    0,
  );
  const yearlyTotal = selections.reduce(
    (sum, offer) => sum + (offer?.yearlyTtc ?? 0),
    0,
  );
  const offerCount = energies.reduce(
    (count, energy) => count + (okResult(energy)?.offers.length ?? 0),
    0,
  );

  const handleSubmit = () => {
    const electricity = selectedOf("electricity");
    const gas = selectedOf("gas");
    update({
      offers: {
        electricity: electricity ? toSelected(electricity) : null,
        gas: gas ? toSelected(gas) : null,
      },
    });
    // Navigation gérée par StepSubmit (étape suivante ou retour à la signature)
  };

  const submitGasUsage = () => {
    if (gasKwhDraft === null) return;
    // Nouvelle demande : les résultats en cours sont masqués jusqu'au calcul
    setGasKwh(gasKwhDraft);
    update({ gasKwh: gasKwhDraft });
  };

  if (energies.length === 0) {
    return (
      <div className="app-offer">
        <div className="app-offer-main">
          <div>
            <h1 className="dyneff-h1">Votre offre personnalisée</h1>
            <p className="dyneff-subtitle-m">
              Indiquez d’abord votre logement et votre énergie.
            </p>
            <Link href="/" className="dyneff-link app-offer-main-status__link">
              Commencer ma simulation <ArrowRight size={14} />
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="app-offer">
      <div className="app-offer-main">
        <div>
          <h1 className="dyneff-h1">Votre offre personnalisée</h1>

          {energies.map((energy) => (
            <section key={energy} className="app-offer-main-energy">
              <EnergyHeader
                energy={energy}
                result={okResult(energy)}
                meter={energy === "electricity" ? data.pdl : data.pce}
                showTitle={energies.length > 1}
              />
              <EnergyBody
                energy={energy}
                result={results[energy]}
                selectedId={selectedOf(energy)?.id ?? null}
                onSelect={(id) => {
                  setPicked((prev) => ({ ...prev, [energy]: id }));
                  setActiveEnergy(energy);
                }}
                onRetry={retry}
                gasKwhDraft={gasKwhDraft}
                onGasKwhDraft={setGasKwhDraft}
                onGasKwhSubmit={submitGasUsage}
              />
            </section>
          ))}
        </div>

        {shownOffer && shownProfile && shownEnergy && (
          <div className="app-offer-view">
            <div className="app-offer-view-detail">
              <div className="app-offer-view-detail-title">
                <h2 className="dyneff-h4">Détail de l’offre</h2>
                <Pin label={shownOffer.name} />
              </div>
              <div className="app-offer-view-detail-subscription">
                <p className="dyneff-p-s">
                  Abonnement
                  {shownProfile.power ? ` ${shownProfile.power} kVA` : ""}
                  {shownProfile.option
                    ? ` · option ${shownProfile.option === "BASE" ? "Base" : "Heures creuses"}`
                    : ""}
                </p>
                <span className="app-offer-view-detail-price">
                  {formatEurosCents(shownOffer.subscriptionYearlyTtc)} / an
                </span>
              </div>

              <div className="app-offer-view-detail-consumption">
                <div className="app-offer-view-detail-subscription">
                  <p className="dyneff-p-s">Consommation</p>
                  <span className="app-offer-view-detail-price">
                    {formatEurosCents(shownOffer.consumptionYearlyTtc)} / an
                  </span>
                </div>
                <span className="dyneff-p-xs">
                  {formatKwh(shownProfile.kwh)} ×{" "}
                  {formatKwhPrice(shownOffer.kwhPriceTtc)} en moyenne
                </span>
              </div>

              {shownOffer.discountYearlyTtc < 0 && (
                <div className="app-offer-view-detail-subscription app-offer-view-detail-discount">
                  <p className="dyneff-p-s">Remises</p>
                  <span className="app-offer-view-detail-price">
                    {formatEurosCents(shownOffer.discountYearlyTtc)}
                  </span>
                </div>
              )}

              <div className="app-offer-view-detail-total">
                <span className="app-offer-view-detail-total__text">
                  Total annuel estimé TTC
                </span>
                <span className="app-offer-view-detail-total__price">
                  {formatEuros(shownOffer.yearlyTtc)}
                </span>
              </div>

              <p className="app-offer-view-detail-ttc dyneff-p-xs">
                Prix TTC incluant acheminement, taxes et contributions, soit{" "}
                {formatEurosCents(shownOffer.monthlyTtc)} sur 11 mensualités
                puis une facture de régularisation.
              </p>

              {shownEnergy === "electricity" && (
                <>
                  <Link
                    href="/"
                    className="app-offer-view-detail-ttc__adjust dyneff-link dyneff-p-xs"
                  >
                    <SlidersHorizontal size={14} /> Ajuster ma puissance ou mon
                    option
                  </Link>
                  <p className="app-offer-view-detail-why dyneff-p-xs">
                    {shownProfile.source === "meter"
                      ? `Pourquoi ${shownProfile.power} kVA ? C’est la puissance souscrite sur votre compteur.`
                      : `Pourquoi ${shownProfile.power} kVA ? C’est la puissance que vous avez choisie.`}
                  </p>
                </>
              )}
            </div>

            <div className="app-offer-view-signature">
              <h2 className="dyneff-h4">Ce que vous signez</h2>

              <ul className="app-offer-view-signature-list">
                {[
                  shownOffer.info,
                  shownOffer.durationMonths < 0
                    ? "Sans engagement : résiliation gratuite à tout moment"
                    : `Engagement de ${shownOffer.durationMonths} mois`,
                  "14 jours de rétractation après signature",
                  "Mensualités ajustables, facture annuelle de régularisation",
                ]
                  .filter(Boolean)
                  .map((line) => (
                    <li
                      key={line}
                      className="app-offer-view-signature-list__li"
                    >
                      <Check
                        className="app-offer-view-signature-list__logo"
                        size={16}
                        color="#0fa678"
                      />
                      {line}
                    </li>
                  ))}
              </ul>
              {shownOffer.description && (
                <p className="dyneff-p-xs app-offer-view-signature-description">
                  {shownOffer.description}
                </p>
              )}

              <Button
                label="Fiche descriptive de l'offre (PDF)"
                variant="secondary"
                size="s"
                logo={FileText}
                className="app-offer-view-description"
              />
            </div>
          </div>
        )}

        {data.energy === "electricity" && (
          <div className="app-offer-main-info">
            <div className="app-offer-main-info-logo">
              <Flame size={16} />
            </div>
            <p className="app-offer-main-info-text dyneff-p-s">
              <span className="app-offer-main-info-text__energy">
                Vous avez aussi le gaz ?
              </span>{" "}
              Ajoutez-le, on retrouve votre compteur avec les mêmes
              informations.
            </p>
          </div>
        )}
      </div>

      <div className="app-offer-info">
        <div className="app-offer-info-container">
          <div className="app-offer-info-container-title">
            <h2 className="dyneff-h5">Votre choix</h2>
            <Zap size={16} color="#05688c" />
          </div>
          {energies.map((energy, index) => {
            const offer = selections[index];
            return (
              <p
                key={energy}
                className="app-offer-info-container-description dyneff-p-s"
              >
                {offer
                  ? `${offer.name} · ${ENERGY_LABEL[energy]}`
                  : `${ENERGY_LABEL[energy]} : en attente`}
              </p>
            );
          })}
          {allSelected && (
            <>
              <span className="dyneff-price">{formatEuros(monthlyTotal)}</span>
              <span className="dyneff-p-s"> / mois</span>
              <p className="dyneff-p-xs">
                soit {formatEuros(yearlyTotal)} TTC / an estimés
              </p>
            </>
          )}
          <StepSubmit
            next="/informations"
            onSave={handleSubmit}
            className="app-offer-info-container-btn"
            label={
              energies.length > 1
                ? "Je choisis ces offres"
                : "Je choisis cette offre"
            }
            size="m"
            logo={ArrowRight}
            logo_direction="right"
            disabled={!allSelected}
          />
          <p className="app-offer-info-container-commitment dyneff-p-xs">
            Sans frais de résiliation · 14 j de rétractation
          </p>
        </div>

        <div className="app-offer-info-container">
          <h2 className="dyneff-h5">Pas encore décidé ?</h2>

          <p className="app-offer-info-container-decided dyneff-p-xs">
            Recevez le récapitulatif et comparez tranquillement.
          </p>

          <Button
            label="Recevoir ce devis"
            size="m"
            logo={Mail}
            variant="secondary"
            className="app-offer-info-container-quote"
          />

          {offerCount > 1 && (
            <p className="app-offer-info-container-compare dyneff-link dyneff-p-xs">
              Comparer les {offerCount} offres en détail
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

/** Sous-titre et fiabilité de l'estimation pour une énergie */
function EnergyHeader({
  energy,
  result,
  meter,
  showTitle,
}: {
  energy: OfferEnergy;
  result: OkResult | null;
  meter: string;
  showTitle: boolean;
}) {
  const profile = result?.profile;
  const parts = [
    ENERGY_LABEL[energy],
    profile?.power ? `${profile.power} kVA` : null,
    profile?.option
      ? profile.option === "BASE"
        ? "Base"
        : "Heures creuses"
      : null,
    profile ? `${formatKwh(profile.kwh)} / an` : null,
    profile?.source === "meter" ? maskMeter(meter) : profile?.city,
  ].filter(Boolean);

  return (
    <>
      {showTitle && (
        <h2 className="dyneff-h4 app-offer-main-energy__title">
          {ENERGY_LABEL[energy]}
        </h2>
      )}
      <p className="dyneff-subtitle-m">{parts.join(" · ")}</p>

      {profile && (
        <div className="app-offer-main-reliability">
          {profile.source === "meter" ? (
            <>
              <Pin label="Fiabilité élevée" type="success" />
              <p className="dyneff-p-xs">
                basée sur les données de votre compteur
              </p>
              <div className="app-offer-main-reliability__progress app-offer-main-reliability__progress--80"></div>
            </>
          ) : (
            <>
              <Pin label="Fiabilité moyenne" type="incoming" />
              <p className="dyneff-p-xs">basée sur vos réponses</p>
              <div className="app-offer-main-reliability__progress app-offer-main-reliability__progress--60"></div>
            </>
          )}
        </div>
      )}
    </>
  );
}

/** Offres d'une énergie, ou message selon le résultat de la simulation */
function EnergyBody({
  energy,
  result,
  selectedId,
  onSelect,
  onRetry,
  gasKwhDraft,
  onGasKwhDraft,
  onGasKwhSubmit,
}: {
  energy: OfferEnergy;
  result: SimulateOffersResult | undefined;
  selectedId: string | null;
  onSelect: (id: string) => void;
  onRetry: () => void;
  gasKwhDraft: number | null;
  onGasKwhDraft: (kwh: number | null) => void;
  onGasKwhSubmit: () => void;
}) {
  if (result === undefined) {
    return (
      <p className="dyneff-p-s app-offer-main-status" role="status">
        Calcul de vos prix en cours…
      </p>
    );
  }

  if (result === null) {
    return (
      <div className="app-offer-main-status">
        <p className="dyneff-p-s">
          Le calcul de vos prix est momentanément indisponible.
        </p>
        <Button
          label="Réessayer"
          size="s"
          variant="secondary"
          logo={RefreshCcw}
          onClick={onRetry}
        />
      </div>
    );
  }

  switch (result.status) {
    case "ok":
      if (result.offers.length === 0) {
        return (
          <p className="dyneff-p-s app-offer-main-status">
            Aucune offre n’est disponible pour votre logement pour le moment. Un
            conseiller peut vous accompagner.
          </p>
        );
      }
      return (
        <ProposalList
          offers={result.offers}
          energy={energy}
          selectedId={selectedId}
          onSelect={onSelect}
        />
      );

    case "consumption_required":
      if (energy === "gas") {
        return (
          <div className="app-offer-main-status">
            <p className="dyneff-p-s">
              Votre compteur ne nous donne pas votre consommation de gaz.
              Indiquez votre usage pour calculer vos prix.
            </p>
            <GasUsageChoice value={gasKwhDraft} onChange={onGasKwhDraft} />
            <Button
              label="Calculer mes prix"
              size="m"
              logo={ArrowRight}
              logo_direction="right"
              disabled={gasKwhDraft === null}
              onClick={onGasKwhSubmit}
            />
          </div>
        );
      }
      return (
        <StatusWithLink text="Il nous manque la puissance, l’option tarifaire ou l’adresse de votre logement." />
      );

    case "meter_not_found":
      return (
        <StatusWithLink
          text={`Nous ne retrouvons pas ce compteur ${energy === "electricity" ? "électrique" : "de gaz"}. Vérifiez son numéro, ou estimez votre prix à partir de votre adresse.`}
        />
      );

    case "not_eligible":
      return (
        <p className="dyneff-p-s app-offer-main-status">
          Ce compteur dépasse 36 kVA : il relève d’une offre professionnelle. Un
          conseiller peut vous accompagner.
        </p>
      );

    case "no_simulation_zone":
      return (
        <StatusWithLink text="Nous ne pouvons pas encore fournir votre commune. Vérifiez l’adresse du logement." />
      );
  }
}

/**
 * Offres d'une énergie : la recommandée en premier quel que soit son prix,
 * puis les autres du prix annuel le plus élevé au plus bas
 */
function ProposalList({
  offers,
  energy,
  selectedId,
  onSelect,
}: {
  offers: OfferProposalDto[];
  energy: OfferEnergy;
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  const recommended = offers.find((offer) => offer.recommended) ?? null;
  const others = offers
    .filter((offer) => offer !== recommended)
    .sort((a, b) => b.yearlyTtc - a.yearlyTtc);

  const card = (offer: OfferProposalDto) => (
    <OfferCard
      key={offer.id}
      title={offer.name}
      subtitle={durationLabel(offer.durationMonths)}
      monthlyPrice={formatEuros(offer.monthlyTtc)}
      yearlyPrice={formatEuros(offer.yearlyTtc)}
      info={offer.info}
      icon={ENERGY_ICON[energy]}
      recommended={offer.recommended}
      selected={selectedId === offer.id}
      onSelect={() => onSelect(offer.id)}
    />
  );

  return (
    <div className="app-offer-main-proposals">
      {[...(recommended ? [recommended] : []), ...others].map(card)}
    </div>
  );
}

function StatusWithLink({ text }: { text: string }) {
  return (
    <div className="app-offer-main-status">
      <p className="dyneff-p-s">{text}</p>
      <Link href="/" className="dyneff-link app-offer-main-status__link">
        Modifier mes informations <ArrowRight size={14} />
      </Link>
    </div>
  );
}
