import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PDFDocument } from 'pdf-lib';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ConfigService } from '@nestjs/config';
import { electricityProfile } from '../offers/particulier-profile.js';
import { CalindaClient, CalindaError } from './calinda/calinda.client.js';
import {
  buildCreateContractRequest,
  buildCreateCustomerRequest,
  buildGenerateDocumentRequest,
  buildUpdateContractOfferRequest,
  buildUpdateContractStatusRequest,
  contractStatusAfterSignature,
  type ContractRequestInput,
} from './haugazel/contract-requests.js';
import {
  parseCreatedContract,
  parseCreatedCustomer,
  parsePricing,
  UnreadableHaugazelResponseError,
} from './haugazel/contract-responses.js';
import { mergePdfs } from './pdf-merger.js';

const fixture = (name: string) =>
  readFileSync(join(import.meta.dirname, '../offers/__fixtures__', name), 'utf8');

const address = {
  number: '8',
  street: 'RUE DES OLIVIERS',
  postcode: '34000',
  city: 'Montpellier',
};

const contractInput = (
  over: Partial<ContractRequestInput> = {},
): ContractRequestInput => ({
  energy: 'electricity',
  customerNumber: 'C123',
  productCode: 'Contrat+ Electricité online',
  profile: electricityProfile({ power: 6, option: 'BASE' }),
  pricing: {
    invoiceReference: 'SIM0293932',
    subscription: { amount: 102.31, ttc: 122.77 },
    energyUnitPrice: { amount: 0.128, ttc: 0.1536 },
    monthlyTtc: 61.32,
  },
  durationMonths: 12,
  startDate: new Date('2027-01-05'),
  today: new Date('2026-12-22'),
  gsrn: '12345678901234',
  changeSupplier: true,
  meterCut: false,
  smartMeter: true,
  consumptionAddress: address,
  invoicingAddress: address,
  holder: { firstName: 'Léa', lastName: 'Martin', email: 'lea@example.com' },
  bank: {
    iban: 'FR76 3000 6000 0112 3456 7890 189',
    bic: 'BNPAFRPP',
    holderFirstName: 'Léa',
    holderLastName: 'Martin',
  },
  billingGroup: 5,
  gridOperatorGln: '12XEGL-H-------0',
  brpCode: 'BRP',
  deliveryMode: 'email',
  ...over,
});

describe('parsePricing', () => {
  it("lit la référence de simulation, l'abonnement et le prix du kWh sans acheminement", () => {
    const pricing = parsePricing(fixture('haugazel-simulation-elec-base.xml'));
    expect(pricing.invoiceReference).toBe('SIM0293932');
    expect(pricing.subscription.amount).toBeCloseTo(102.31);
    expect(pricing.subscription.ttc).toBeCloseTo(122.772);
    // « Consommation Base » seule : l'acheminement est exclu
    expect(pricing.energyUnitPrice.amount).toBeCloseTo(0.128);
    expect(pricing.energyUnitPrice.ttc).toBeCloseTo(0.1536);
    expect(pricing.monthlyTtc).toBeCloseTo(61.32);
  });

  it('refuse une simulation sans référence', () => {
    expect(() => parsePricing('<a><b>1</b></a>')).toThrow(
      UnreadableHaugazelResponseError,
    );
  });
});

describe('réponses de création', () => {
  it('lit le n° de client', () => {
    expect(
      parseCreatedCustomer(
        '<ns2:customer xmlns:ns2="x"><ns2:customerId>9</ns2:customerId><ns2:customerNbr>C123</ns2:customerNbr></ns2:customer>',
      ),
    ).toEqual({ customerNumber: 'C123' });
  });

  it("lit l'id et le n° du contrat", () => {
    expect(
      parseCreatedContract(
        '<v1:contracts xmlns:v1="x"><v1:contract><v1:contractId>77</v1:contractId><v1:contractNbr>CT0001</v1:contractNbr></v1:contract></v1:contracts>',
      ),
    ).toEqual({ contractId: '77', contractNumber: 'CT0001' });
  });

  it('refuse une réponse sans contrat', () => {
    expect(() => parseCreatedContract('<a/>')).toThrow(
      UnreadableHaugazelResponseError,
    );
  });
});

describe('requêtes Haugazel', () => {
  it('crée le client en majuscules, échappé', () => {
    const xml = buildCreateCustomerRequest({
      holder: {
        gender: 'MA',
        firstName: 'Léa',
        lastName: "O'Brien & fils",
        birthDate: '1990-04-02',
        email: 'lea@example.com',
        mobile: '0612345678',
        address,
      },
    });
    expect(xml).toContain('<v14:lastName>O&apos;BRIEN &amp; FILS</v14:lastName>');
    expect(xml).toContain('<v14:titleCode>MA</v14:titleCode>');
    expect(xml).toContain('<v14:birthdate>1990-04-02</v14:birthdate>');
    expect(xml).toContain('customerIndividual');
  });

  it('omet civilité et naissance quand elles sont inconnues', () => {
    const xml = buildCreateCustomerRequest({
      holder: {
        firstName: 'Léa',
        lastName: 'Martin',
        email: 'lea@example.com',
        mobile: '0612345678',
        address,
      },
    });
    expect(xml).not.toContain('titleCode');
    expect(xml).not.toContain('birthdate');
  });

  it("crée un contrat électricité : prix, IBAN sans espaces, début au plus tôt aujourd'hui", () => {
    const xml = buildCreateContractRequest(contractInput());
    expect(xml).toContain('<cdt:energyType>EL</cdt:energyType>');
    expect(xml).toContain('<cdt:contractStatusCode>a_signer</cdt:contractStatusCode>');
    expect(xml).toContain('<cdt:contractualStartDate>2027-01-05</cdt:contractualStartDate>');
    expect(xml).toContain('<inv:ibanNumber>FR7630006000011234567890189</inv:ibanNumber>');
    expect(xml).toContain('<uf:value>102,31</uf:value>');
    expect(xml).toContain('<uf:value>0,12800</uf:value>');
    expect(xml).toContain('<inv:simulationInvoiceReference>SIM0293932</inv:simulationInvoiceReference>');
    expect(xml).toContain('<cap:value>6</cap:value>');
    expect(xml).toContain('<dp:isAMove>false</dp:isAMove>');
    // Le mandat SEPA ne se génère pas sans BIC
    expect(xml).toContain('<inv:bicCode>BNPAFRPP</inv:bicCode>');
  });

  it('un début dans le passé est ramené à aujourd’hui', () => {
    const xml = buildCreateContractRequest(
      contractInput({ startDate: new Date('2026-01-01') }),
    );
    expect(xml).toContain('<cdt:contractualStartDate>2026-12-22</cdt:contractualStartDate>');
  });

  it('envoie la fréquence de relève : mensuelle en électricité, selon le compteur en gaz', () => {
    expect(buildCreateContractRequest(contractInput())).toContain(
      '<dp:readingFrequency>MONTH</dp:readingFrequency>',
    );
    const gas = (smartMeter: boolean) =>
      buildCreateContractRequest(contractInput({ energy: 'gas', smartMeter }));
    expect(gas(true)).toContain('<dp:readingFrequency>MONTH</dp:readingFrequency>');
    expect(gas(false)).toContain('<dp:readingFrequency>HALF_YEAR</dp:readingFrequency>');
  });

  it('crée un contrat gaz sans puissance', () => {
    const xml = buildCreateContractRequest(
      contractInput({
        energy: 'gas',
        profile: {
          contractCategory: 'GN.B0',
          gridRate: 'T1',
          slp: 'P011',
          deliveryPointCategory: null,
          power: null,
          extraCapacities: [],
          estimates: [{ value: 2000, timeframe: 'TOTAL_HOUR' }],
          totalKwh: 2000,
        },
      }),
    );
    expect(xml).toContain('<cdt:energyType>NG</cdt:energyType>');
    expect(xml).not.toContain('contractedCapacity');
    expect(xml).toContain('<fev:forcedEstimateValue>2000</fev:forcedEstimateValue>');
  });

  it('génère un document et met à jour le statut', () => {
    expect(buildGenerateDocumentRequest('CT0001', 'CPV')).toContain(
      '<v1:eventTypeCode>CPV</v1:eventTypeCode>',
    );
    const withStatus = buildUpdateContractStatusRequest({
      contractNumber: 'CT0001',
      calindaContractId: '55',
      status: 'initialized',
    });
    expect(withStatus).toContain('<ctr:contractStatusCode>initialized</ctr:contractStatusCode>');
    expect(withStatus).toContain('<uf:value>55</uf:value>');
    expect(
      buildUpdateContractStatusRequest({
        contractNumber: 'CT0001',
        calindaContractId: '55',
      }),
    ).not.toContain('contractStatusCode');
  });

  it("change l'offre d'un contrat existant : produit, catégorie, référence et prix", () => {
    const xml = buildUpdateContractOfferRequest({
      contractNumber: 'CT0001',
      productCode: 'E-STD-VAR-PART-TRVE-C5',
      contractCategory: 'EL.BASE',
      pricing: contractInput().pricing,
    });
    expect(xml).toContain('<v1:contractNbr>CT0001</v1:contractNbr>');
    expect(xml).toContain('<v1:productCode>E-STD-VAR-PART-TRVE-C5</v1:productCode>');
    expect(xml).toContain('<v1:contractCategory>EL.BASE</v1:contractCategory>');
    expect(xml).toContain('<inv:simulationInvoiceReference>SIM0293932</inv:simulationInvoiceReference>');
    expect(xml).toContain('<uf:code>saleprice.energy</uf:code>');
    expect(xml).toContain('<uf:value>0,12800</uf:value>');
    // Ne touche ni au statut ni au client
    expect(xml).not.toContain('contractStatusCode');
  });

  it('statut après signature : refus, changement de fournisseur, emménagement, compteur coupé', () => {
    const status = (
      outcome: 'signed' | 'refused',
      changeSupplier: boolean,
      meterCut: boolean,
    ) => contractStatusAfterSignature({ outcome, changeSupplier, meterCut });
    expect(status('refused', true, false)).toBe('a_signer');
    expect(status('signed', true, false)).toBe('initialized');
    expect(status('signed', false, false)).toBe('a_verifier');
    expect(status('signed', true, true)).toBe('a_verifier');
  });
});

describe('mergePdfs', () => {
  it('assemble les pages dans l’ordre', async () => {
    const pdf = async (pages: number) => {
      const doc = await PDFDocument.create();
      for (let i = 0; i < pages; i++) doc.addPage();
      return Buffer.from(await doc.save());
    };
    const merged = await PDFDocument.load(
      await mergePdfs([await pdf(1), await pdf(2), await pdf(3)]),
    );
    expect(merged.getPageCount()).toBe(6);
  });
});

describe('CalindaClient', () => {
  const config = new ConfigService({
    CALINDA_BASE_URL: 'https://calinda.test',
    CALINDA_J_TOKEN: 'secret',
    CALINDA_CONTRACT_DEFINITION_ID: 12,
    CALINDA_SIGNATAIRE_ACTOR_ID: 34,
    CALINDA_VENDOR_EMAIL: 'vendeur@example.com',
  }) as never;

  afterEach(() => vi.unstubAllGlobals());

  it('envoie le j_token et lit le jeton de signature', async () => {
    const fetchMock = vi.fn(async () =>
      Response.json({ token: { Succeed: true, token: 'tok' } }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const token = await new CalindaClient(config).createTemporaryToken('C123', 55, 66);

    expect(token).toEqual({
      value: 'tok',
      customerId: 'C123',
      contractId: '55',
      contractDefinitionId: '12',
    });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [URL, RequestInit];
    expect(String(url)).toBe('https://calinda.test/calinda/hub/createTemporaryToken.action');
    expect((init.headers as Record<string, string>).j_token).toBe('secret');
    const body = JSON.parse(init.body as string);
    expect(body).toMatchObject({ actorId: 34, profile: 'sign_contract' });
    expect(body.parameters).toMatchObject({ contract_id: '55', contractor_id: '66' });
    // Valable un quart d'heure
    expect(body.time - Date.now()).toBeGreaterThan(14 * 60_000);
    expect(body.time - Date.now()).toBeLessThanOrEqual(15 * 60_000);
  });

  it("construit l'URL de l'iframe de signature avec le jeton encodé", () => {
    const url = new URL(
      new CalindaClient(config).signatureUrl({
        value: 'a b+c/d=',
        customerId: 'C123',
        contractId: '55',
        contractDefinitionId: '12',
      }),
    );
    expect(url.origin).toBe('https://calinda.test');
    expect(url.pathname).toBe('/calinda/s/sign_contract_index.html');
    expect(url.searchParams.get('j_token')).toBe('a b+c/d=');
    expect(url.searchParams.get('c_id')).toBe('55');
    expect(url.searchParams.get('cd_id')).toBe('12');
    expect(url.searchParams.get('direct_contract')).toBe('12');
    expect(url.searchParams.get('customer_number')).toBe('C123');
    expect(url.searchParams.get('no_ui')).toBe('true');
  });

  it('refuse un jeton non délivré', async () => {
    vi.stubGlobal('fetch', async () => Response.json({ token: { Succeed: false } }));
    await expect(
      new CalindaClient(config).createTemporaryToken('C123', 55, 66),
    ).rejects.toBeInstanceOf(CalindaError);
  });

  it('refuse une réponse en erreur', async () => {
    vi.stubGlobal('fetch', async () => new Response('boom', { status: 500 }));
    await expect(new CalindaClient(config).createContract('C123')).rejects.toBeInstanceOf(
      CalindaError,
    );
  });

  it("envoie le PDF en multipart et lit l'id du contrat", async () => {
    const fetchMock = vi.fn(async () => Response.json({ id: 99 }));
    vi.stubGlobal('fetch', fetchMock);

    const id = await new CalindaClient(config).uploadContract(
      55,
      Buffer.from('%PDF-1.4'),
      'CT0001.pdf',
    );

    expect(id).toBe(99);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [URL, RequestInit];
    expect(url.searchParams.get('m')).toBe('uploadContract');
    expect(url.searchParams.get('id')).toBe('55');
    expect(init.body).toBeInstanceOf(FormData);
  });
});
