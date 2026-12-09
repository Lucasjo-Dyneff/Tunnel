"use client";

import Pin from "@/component/pin/pin";
import {
  ArrowRight,
  Check,
  Flame,
  Gauge,
  MapPin,
  Phone,
  RefreshCcw,
  ShieldCheck,
  Sparkles,
  Zap,
} from "lucide-react";
import Card from "@/component/card/card";
import { ChangeEvent, useState } from "react";
import Input from "@/component/input/input";
import AddressSelect from "@/component/addressSelect/addressSelect";
import type { Address } from "@/component/addressSelect/address.types";
import Checkbox from "@/component/checkbox/checkbox";
import Button from "@/component/button/button";
import StepSubmit from "@/component/stepSubmit/stepSubmit";
import Bubble from "@/component/bubble/bubble";
import { usePersistentData } from "@/provider/persistentData";
import {
  getCustomerByAddr,
  prefetchCustomers,
} from "@/services/client/customer.client";
import { CustomerByAddressResult } from "@/services/types/customer.types";
import "./housing.scss";

export default function Housing() {
  const [rgpd, setRgpd] = useState(false);
  const { data } = usePersistentData();
  const { update } = usePersistentData();

  // Adresse choisie dans la liste (null tant qu'aucune n'est sélectionnée)

  const [situation, setSituation] = useState<"change" | "movedIn" | null>(
    data.situation,
  );
  const [estimate, setEstimate] = useState<"address" | "meter" | null>(
    data.consumption,
  );
  const [energy, setEnergy] = useState<"electricity" | "gas" | "dual" | null>(
    data.energy ?? null,
  );

  const [findCustomer, setFindCustomer] = useState(false);
  const [notFoundCustomer, setNotFoundCustomer] = useState("");
  const [customer, setCustomer] = useState<CustomerByAddressResult | null>(
    null,
  );

  const [form, setForm] = useState<{
    firstName: string;
    lastName: string;
    address: Address | null;
    pdl: string;
  }>({
    firstName: data.firstName || "",
    lastName: data.lastName || "",
    address: data.address || null,
    pdl: data.pdl || "",
  });

  const formatPdl = (raw: string) =>
    raw
      .replace(/\D/g, "")
      .slice(0, 14)
      .replace(/(\d{4})(?=\d)/g, "$1 ");

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    const { name } = event.target;
    const value =
      name === "pdl" ? formatPdl(event.target.value) : event.target.value;
    setForm((prev) => ({ ...prev, [name]: value }));
  };

  const handleAddressChange = async (address: Address | null) => {
    setForm((prev) => ({ ...prev, address }));
    setNotFoundCustomer("");
    if (!address) {
      setFindCustomer(false);
      return;
    }

    try {
      const result = await getCustomerByAddr(address.label);
      console.log(result);
      if (!result.success) {
        setNotFoundCustomer("Aucun client ne correspond à cette adresse");
        setFindCustomer(false);
        return;
      }
      setFindCustomer(true);
      setCustomer(result);
    } catch (error) {
      console.error(error);
    }
  };

  const handleSave = () => {
    update({
      firstName: form.firstName,
      lastName: form.lastName,
      address: estimate === "meter" ? null : form.address,
      pdl: estimate === "address" ? "" : form.pdl,
      situation,
      consumption: estimate,
      energy,
      customer,
    });
  };

  return (
    <div className="app-housing">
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
              onClick={() => {
                energy === "electricity"
                  ? setEnergy(null)
                  : setEnergy("electricity");
              }}
            />
            <Card
              title="Gaz"
              subtitle="Compteur gaz"
              logo={Flame}
              active={energy === "gas"}
              onClick={() => {
                energy === "gas" ? setEnergy(null) : setEnergy("gas");
              }}
            />
            <Card
              title="Les deux"
              subtitle="Électricité + Gaz"
              logo={Sparkles}
              active={energy === "dual"}
              onClick={() => {
                energy === "dual" ? setEnergy(null) : setEnergy("dual");
              }}
            />
          </div>

          <h2 className="dyneff-h4">Votre situation</h2>
          <div className="app-housing-main-step-container">
            <Card
              title="Je change de fournisseur"
              subtitle="Sans coupure, sans déplacement"
              logo={RefreshCcw}
              active={situation === "change"}
              onClick={() => {
                situation === "change"
                  ? setSituation(null)
                  : setSituation("change");
              }}
            />
            <Card
              title="J'emménage"
              subtitle="Mise en service à votre date"
              logo={MapPin}
              active={situation === "movedIn"}
              onClick={() => {
                situation === "movedIn"
                  ? setSituation(null)
                  : setSituation("movedIn");
              }}
            />
          </div>

          <h2 className="dyneff-h4">Estimation de votre consommation</h2>
          <p className="dyneff-p-xs app-housing-main-step-p">
            Le compteur donne l'estimation la plus juste. L'adresse suffit pour
            démarrer.
          </p>
          <div className="app-housing-main-step-container">
            <Card
              title="Votre adresse"
              subtitle="On retrouve votre compteur"
              logo={MapPin}
              active={estimate === "address"}
              onClick={() => {
                estimate === "address"
                  ? setEstimate(null)
                  : setEstimate("address");
              }}
            />
            <Card
              title="Votre compteur"
              subtitle="J'ai mon numéro PDL/PRM"
              logo={Flame}
              active={estimate === "meter"}
              onClick={() => {
                estimate === "meter" ? setEstimate(null) : setEstimate("meter");
              }}
            />
          </div>
          {estimate === "address" ? (
            <AddressSelect
              label="Adresse du logement"
              size="m"
              error={notFoundCustomer}
              placeholder="12 rue des Oliviers, 34000 Montpellier"
              value={form.address}
              onChange={handleAddressChange}
              onSuggestions={prefetchCustomers}
            />
          ) : (
            estimate === "meter" && (
              <Input
                label="Numéro de compteur (PDL/PRM)"
                message="14 chiffres, indiqués sur votre facture ou votre compteur."
                logo={Gauge}
                size="m"
                status={
                  form.pdl.replace(/\D/g, "").length === 14 ? "success" : "info"
                }
                placeholder="1234 5678 9012 34"
                name="pdl"
                value={form.pdl}
                onChange={handleChange}
              />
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
            </>
          )}

          {findCustomer && estimate && (
            <div className="app-housing-main-step-meter">
              <div className="app-housing-main-step-meter-title">
                <div className="app-housing-main-step-meter-title-icon">
                  <Check size={14} />
                </div>
                <p className="app-housing-main-step-meter-title-find dyneff-h5">
                  Compteur trouvé
                </p>
              </div>
              <div className="app-housing-main-step-meter-group">
                <div className="app-housing-main-step-meter-group-container">
                  <span className="app-housing-main-step-meter-group-container-title">
                    Compteur
                  </span>
                  <span className="app-housing-main-step-meter-group-container-content">
                    Linky
                  </span>
                </div>
                <div className="app-housing-main-step-meter-group-container">
                  <span className="app-housing-main-step-meter-group-container-title">
                    N° PDL
                  </span>
                  <span className="app-housing-main-step-meter-group-container-content">
                    •••• •••• ••82 32
                  </span>
                </div>
                <div className="app-housing-main-step-meter-group-container">
                  <span className="app-housing-main-step-meter-group-container-title">
                    Puissance / option
                  </span>
                  <span className="app-housing-main-step-meter-group-container-content">
                    6 kVA · Heures creuses
                  </span>
                </div>
                <div className="app-housing-main-step-meter-group-container">
                  <span className="app-housing-main-step-meter-group-container-title">
                    Conso. 12 derniers mois
                  </span>
                  <span className="app-housing-main-step-meter-group-container-content">
                    3 032 kWh
                  </span>
                </div>
              </div>
            </div>
          )}

          <div className="app-housing-main-step-rgpd">
            <div className="app-housing-main-step-rgpd-content">
              <Checkbox
                className="app-housing-main-step-rgpd-content__check"
                checked={rgpd}
                onChange={setRgpd}
              />

              <button
                className="app-housing-main-step-rgpd-content__btn dyneff-p-s"
                onClick={() => setRgpd(!rgpd)}
              >
                J'autorise Dyneff à consulter auprès d'Enedis / GRDF les données
                de mon compteur (identifiant, puissance, consommation) pour
                établir ma simulation.{" "}
              </button>
            </div>
            <button
              type="button"
              className="app-housing-main-step-rgpd__why"
              onClick={(event) => event.stopPropagation()}
            >
              Quelles données, pourquoi ?
            </button>
          </div>
          <div className="app-housing-main-step-rgpd-footer">
            <p className="app-housing-main-step-rgpd-footer__question dyneff-p-s">
              Pas de compteur trouvé ? Estimer en 4 questions
            </p>
            <StepSubmit
              label="Voir mon prix"
              logo={ArrowRight}
              logo_direction="right"
              size="l"
              next="/offres"
              onSave={handleSave}
              disabled={
                energy === null ||
                situation === null ||
                estimate === null ||
                !(form.firstName.length > 0) ||
                !(form.lastName.length > 0) ||
                (estimate === "address"
                  ? form.address === null
                  : form.pdl.replace(/\D/g, "").length !== 14) ||
                !rgpd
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
    </div>
  );
}
