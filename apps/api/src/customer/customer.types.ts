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

export interface DeliveryPoint {
  /** Identifiant du point de livraison (PDL/PCE), zéros de tête conservés */
  gsrn: string;
}

export interface DyneffSearchAnswer {
  customerContractSearchAnswer?: {
    customerContractsResults?: {
      customerContracts?: DyneffCustomer[];
    };
  };
}

export interface DyneffCustomer {
  customerNbr: string;
  customerId: string;
  individual?: { lastName?: string; firstName?: string };
  address?: {
    street?: string;
    streetNumber?: string;
    postalCode?: string;
    townName?: string;
  };
  contact?: { email?: string; phone1?: string; phone2?: string };
  contracts?: {
    contract?: {
      deliveryPoints?: { deliveryPoint?: { gsrn?: string }[] };
    }[];
  };
}
