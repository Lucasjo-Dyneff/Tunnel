export interface DeliveryPoint {
  /** Identifiant du point de livraison (PDL/PCE) */
  gsrn: string;
}

export interface Customer {
  id: string;
  number: string;
  firstName: string;
  lastName: string;
  email: string | null;
  phone: string | null;
  /** Points de livraison de tous les contrats du client (sans doublon) */
  deliveryPoints: DeliveryPoint[];
  address: {
    street: string | null;
    streetNumber: string | null;
    postalCode: string | null;
    city: string | null;
  } | null;
}

export type CustomerByAddressResult =
  | { success: true; customer: Customer; address: string }
  | { success: false; message: string };
