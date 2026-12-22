const euros = (digits: number) =>
  new Intl.NumberFormat("fr-FR", {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });

const EUROS_0 = euros(0);
const EUROS_2 = euros(2);
const EUROS_4 = euros(4);
const NUMBER = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 });

/** 1 314 € */
export const formatEuros = (value: number) => EUROS_0.format(value);
/** 61,32 € */
export const formatEurosCents = (value: number) => EUROS_2.format(value);
/** 0,2502 € (prix du kWh) */
export const formatKwhPrice = (value: number) => EUROS_4.format(value);
/** 2 731 kWh */
export const formatKwh = (value: number) => `${NUMBER.format(value)} kWh`;

/** N° de compteur masqué : •••• •••• •• 1234 5 → garde les 5 derniers chiffres */
export const maskMeter = (meter: string) => {
  const digits = meter.replace(/\D/g, "");
  return digits ? `•••• •••• •• ${digits.slice(-5)}` : "";
};
