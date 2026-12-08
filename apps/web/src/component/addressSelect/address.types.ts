/** Adresse renvoyée par GET /api/addresses (même forme que l'API Nest). */
export interface Address {
  id: string;
  label: string;
  /** Numéro dans la voie (« 8 », « 12 bis »), null pour une voie sans numéro */
  housenumber: string | null;
  street: string;
  postcode: string;
  city: string;
  lat: number;
  lng: number;
}
