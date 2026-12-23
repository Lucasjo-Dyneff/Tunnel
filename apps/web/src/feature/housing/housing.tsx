"use client";

import Pin from "@/component/pin/pin";
import {
  ArrowRight,
  Check,
  Flame,
  Gauge,
  Info,
  MapPin,
  Moon,
  Phone,
  RefreshCcw,
  ShieldCheck,
  Sparkles,
  Sun,
  Zap,
} from "lucide-react";
import Card from "@/component/card/card";
import {
  ChangeEvent,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import type { MissingOfferInfo, OfferEnergy } from "@tunnel/shared";
import Input from "@/component/input/input";
import AddressSelect from "@/component/addressSelect/addressSelect";
import type { Address } from "@/component/addressSelect/address.types";
import Checkbox from "@/component/checkbox/checkbox";
import Button from "@/component/button/button";
import StepSubmit from "@/component/stepSubmit/stepSubmit";
import Bubble from "@/component/bubble/bubble";
import Modal from "@/component/modal/modal";
import MeterFound from "@/component/meterFound/meterFound";
import PowerSimulation from "./powerSimulation/powerSimulation";
import OffersLoading from "./offersLoading/offersLoading";
import OffersError from "./offersError/offersError";
import MissingInfo from "./missingInfo/missingInfo";
import { buildRequests } from "@/feature/offer/offer.requests";
import { POWER_STEPS } from "./powerSimulation/powerSimulation.calc";
import PartnerFromUrl from "./partnerFromUrl";
import {
  usePersistentData,
  type PersistentData,
} from "@/provider/persistentData";
import {
  checkMeter,
  findMeterAddress,
  getContentBlock,
  getMeterHousing,
  getMeterDetails,
  simulateOffers,
  type MeterCheck,
} from "@/requests/backend";
import "./housing.scss";

// Puissances souscrites proposées (kVA), pour l'électricité
const POWERS = POWER_STEPS;

// Recherche du compteur par adresse désactivée : la recherche Energycom
// (nature SEARCH) échoue côté Energycom (certificat vers Enedis, 404 chez
// GRDF). Repasser à true quand elle répond.
const ADDRESS_SEARCH_ENABLED = false;

// Ordre du parcours des informations manquantes au calcul des prix
const MISSING_ORDER: MissingOfferInfo[] = ["power", "gasUsage", "address"];

export default function Housing() {
  const [rgbpd, setRgpd] = useState(false);
  const [checkStepMandat, setCheckStepMandat] = useState(false);
  const { data } = usePersistentData();
  const { update } = usePersistentData();

  const [situation, setSituation] = useState<"change" | "movedIn" | null>(
    data.situation,
  );
  const [estimate, setEstimate] = useState<"address" | "meter" | null>(
    // Un choix « adresse » enregistré avant sa désactivation est oublié
    data.consumption === "address" && !ADDRESS_SEARCH_ENABLED
      ? null
      : data.consumption,
  );
  const [energy, setEnergy] = useState<"electricity" | "gas" | "dual" | null>(
    data.energy ?? null,
  );
  const [power, setPower] = useState<number | null>(data.power ?? null);
  const [tariffOption, setTariffOption] = useState<"base" | "hphc" | null>(
    data.tariffOption ?? null,
  );
  const [gasKwh, setGasKwh] = useState<number | null>(data.gasKwh ?? null);
  const [powerSimulationOpen, setPowerSimulationOpen] = useState(false);
  const [loadingOffers, setLoadingOffers] = useState(false);
  // Modale d'erreur : aucune offre disponible pour le logement
  const [noOfferOpen, setNoOfferOpen] = useState(false);
  // Parcours des informations manquantes au calcul des prix
  const [missingOpen, setMissingOpen] = useState(false);
  const [missingList, setMissingList] = useState<MissingOfferInfo[]>([]);
  const [missingRun, setMissingRun] = useState(0);
  // Informations déjà demandées par ce parcours : envoyées au calcul même en
  // changement de fournisseur (les données du compteur restent prioritaires)
  const [asked, setAsked] = useState<MissingOfferInfo[]>([]);
  // Next garde la page quittée en arrière-plan (état conservé) mais la
  // modale, rendue dans <body>, resterait visible : on la ferme quand la page
  // est masquée, c'est-à-dire dès que la page des offres s'affiche
  useLayoutEffect(() => () => setLoadingOffers(false), []);
  const [powerSimulationRun, setPowerSimulationRun] = useState(0);
  const openPowerSimulation = () => {
    setPowerSimulationRun((run) => run + 1);
    setPowerSimulationOpen(true);
  };

  const [commissioning, setCommissioning] = useState<string | null>(null);
  const [stepMandat, setStepMandat] = useState("");
  const [legalNotices, setLegalNotices] = useState("");

  const [form, setForm] = useState<{
    firstName: string;
    lastName: string;
    address: Address | null;
    pdl: string;
    pce: string;
  }>({
    firstName: data.firstName || "",
    lastName: data.lastName || "",
    address: data.address || null,
    pdl: data.pdl || "",
    pce: data.pce || "",
  });

  const needsPdl = energy === "electricity" || energy === "dual";
  const needsPce = energy === "gas" || energy === "dual";
  // Changement de fournisseur : puissance, option et consommation viennent du
  // compteur (Energycom). Le client ne les déclare qu'en cas d'emménagement.
  const declaresUsage = situation === "movedIn";
  const needsPower = needsPdl && declaresUsage;
  // Emménagement : le compteur électrique n'est pas interrogé, la commune du
  // logement est demandée en plus du n° de PDL
  const needsMovedInAddress =
    estimate === "meter" && situation === "movedIn" && needsPdl;
  const needsAddress = estimate === "address" || needsMovedInAddress;
  const isMeterNumber = (value: string) =>
    value.replace(/\D/g, "").length === 14;

  // Changement de fournisseur : chaque PDL / PCE complet est vérifié chez le
  // distributeur (Energycom). Emménagement : aucune demande n'est faite.
  const checksMeters = situation === "change" && estimate === "meter";
  const meterKey = (meterEnergy: OfferEnergy, value: string) =>
    `${meterEnergy}:${value.replace(/\D/g, "")}`;
  // Résultat par compteur (« energie:numéro ») ; absent = vérification en cours
  const [meterChecks, setMeterChecks] = useState<Record<string, MeterCheck>>(
    {},
  );
  // Compteurs déjà demandés, pour n'interroger qu'une fois chaque numéro
  const requestedMeters = useRef(new Set<string>());
  // Adresse du logement de chaque compteur trouvé, au format de l'API adresse
  const [meterHousings, setMeterHousings] = useState<
    Record<string, Address | null>
  >({});

  const metersToCheck = checksMeters
    ? [
        needsPdl && isMeterNumber(form.pdl)
          ? meterKey("electricity", form.pdl)
          : null,
        needsPce && isMeterNumber(form.pce) ? meterKey("gas", form.pce) : null,
      ].filter((key): key is string => key !== null)
    : [];
  const metersToCheckKey = metersToCheck.join("|");

  useEffect(() => {
    if (!metersToCheckKey) return;
    for (const key of metersToCheckKey.split("|")) {
      if (requestedMeters.current.has(key)) continue;
      requestedMeters.current.add(key);
      const [meterEnergy, meterNumber] = key.split(":") as [
        OfferEnergy,
        string,
      ];
      void checkMeter(meterEnergy, meterNumber).then((result) => {
        // Vérification impossible : un nouvel essai reste possible plus tard
        if (result === null) requestedMeters.current.delete(key);
        setMeterChecks((prev) => ({ ...prev, [key]: result }));
        // Compteur trouvé : on récupère l'adresse du logement
        if (result?.status === "found") {
          void getMeterHousing(meterEnergy, meterNumber).then((housing) =>
            setMeterHousings((prev) => ({ ...prev, [key]: housing })),
          );
        }
      });
    }
  }, [metersToCheckKey]);

  // Électricité d'abord (metersToCheck est dans cet ordre)
  const meterHousing =
    metersToCheck.map((key) => meterHousings[key]).find(Boolean) ?? null;

  // Dès qu'un compteur est trouvé, son adresse est enregistrée dans les
  // données persistantes (sans attendre la validation de la page)
  useEffect(() => {
    if (meterHousing && meterHousing.id !== data.address?.id) {
      update({ address: meterHousing });
    }
    // update change à chaque rendu : seule la nouvelle adresse relance l'effet
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meterHousing?.id]);

  /** État affiché sous le champ PDL / PCE */
  const meterField = (
    meterEnergy: OfferEnergy,
    value: string,
    hint: string,
  ): { status: "success" | "error" | "info"; message: string } => {
    if (!isMeterNumber(value)) return { status: "info", message: hint };
    if (!checksMeters) return { status: "success", message: hint };
    const key = meterKey(meterEnergy, value);
    if (!(key in meterChecks)) {
      return { status: "info", message: "Vérification du compteur en cours…" };
    }
    switch (meterChecks[key]?.status) {
      case "found":
        return { status: "success", message: "Compteur trouvé." };
      case "not_found":
        return {
          status: "error",
          message:
            meterEnergy === "electricity"
              ? "Ce PDL est introuvable chez Enedis. Vérifiez le numéro."
              : "Ce PCE est introuvable chez GRDF. Vérifiez le numéro.",
        };
      case "not_eligible":
        return {
          status: "error",
          message:
            "Ce compteur dépasse 36 kVA : il relève d'une offre professionnelle.",
        };
      default:
        return {
          status: "info",
          message:
            "Vérification impossible pour le moment. Vous pouvez tout de même continuer.",
        };
    }
  };

  // Compteurs trouvés, affichés sous le nom et le prénom
  const foundMeters = metersToCheck.flatMap((key) => {
    const check = meterChecks[key];
    return check?.status === "found" ? [check.meter] : [];
  });

  // Bloque la validation tant qu'un compteur est en cours de vérification,
  // introuvable ou non éligible (une vérification impossible ne bloque pas)
  const meterBlocked = metersToCheck.some((key) =>
    !(key in meterChecks)
      ? true
      : meterChecks[key]?.status === "not_found" ||
        meterChecks[key]?.status === "not_eligible",
  );

  const formatPdl = (raw: string) =>
    raw
      .replace(/\D/g, "")
      .slice(0, 14)
      .replace(/(\d{4})(?=\d)/g, "$1 ");

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    const { name } = event.target;
    const value =
      name === "pdl" || name === "pce"
        ? formatPdl(event.target.value)
        : event.target.value;
    setForm((prev) => ({ ...prev, [name]: value }));
  };

  // AddressSelect renvoie l'adresse choisie (ou null), pas un événement d'input
  const handleAddressChange = (address: Address | null) => {
    setForm((prev) => ({ ...prev, address }));
  };

  /**
   * Enregistre la page et calcule les offres. Renvoie false (on reste sur la
   * page) s'il manque une information au calcul : le parcours la demande,
   * puis rappelle cette fonction. Navigation gérée par StepSubmit.
   */
  const saveAndPrice = async (
    declared: MissingOfferInfo[],
    edit = false,
  ): Promise<boolean> => {
    setMissingOpen(false);
    setLoadingOffers(true);
    try {
      // Changement de fournisseur : données des compteurs lues chez le
      // distributeur, enregistrées avec le reste de la page
      const [electricityMeter, gasMeter] = checksMeters
        ? await Promise.all([
            needsPdl ? getMeterDetails("electricity", form.pdl) : null,
            needsPce ? getMeterDetails("gas", form.pce) : null,
          ])
        : [null, null];

      const meterAddress = (electricityMeter ?? gasMeter)?.address;
      const meterHousing = meterAddress
        ? await findMeterAddress(meterAddress)
        : null;

      // Puissance (kVA) et option : celles du compteur quand il les donne
      // (changement de fournisseur), sinon celles déclarées par le client.
      // Enregistrées dans les données persistantes, comme les offres qui
      // en sont calculées.
      const declaresPower = needsPower || declared.includes("power");
      const meterOption =
        electricityMeter?.option === "BASE"
          ? "base"
          : electricityMeter?.option === "HPHC"
            ? "hphc"
            : null;

      const patch: Partial<PersistentData> = {
        firstName: form.firstName,
        lastName: form.lastName,
        address:
          meterHousing ??
          (needsAddress || declared.includes("address") ? form.address : null),
        // On ne garde que les numéros utiles à l'énergie choisie
        pdl: estimate === "meter" && needsPdl ? form.pdl : "",
        pce: estimate === "meter" && needsPce ? form.pce : "",
        situation,
        consumption: estimate,
        energy,
        power: electricityMeter?.power ?? (declaresPower ? power : null),
        tariffOption: meterOption ?? (declaresPower ? tariffOption : null),
        // Consommation de gaz : plus demandée sur cette page, seulement par le
        // parcours des informations manquantes si le calcul en a besoin
        gasKwh: declared.includes("gasUsage") ? gasKwh : null,
        meters: { electricity: electricityMeter, gas: gasMeter },
      };

      // Offres calculées ici, avec les réponses qui vont être enregistrées :
      // la page des offres les affiche directement, sans nouveau calcul
      const requests = buildRequests({ ...data, ...patch }, null);
      const results = await Promise.all(requests.map(simulateOffers));

      // Information manquante (compteur sans puissance, sans consommation…) :
      // le parcours la demande avant d'afficher les offres
      const missing = MISSING_ORDER.filter((info) =>
        results.some(
          (result) =>
            result?.status === "consumption_required" &&
            result.missing.includes(info),
        ),
      );
      // Mode édition (retour à la signature) : pas de parcours, la page est
      // enregistrée telle quelle
      if (missing.length > 0 && !edit) {
        setLoadingOffers(false);
        setAsked((prev) =>
          MISSING_ORDER.filter(
            (info) => prev.includes(info) || missing.includes(info),
          ),
        );
        setMissingList(missing);
        setMissingRun((run) => run + 1);
        setMissingOpen(true);
        return false;
      }

      // Aucune offre pour ce logement (commune non desservie ou offres toutes
      // écartées) : on reste sur la page et on prévient le client
      const noOffer = results.every(
        (result) =>
          result?.status === "no_simulation_zone" ||
          (result?.status === "ok" && result.offers.length === 0),
      );
      if (noOffer) {
        setLoadingOffers(false);
        setNoOfferOpen(true);
        return false;
      }

      update({
        ...patch,
        offerResults: {
          key: JSON.stringify(requests),
          results: Object.fromEntries(
            requests.map((request, index) => [request.energy, results[index]]),
          ),
        },
      });
      // La modale reste affichée jusqu'à l'affichage de la page suivante
      // (fermée par l'effet ci-dessous quand cette page est quittée)
      return true;
    } catch (error) {
      setLoadingOffers(false);
      throw error;
    }
  };

  const energyChoices = async (choice: "electricity" | "gas" | "dual") => {
    setEnergy(choice);

    let reference;

    switch (choice) {
      case "gas":
        reference = "gas_off_or_reason_mes";
        break;
      case "electricity":
        reference = "mes.info.enedis";
        break;
      case "dual":
        reference = "mes.info.dual";
        break;
      default:
        break;
    }

    if (reference) {
      const result = await getContentBlock(reference);
      setCommissioning(result?.content ?? null);
    } else {
      setCommissioning(null);
    }
  };

  useEffect(() => {
    const fetch = async () => {
      const [mandat, legal_Notices] = await Promise.all([
        getContentBlock("step1.mandat"),
        getContentBlock("mentions.legales"),
      ]);
      setStepMandat(mandat?.content ?? "");
      setLegalNotices(legal_Notices?.content ?? "");
    };

    fetch();
  }, []);

  return (
    <div className="app-housing">
      <PartnerFromUrl />
      <div className="app-housing-main">
        <div className="app-housing-main-title">
          <div className="app-housing-main-title__content">
            <h1 className="dyneff-h1">Trouvons votre compteur</h1>
            <p className="dyneff-subtitle-l">
              30 secondes, sans avoir besoin de votre facture.
            </p>
            <Pin
              label="Données sécurisée"
              type="success"
              logo={ShieldCheck}
              className="app-housing-main-title__pin"
            />
          </div>
        </div>

        <div className="app-housing-main-step">
          <h2 className="dyneff-h4">Votre situation</h2>
          <div className="app-housing-main-step-container">
            <Card
              title="Je change de fournisseur"
              subtitle="Sans coupure, sans déplacement"
              logo={RefreshCcw}
              active={situation === "change"}
              onClick={() => setSituation("change")}
            />
            <Card
              title="J'emménage"
              subtitle="Mise en service à votre date"
              logo={MapPin}
              active={situation === "movedIn"}
              onClick={() => {
                setSituation("movedIn");
                if (estimate === "address") setEstimate(null);
              }}
            />
          </div>

          <h2 className="dyneff-h4">Quelle énergie ?</h2>
          <p className="dyneff-p-xs app-housing-main-step-p">
            Vous pouvez souscrire aux deux en une seule démarche.
          </p>
          <div className="app-housing-main-step-container">
            <Card
              title="Électricité"
              subtitle="Compteur Linky"
              logo={Zap}
              active={energy === "electricity"}
              onClick={() => energyChoices("electricity")}
            />
            <Card
              title="Gaz"
              subtitle="Compteur gaz"
              logo={Flame}
              active={energy === "gas"}
              onClick={() => energyChoices("gas")}
            />
            <Card
              title="Les deux"
              subtitle="Électricité + Gaz"
              logo={Sparkles}
              active={energy === "dual"}
              onClick={() => energyChoices("dual")}
            />
          </div>
          {commissioning && situation === "movedIn" && (
            <div className="dyneff-p-xs app-housing-main-step-container-fees">
              <Info size={14} />
              <div
                className="dyneff-p-xs app-housing-main-step-container-fees__p"
                dangerouslySetInnerHTML={{ __html: commissioning }}
              />
            </div>
          )}

          {needsPower && (
            <>
              <h2 className="dyneff-h4">Puissance à souscrire</h2>
              <p className="dyneff-p-xs app-housing-main-step-p">
                Choisissez la puissance adaptée à vos équipements électriques.
              </p>
              <div
                className="app-housing-main-step-power"
                role="radiogroup"
                aria-label="Puissance à souscrire"
              >
                {POWERS.map((kva) => (
                  <button
                    key={kva}
                    type="button"
                    role="radio"
                    aria-checked={power === kva}
                    className={`app-housing-main-step-power__option ${
                      power === kva
                        ? "app-housing-main-step-power__option--selected"
                        : ""
                    }`}
                    onClick={() => setPower(kva)}
                  >
                    {kva}
                    <span className="app-housing-main-step-power__unit">
                      kVA
                    </span>
                  </button>
                ))}
              </div>

              <h3 className="dyneff-label app-housing-main-step-subtitle">
                Option tarifaire
              </h3>
              <div className="app-housing-main-step-container">
                <Card
                  title="Base"
                  subtitle="Même prix du kWh toute la journée"
                  logo={Sun}
                  active={tariffOption === "base"}
                  onClick={() => setTariffOption("base")}
                />
                <Card
                  title="Heures creuses"
                  subtitle="kWh moins cher aux heures creuses"
                  logo={Moon}
                  active={tariffOption === "hphc"}
                  onClick={() => setTariffOption("hphc")}
                />
              </div>
              <p className="dyneff-p-xs app-housing-main-step-power-help">
                Du mal à choisir votre puissance ?{" "}
                <button
                  type="button"
                  className="dyneff-link"
                  aria-haspopup="dialog"
                  onClick={openPowerSimulation}
                >
                  Faites une simulation en 30 secondes
                  <ArrowRight size={14} />
                </button>
              </p>
            </>
          )}

          {energy !== null && (
            <>
              <h2 className="dyneff-h4">
                Estimation de votre consommation depuis
              </h2>
              <p className="dyneff-p-xs app-housing-main-step-p">
                Le compteur donne l'estimation la plus juste. L'adresse suffit
                pour démarrer.
              </p>
              <div className="app-housing-main-step-container">
                <Card
                  title="Votre adresse"
                  subtitle={
                    ADDRESS_SEARCH_ENABLED
                      ? "On retrouve votre compteur"
                      : "Bientôt disponible"
                  }
                  logo={MapPin}
                  active={estimate === "address"}
                  disabled={!ADDRESS_SEARCH_ENABLED || situation === "movedIn"}
                  onClick={() => setEstimate("address")}
                />

                <Card
                  title="Votre compteur"
                  subtitle="J'ai mon numéro PDL/PRM"
                  logo={Flame}
                  active={estimate === "meter"}
                  onClick={() => setEstimate("meter")}
                />
              </div>
              {estimate === "address" ? (
                <AddressSelect
                  label="Adresse du logement"
                  size="m"
                  placeholder="12 rue des Oliviers, 34000 Montpellier"
                  value={form.address}
                  onChange={handleAddressChange}
                />
              ) : (
                estimate === "meter" && (
                  <div className="app-housing-main-step-meters">
                    {needsPdl && (
                      <Input
                        label="Numéro de compteur électricité (PDL/PRM)"
                        {...meterField(
                          "electricity",
                          form.pdl,
                          "14 chiffres, indiqués sur votre facture ou votre compteur.",
                        )}
                        logo={Gauge}
                        size="m"
                        placeholder="1234 5678 9012 34"
                        name="pdl"
                        value={form.pdl}
                        onChange={handleChange}
                      />
                    )}
                    {needsPce && (
                      <Input
                        label="Numéro de compteur gaz (PCE)"
                        {...meterField(
                          "gas",
                          form.pce,
                          "14 chiffres, indiqués sur votre facture ou votre compteur gaz.",
                        )}
                        logo={Flame}
                        size="m"
                        placeholder="1234 5678 9012 34"
                        name="pce"
                        value={form.pce}
                        onChange={handleChange}
                      />
                    )}
                    {needsMovedInAddress && (
                      <AddressSelect
                        label="Adresse du logement"
                        size="m"
                        placeholder="12 rue des Oliviers, 34000 Montpellier"
                        value={form.address}
                        onChange={handleAddressChange}
                      />
                    )}
                  </div>
                )
              )}

              {(estimate === "meter" || estimate === "address") && (
                <>
                  <div className="app-housing-main-step-input">
                    <Input
                      label="Prénom"
                      size="m"
                      status={form.firstName.length > 0 ? "success" : "info"}
                      placeholder="Jean"
                      name="firstName"
                      value={form.firstName}
                      onChange={handleChange}
                    />
                    <Input
                      label="Nom"
                      size="m"
                      status={form.lastName.length > 0 ? "success" : "info"}
                      placeholder="Martin"
                      name="lastName"
                      value={form.lastName}
                      onChange={handleChange}
                    />
                  </div>
                  {foundMeters.length > 0 && (
                    <div className="app-housing-main-step-found">
                      {foundMeters.map((meter) => (
                        <MeterFound
                          key={meter.energy}
                          meter={meter}
                          // Le client ne reconnaît pas son logement : on vide
                          // le numéro pour qu'il le corrige
                          onReject={() =>
                            setForm((prev) => ({
                              ...prev,
                              [meter.energy === "electricity" ? "pdl" : "pce"]:
                                "",
                            }))
                          }
                        />
                      ))}
                    </div>
                  )}
                </>
              )}
            </>
          )}

          <div className="app-housing-main-step-rgbpd">
            <Checkbox
              className="app-housing-main-step-rgbpd__check"
              checked={rgbpd}
              onChange={setRgpd}
            />

            <p
              className="app-housing-main-step-rgbpd__btn dyneff-p-s"
              onClick={() => setRgpd(!rgbpd)}
            >
              Je reconnais avoir lu et accepté les conditions générales
              d'utilisation et la politique de confidentialité de Dyneff. Les
              documents sont accessibles sur notre page Conditions Générales
              d'utilisation et sur notre page Politique de Confidentialité.
            </p>
          </div>

          <div className="app-housing-main-step-rgbpd">
            <Checkbox
              className="app-housing-main-step-rgbpd__check"
              checked={checkStepMandat}
              onChange={setCheckStepMandat}
            />

            <p
              className="app-housing-main-step-rgbpd__btn dyneff-p-s"
              onClick={() => setCheckStepMandat(!checkStepMandat)}
            >
              {stepMandat}
            </p>
          </div>
          <div className="app-housing-main-step-rgbpd-footer">
            <p className="app-housing-main-step-rgbpd-footer__question dyneff-p-s">
              Pas de compteur trouvé ? Estimer en 4 questions
            </p>
            <StepSubmit
              label="Voir mon prix"
              logo={ArrowRight}
              logo_direction="right"
              size="l"
              next="/offres"
              onSave={({ edit }) => saveAndPrice(asked, edit)}
              disabled={
                energy === null ||
                situation === null ||
                estimate === null ||
                (needsPower && (power === null || tariffOption === null)) ||
                (needsAddress && form.address === null) ||
                !(form.firstName.length > 0) ||
                !(form.lastName.length > 0) ||
                (estimate === "meter" &&
                  ((needsPdl && !isMeterNumber(form.pdl)) ||
                    (needsPce && !isMeterNumber(form.pce)))) ||
                meterBlocked ||
                !rgbpd ||
                !checkStepMandat
              }
            />
          </div>
        </div>
      </div>
      <div className="app-housing-info">
        <div className="app-housing-info-global">
          <div className="app-housing-info-global-bloc">
            <div className="app-housing-info-global-bloc-title">
              <h2 className="dyneff-h5">Votre simulation</h2>
              <Pin label="En cours" type="incoming" />
            </div>
            <div className="app-housing-info-global-bloc-element">
              <div className="app-housing-info-simulation">
                <div className="app-housing-info-simulation-logo">
                  <RefreshCcw size={14} />
                </div>
                <span className="app-housing-info-simulation__element dyneff-p-s">
                  {situation === "change"
                    ? "Changement de fournisseur"
                    : situation === "movedIn"
                      ? "J'emménage"
                      : "━━"}
                </span>
              </div>

              <div className="app-housing-info-simulation">
                <div className="app-housing-info-simulation-logo">
                  <Zap size={14} />
                </div>
                <span className="app-housing-info-simulation__element dyneff-p-s">
                  {energy === "electricity"
                    ? "Électricité"
                    : energy === "gas"
                      ? "Gaz"
                      : energy === "dual"
                        ? "Les deux"
                        : "━━"}
                </span>
              </div>

              <div className="app-housing-info-simulation">
                <div className="app-housing-info-simulation-logo">
                  <MapPin size={14} />
                </div>
                <span className="app-housing-info-simulation__element dyneff-p-s">
                  {energy === null ? "━━" : "Linky"}
                </span>
              </div>
            </div>
            <p className="app-housing-info-simulation__border dyneff-p-xs">
              Votre prix s'affiche à l'étape suivante, sans engagement.
            </p>
          </div>
        </div>

        <div className="app-housing-info-global">
          <div className="app-housing-info-global-bloc">
            <h2 className="dyneff-h5">Changer, c'est simple</h2>
            <div className="app-housing-info-global-bloc-element">
              <ul className="app-housing-info-change">
                <li className="app-housing-info-change__li dyneff-p-xs">
                  <Check size={14} color="#0fa678" strokeWidth={3} />
                  Aucune coupure, aucun déplacement
                </li>
                <li className="app-housing-info-change__li dyneff-p-xs">
                  <Check size={14} color="#0fa678" />
                  Ancien contrat résilié automatiquement
                </li>
                <li className="app-housing-info-change__li dyneff-p-xs">
                  <Check size={14} color="#0fa678" />
                  14 jours pour changer d'avis
                </li>
                <li className="app-housing-info-change__li dyneff-p-xs">
                  <Check size={14} color="#0fa678" />
                  Prix garanti 30 jours après simulation
                </li>
              </ul>
            </div>
          </div>
        </div>

        <Bubble
          className="app-housing-call"
          title="Besoin d'aide ?"
          type="info"
          logo={Phone}
        >
          <p className="dyneff-p-xs">
            Un conseiller vous rappelle gratuitement.
          </p>
          <Button
            className="app-housing-call__btn"
            label="Être rappelé"
            logo={Phone}
            variant="secondary"
            size="m"
          />
        </Bubble>
      </div>
      <div className="app-housing-notices">{legalNotices}</div>

      <Modal
        open={loadingOffers}
        title="Calcul de vos prix"
        dismissible={false}
        square
      >
        <OffersLoading checksMeters={checksMeters} />
      </Modal>

      <Modal
        open={noOfferOpen}
        onClose={() => setNoOfferOpen(false)}
        title="Aucune offre disponible"
        square
      >
        <OffersError
          title="Aucune offre n'est disponible"
          text="Nous n'avons aucune offre à vous proposer pour votre logement pour le moment. Vérifiez les informations saisies (adresse, numéro de compteur) ou contactez-nous : un conseiller vous aidera."
        />
      </Modal>

      <Modal
        open={missingOpen}
        onClose={() => setMissingOpen(false)}
        title="Calculer vos prix"
      >
        <MissingInfo
          key={missingRun}
          missing={missingList}
          power={power}
          onPower={setPower}
          tariffOption={tariffOption}
          onTariffOption={setTariffOption}
          gasKwh={gasKwh}
          onGasKwh={setGasKwh}
          address={form.address}
          onAddress={handleAddressChange}
          next="/offres"
          onSubmit={() =>
            saveAndPrice(
              MISSING_ORDER.filter(
                (info) => asked.includes(info) || missingList.includes(info),
              ),
            )
          }
        />
      </Modal>

      <Modal
        open={powerSimulationOpen}
        onClose={() => setPowerSimulationOpen(false)}
        title="Simuler ma puissance"
      >
        <PowerSimulation
          key={powerSimulationRun}
          onResult={(result) => {
            setPower(result.power);
            setTariffOption(result.tariffOption);
            setPowerSimulationOpen(false);
          }}
        />
      </Modal>
    </div>
  );
}
