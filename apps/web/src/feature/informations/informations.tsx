"use client";

import {
  ArrowRight,
  House,
  MapPin,
  Phone,
  ShieldCheck,
  User,
} from "lucide-react";
import Input from "@/component/input/input";
import Checkbox from "@/component/checkbox/checkbox";
import AddressSelect from "@/component/addressSelect/addressSelect";
import { ChangeEvent, useState, useSyncExternalStore } from "react";
import type { Address } from "@/component/addressSelect/address.types";
import { usePersistentData } from "@/provider/persistentData";
import Button from "@/component/button/button";
import StepSubmit from "@/component/stepSubmit/stepSubmit";
import Bubble from "@/component/bubble/bubble";
import "./informations.scss";

// Date du jour au format attendu par <input type="date"> (AAAA-MM-JJ), en heure locale
function today(addDays = 0) {
  const d = new Date();
  d.setDate(d.getDate() + addDays);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// La date dépend du fuseau de l'utilisateur : on ne la lit que côté client.
// Côté serveur (prérendu) on renvoie "" pour ne pas figer l'heure du build.
const noSubscribe = () => () => {};
const useToday = (addDays = 0) =>
  useSyncExternalStore(
    noSubscribe,
    () => today(addDays),
    () => "",
  );

// "2026-12-02" → "02/12/2026"
const formatDate = (iso: string) => iso.split("-").reverse().join("/");

// --- Contact & IBAN -------------------------------------------------------

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

// "0612345678" → "06 12 34 56 78" (10 chiffres max)
const formatPhone = (value: string) =>
  value
    .replace(/\D/g, "")
    .slice(0, 10)
    .replace(/(\d{2})(?=\d)/g, "$1 ");

// Numéro français : 10 chiffres commençant par 0 (hors 00)
const isPhoneValid = (phone: string) =>
  /^0[1-9]\d{8}$/.test(phone.replace(/\s/g, ""));

// IBAN français uniquement : "FR" + 25 chiffres (27 caractères)
// "fr7630006000…" → "FR76 3000 6000 …" ; "7630…" → "FR76 30…" (FR ajouté)
// Toute lettre après "FR" et tout autre préfixe pays sont refusés à la saisie
function formatIban(value: string) {
  const raw = value.toUpperCase().replace(/[^A-Z0-9]/g, "");
  const digits = raw.replace(/^F?R?/, "").replace(/\D/g, "").slice(0, 25);
  // Pas encore de chiffre : on laisse taper / effacer "F" ou "FR", rien d'autre
  if (!digits) return "FR".startsWith(raw) ? raw : "";
  return `FR${digits}`.replace(/(.{4})(?=.)/g, "$1 ");
}

// Clé de contrôle IBAN (ISO 13616) : on déplace les 4 premiers caractères à la
// fin, on remplace les lettres par des nombres (A=10 … Z=35) et le reste de la
// division par 97 doit valoir 1
function isIbanValid(iban: string) {
  const raw = iban.replace(/\s/g, "");
  // Uniquement FR suivi de 25 chiffres
  if (!/^FR\d{25}$/.test(raw)) return false;

  const digits = (raw.slice(4) + raw.slice(0, 4)).replace(/[A-Z]/g, (letter) =>
    String(letter.charCodeAt(0) - 55),
  );
  // Calcul chiffre par chiffre : le nombre complet est trop grand pour JS
  let rest = 0;
  for (const digit of digits) rest = (rest * 10 + Number(digit)) % 97;
  return rest === 1;
}

// BIC : 4 lettres (banque), 2 lettres (pays), 2 caractères (ville), puis une
// agence facultative de 3 caractères : 8 ou 11 caractères (contrainte Bic de
// Symfony). Les lettres sont mises en majuscules à la saisie.
const isBicValid = (bic: string) =>
  /^[A-Z]{4}[A-Z]{2}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(bic);

export default function InformationsFeature() {
  const { data } = usePersistentData();
  const { update } = usePersistentData();

  // Case « Identique à l'adresse du compteur » :
  // - première visite (ni adresse de facturation ni IBAN) → décochée
  // - adresse de facturation déjà renseignée → décochée (on la réaffiche)
  // - sinon (formulaire déjà validé sans adresse propre) → cochée
  const hasBilling = (data.billing_address?.label.length ?? 0) > 0;
  const hasIban = data.iban.length > 0;
  const [sameAdress, setSameAdress] = useState(
    (!hasBilling && !hasIban) || hasBilling ? false : true,
  );

  // Co-titulaire sauvegardé → case cochée et champs remplis
  const [coHolder, setCoHolder] = useState(data.firstName_holder !== "");
  const [dateMonth, setDateMonth] = useState<"5" | "15" | null>(
    data.withholding,
  );

  // démarrage anticipé
  const [earlyStart, setEarlyStart] = useState(5);

  // Civilité du titulaire : obligatoire pour créer le client chez Haugazel
  const [gender, setGender] = useState<"MO" | "MA" | null>(data.gender);

  const [demand, setDemand] = useState(false);
  const minDate = useToday(earlyStart);

  // Adresse enregistrée avant l'obligation du numéro : on la refuse aussi
  const meterError = !data.address
    ? "Aucune adresse de compteur enregistrée, décochez pour la saisir."
    : !data.address.housenumber
      ? "L'adresse du compteur n'a pas de numéro de voie, décochez pour la saisir."
      : undefined;

  const [form, setForm] = useState({
    email: data.email ?? "",
    phone: data.phone ?? "",
    startDate: data.start_contract ?? "",
    iban: data.iban ?? "",
    bic: data.bic ?? "",
    coFirstName: data.firstName_holder ?? "",
    coLastName: data.lastName_holder ?? "",
    billingAdress: data.billing_address ?? null,
  });

  const startDateError =
    minDate && form.startDate && form.startDate < minDate
      ? "La date ne peut pas être antérieure à aujourd'hui."
      : undefined;

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    const { name, value } = event.target;
    const formatted =
      name === "phone"
        ? formatPhone(value)
        : name === "iban"
          ? formatIban(value)
          : name === "bic"
            ? value
                .toUpperCase()
                .replace(/[^A-Z0-9]/g, "")
                .slice(0, 11)
            : name === "email"
              ? value.trim()
              : value;
    setForm((prev) => ({ ...prev, [name]: formatted }));
  };

  const handleEarlyStart = () => {
    setDemand(!demand);
    setEarlyStart(demand ? 5 : 15);
  };

  // AddressSelect renvoie l'adresse choisie (ou null), pas un événement d'input
  const handleBillingAddressChange = (billingAdress: Address | null) =>
    setForm((prev) => ({ ...prev, billingAdress }));

  // Décocher le co-titulaire efface aussi ses nom / prénom saisis.
  // Sinon ils restent dans `form` : Next garde la page en mémoire entre deux
  // navigations (cacheComponents → <Activity>), et recocher les réaffichait
  // alors qu'ils avaient été vidés dans la sauvegarde.
  // Même principe : cocher « Identique » efface l'adresse saisie à la main,
  // décocher fera repartir d'un champ vide
  const handleSameAddressChange = (checked: boolean) => {
    setSameAdress(checked);
    if (checked) setForm((prev) => ({ ...prev, billingAdress: null }));
  };

  const handleCoHolderChange = (checked: boolean) => {
    setCoHolder(checked);
    if (!checked)
      setForm((prev) => ({ ...prev, coFirstName: "", coLastName: "" }));
  };

  // Adresse de facturation valide (= "success" d'AddressSelect) :
  // AddressSelect n'appelle onChange avec une adresse que si elle a été
  // choisie dans la liste ET a un numéro de voie, sinon il renvoie null.
  // Case « Identique » cochée → c'est l'adresse du compteur qui compte.
  const billingValid = sameAdress ? !meterError : form.billingAdress !== null;

  // Validité calculée à chaque rendu : pas besoin de state en plus
  const emailValid = EMAIL_REGEX.test(form.email);
  const phoneValid = isPhoneValid(form.phone);
  const ibanValid = isIbanValid(form.iban);
  const bicValid = isBicValid(form.bic);
  // Comme sur Logement : un prénom / nom rempli (hors espaces) suffit
  const coFirstNameValid = form.coFirstName.trim().length > 0;
  const coLastNameValid = form.coLastName.trim().length > 0;

  // Vide → info ; complet mais invalide → error ; valide → success
  const statusOf = (value: string, valid: boolean, complete: boolean) =>
    valid ? "success" : value && complete ? "error" : "info";

  const handleSubmit = () => {
    update({
      gender,
      email: form.email,
      phone: form.phone,
      iban: form.iban,
      bic: form.bic,
      iban_fr: form.iban.slice(0, 4),
      iban_last: form.iban.replace(/\s/g, "").slice(-4),
      withholding: dateMonth,
      firstName_holder: coHolder ? form.coFirstName : "",
      lastName_holder: coHolder ? form.coLastName : "",
      start_contract: form.startDate,
      billing_address: sameAdress ? data.address : form.billingAdress,
    });
    // Navigation gérée par StepSubmit (étape suivante ou retour à la signature)
  };

  const emailStatus = statusOf(
    form.email,
    emailValid,
    form.email.includes("."),
  );

  const phoneStatus = statusOf(
    form.phone,
    phoneValid,
    form.phone.replace(/\s/g, "").length === 10,
  );

  const bicStatus = statusOf(form.bic, bicValid, form.bic.length >= 8);

  const ibanStatus = statusOf(
    form.iban,
    ibanValid,
    form.iban.replace(/\s/g, "").length >= 27,
  );

  return (
    <div className="app-informations">
      <div className="app-informations-main">
        <h1 className="dyneff-h1">Vos informations et votre prélèvement</h1>
        <p className="app-informations-main__subtitle dyneff-subtitle-l">
          Dernières informations avant la signature. Tout reste modifiable
          jusqu&apos;à validation.
        </p>

        <div className="app-informations-main-container">
          <h2 className="app-informations-main-container-title dyneff-h4">
            <div className="app-informations-main-container-title-logo">
              <User size={14} />
            </div>
            Votre identité
          </h2>

          <div className="app-informations-main-container-identity">
            <div className="app-informations-main-container-identity__input">
              <Checkbox
                label="Monsieur"
                checked={gender === "MO"}
                onChange={(checked) => setGender(checked ? "MO" : null)}
                required
              />
              <Checkbox
                label="Madame"
                checked={gender === "MA"}
                onChange={(checked) => setGender(checked ? "MA" : null)}
                required
              />
            </div>

            <div className="app-informations-main-container-identity__input">
              <Input
                label="Prénom"
                placeholder="Jean"
                value={data.firstName}
                required
                disabled
              />
              <Input
                label="Nom"
                placeholder="Martin"
                value={data.lastName}
                required
                disabled
              />
            </div>

            <div className="app-informations-main-container-identity__input">
              <Input
                label="E-mail"
                type="email"
                name="email"
                placeholder="jean.martin@domaine.fr"
                value={form.email}
                onChange={handleChange}
                status={emailStatus}
                message={
                  emailStatus === "error"
                    ? "Adresse e-mail invalide, ex : jean.martin@domaine.fr"
                    : undefined
                }
                required
              />
              <Input
                label="Téléphone"
                type="tel"
                name="phone"
                placeholder="06 XX XX XX XX"
                value={form.phone}
                onChange={handleChange}
                status={phoneStatus}
                message={
                  phoneStatus === "error"
                    ? "Numéro invalide, ex : 06 12 34 56 78"
                    : undefined
                }
                required
              />
            </div>
          </div>

          <Checkbox
            label="Ajouter un co-titulaire (facultatif)"
            onChange={handleCoHolderChange}
            checked={coHolder}
          />

          {coHolder && (
            <div className="app-informations-main-container-identity__input">
              <Input
                label="Prénom du co-titulaire"
                name="coFirstName"
                placeholder="Alex"
                value={form.coFirstName}
                onChange={handleChange}
                status={coFirstNameValid ? "success" : "info"}
                required
              />
              <Input
                label="Nom du co-titulaire"
                name="coLastName"
                placeholder="Martin"
                value={form.coLastName}
                onChange={handleChange}
                status={coLastNameValid ? "success" : "info"}
                required
              />
            </div>
          )}
        </div>

        <div className="app-informations-main-container">
          <h2 className="app-informations-main-container-title dyneff-h4">
            <div className="app-informations-main-container-title-logo">
              <House size={14} />
            </div>
            Adresse de facturation
          </h2>

          <Checkbox
            label="Identique à l'adresse du compteur"
            style={{ marginBottom: "1rem" }}
            checked={sameAdress}
            onChange={handleSameAddressChange}
          />

          {sameAdress ? (
            <Input
              label="Adresse"
              value={data.address?.label ?? ""}
              message={meterError}
              logo={MapPin}
              disabled
              required
            />
          ) : (
            <AddressSelect
              label="Adresse"
              size="s"
              placeholder="12 rue des Oliviers, 34000 Montpellier"
              message="Première date disponible : J+5."
              value={form.billingAdress}
              onChange={handleBillingAddressChange}
              required
            />
          )}
        </div>

        <div className="app-informations-main-container">
          <h2 className="app-informations-main-container-title dyneff-h4">
            <div className="app-informations-main-container-title-logo">
              <House size={14} />
            </div>
            Date de début du contrat
          </h2>

          <Input
            label="Date souhaitée"
            type="date"
            className="app-informations-main-container-date"
            name="startDate"
            value={form.startDate}
            min={minDate}
            onChange={handleChange}
            status={startDateError ? "error" : "info"}
            message={startDateError}
            required
          />

          <Bubble
            title="Démarrage anticipé : date choisie entre J+5 et J+15"
            type="warning"
            className="app-informations-main-container-early"
          >
            <Checkbox
              label="Je demande expressément le traitement avant la fin du délai de rétractation."
              checked={demand}
              onChange={handleEarlyStart}
            />
            <p className="app-informations-main-container-warn dyneff-p-xs">
              Vous disposez de 14 jours pour vous rétracter (art. L221-18). Si
              le contrat commence à votre demande avant la fin du délai, vous
              restez redevable de l'énergie effectivement consommée jusqu'à la
              rétractation.
            </p>
          </Bubble>
        </div>

        <div className="app-informations-main-container">
          <h2 className="app-informations-main-container-title dyneff-h4">
            <div className="app-informations-main-container-title-logo">
              <House size={14} />
            </div>
            Mode de paiement : prélèvement SEPA
          </h2>

          <div className="app-informations-main-container-payment">
            <div>
              <p className="dyneff-label" style={{ marginBottom: "0.25rem" }}>
                Date de prélèvement
              </p>

              <div className="app-informations-main-container-payment__date">
                <Button
                  label="Le 5 du mois"
                  variant="secondary"
                  active={dateMonth === "5"}
                  onClick={() => setDateMonth("5")}
                  style={{ fontWeight: "600", width: "max-content" }}
                />

                <Button
                  label="Le 15 du mois"
                  variant="secondary"
                  active={dateMonth === "15"}
                  onClick={() => setDateMonth("15")}
                  style={{ fontWeight: "600", width: "max-content" }}
                />
              </div>
            </div>
            <div className="app-informations-main-container-payment__bank">
              <Input
                label="IBAN (obligatoire pour le mandat SEPA)"
                name="iban"
                placeholder="FR76 3000 6000 0112 3456 7890 189"
                value={form.iban}
                onChange={handleChange}
                status={ibanStatus}
                endLogo={ShieldCheck}
                message={
                  ibanStatus === "error"
                    ? "IBAN invalide : FR suivi de 25 chiffres, vérifiez votre saisie."
                    : "Votre IBAN est chiffré et utilisé uniquement pour le prélèvement."
                }
                required
              />
              <Input
                label="BIC (obligatoire pour le mandat SEPA)"
                name="bic"
                placeholder="BNPAFRPP"
                value={form.bic}
                onChange={handleChange}
                status={bicStatus}
                message={
                  bicStatus === "error"
                    ? "BIC invalide : 8 ou 11 caractères (lettres et chiffres)."
                    : "Il figure sur votre relevé d'identité bancaire (RIB)."
                }
                required
              />
            </div>
          </div>
        </div>

        <div className="app-informations-main-container">
          <div className="app-informations-main-container-other">
            <div>
              <h3 className="dyneff-h5">
                Autre rythme de facturation ou moyen de paiement ?
              </h3>
              <p className="dyneff-p-xs">
                <span className="dyneff-link">04 99 60 12 34</span> — Service
                souscription Dyneff, prix d'un appel local.
              </p>
            </div>
            <Button label="Appeler" variant="secondary" logo={Phone} />
          </div>
        </div>

        <div className="app-informations-main-container">
          <div className="app-informations-main-container-verification">
            <p className="app-informations-main-container-verification__text dyneff-p-xs">
              Aucun prélèvement avant la mise en service. Vous recevez votre
              contrat par e-mail.
            </p>
            <StepSubmit
              label="Vérifier mon contrat"
              size="m"
              logo={ArrowRight}
              logo_direction="right"
              next="/signature"
              onSave={handleSubmit}
              disabled={
                !gender ||
                !data.firstName ||
                !data.lastName ||
                !(emailStatus === "success") ||
                !(phoneStatus === "success") ||
                !(ibanStatus === "success") ||
                !(bicStatus === "success") ||
                !billingValid ||
                !dateMonth ||
                !form.startDate ||
                form.startDate < minDate ||
                (coHolder && (!coFirstNameValid || !coLastNameValid))
              }
            />
          </div>
        </div>
      </div>

      <div className="app-informations-offer">
        <div className="app-informations-offer-container">
          <h2 className="dyneff-h5">Votre offre</h2>
          <p
            className="app-informations-offer-container__subtitle dyneff-p-s"
            style={{ fontWeight: "600" }}
          >
            Électricité | Prix fixe 2 ans
          </p>
          <div className="app-informations-offer-container__price">
            <span className="dyneff-price">106 €</span>{" "}
            <span className="dyneff-p-xs">TTC / mois</span>
          </div>

          <dl className="app-informations-offer-container-description">
            <div>
              <dt className="dyneff-h6">Facturation</dt>
              <dd className="dyneff-p-s">Mensualisation</dd>
            </div>
            <div>
              <dt className="dyneff-h6">Paiement</dt>
              <dd className="dyneff-p-s">Prélèvement SEPA</dd>
            </div>
            <div>
              <dt className="dyneff-h6">Prélèvement souhaité</dt>
              {dateMonth ? (
                <dd className="dyneff-p-s">Le {dateMonth} du mois</dd>
              ) : (
                "━"
              )}
            </div>
            <div>
              <dt className="dyneff-h6">Début du contrat</dt>
              <dd className="dyneff-p-s">{formatDate(form.startDate)}</dd>
            </div>
          </dl>
        </div>

        <Bubble title="À retenir" type="info">
          <p className="dyneff-p-xs">
            La demande de début anticipé est explicite et enregistrée avant la
            signature.
          </p>
          <p className="dyneff-p-xs" style={{ marginTop: "0.5rem" }}>
            {dateMonth && (
              <>
                {formatDate(form.startDate)} · prélèvement le {dateMonth} · à
                titre illustratif.
              </>
            )}
          </p>
        </Bubble>
      </div>
    </div>
  );
}
