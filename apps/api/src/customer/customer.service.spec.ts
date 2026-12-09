import type { AddressService } from '../address/address.service.js';
import type { Address } from '../address/address.types.js';
import type { ExternalApiClient } from '../external-api/index.js';
import { CustomerService } from './customer.service.js';

interface RawAddress {
  street?: string;
  streetNumber?: string;
  postalCode?: string;
  city?: string;
  /** GSRN par contrat */
  contracts?: string[][];
}

const tag = (name: string, value?: string) =>
  value === undefined ? '' : `<ns2:${name}>${value}</ns2:${name}>`;

// Client au format XML de l'API Dyneff (données fictives)
const customerXml = (id: string, a: RawAddress) => `
<ns2:customerContracts>
  <ns2:customerNbr>N${id}</ns2:customerNbr>
  <ns2:customerId>${id}</ns2:customerId>
  <ns2:individual><ns2:lastName>Martin</ns2:lastName><ns2:firstName>Jean</ns2:firstName></ns2:individual>
  <ns2:address>
    ${tag('street', a.street)}${tag('streetNumber', a.streetNumber)}
    ${tag('postalCode', a.postalCode)}${tag('townName', a.city)}
  </ns2:address>
  <ns2:contact><ns2:phone1>0612345678</ns2:phone1></ns2:contact>
  ${a.contracts ? `<ns2:contracts>${a.contracts.map((gsrns) => `<ns2:contract><ns2:deliveryPoints>${gsrns.map((g) => `<ns2:deliveryPoint>${tag('gsrn', g)}</ns2:deliveryPoint>`).join('')}</ns2:deliveryPoints></ns2:contract>`).join('')}</ns2:contracts>` : ''}
</ns2:customerContracts>`;

const answer = (customers: [string, RawAddress][]) => `<?xml version="1.0"?>
<ns2:customerContractSearchAnswer xmlns:ns2="http://example.test/ns">
  <ns2:customerContractsResults>${customers.map(([id, a]) => customerXml(id, a)).join('')}</ns2:customerContractsResults>
</ns2:customerContractSearchAnswer>`;

const papin: Address = {
  id: 'ban-papin-22',
  label: '22 Rue Denis Papin 66250 Saint-Laurent-de-la-Salanque',
  housenumber: '22',
  street: '22 Rue Denis Papin',
  postcode: '66250',
  city: 'Saint-Laurent-de-la-Salanque',
  lat: 0,
  lng: 0,
};

// Adresse Dyneff mal écrite (« R » pour « Rue ») : seule la BAN la reconnaît
const papinRaw = (postalCode = '66250'): RawAddress => ({
  street: 'R DENIS PAPIN',
  streetNumber: '22',
  postalCode,
});

/**
 * Dyneff simulée : `byQuery` donne les clients renvoyés pour chaque texte
 * recherché (une seule page). BAN simulée : `papin` pour toute requête qui la
 * décrit.
 */
function setup(byQuery: Record<string, [string, RawAddress][]>) {
  const get = vi.fn(
    (_path: string, { query }: { query: { query: string; offset: number } }) =>
      Promise.resolve(
        answer(query.offset === 0 ? (byQuery[query.query] ?? []) : []),
      ),
  );
  const search = vi.fn((query: string) =>
    Promise.resolve(/papin/i.test(query) && /\b22\b/.test(query) ? [papin] : []),
  );
  const service = new CustomerService(
    { get } as unknown as ExternalApiClient,
    { search } as unknown as AddressService,
  );
  const queries = () => get.mock.calls.map(([, options]) => options.query.query);
  return { service, get, search, queries };
}

describe('CustomerService.getCustomerByAddr', () => {
  it('interroge Dyneff par code postal en une seule page', async () => {
    const { service, get } = setup({ '66250': [['1', papinRaw()]] });

    await service.getCustomerByAddr(papin.label);

    expect(get).toHaveBeenCalledWith('customerContracts/v1/search', {
      query: { query: '66250', pageSize: 1000, offset: 0 },
      headers: { Accept: 'application/xml' },
    });
    expect(get).not.toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ query: expect.objectContaining({ offset: 1000 }) }),
    );
  });

  it('lance Dyneff sans attendre la réponse de la BAN', async () => {
    const { service, get, search, queries } = setup({ '66250': [['1', papinRaw()]] });
    let answerBan: (value: Address[]) => void = () => {};
    search.mockReturnValueOnce(new Promise((resolve) => (answerBan = resolve)));

    const pending = service.getCustomerByAddr(papin.label);
    expect(get).toHaveBeenCalledTimes(1);
    answerBan([papin]);

    expect(await pending).toMatchObject({ success: true });
    // Le code postal déjà demandé n'est pas redemandé
    expect(queries()).toEqual(['66250', 'Saint-Laurent-de-la-Salanque']);
  });

  it('recherche le code postal de la BAN si le texte en donnait un autre', async () => {
    const { service, queries } = setup({ '66250': [['1', papinRaw()]] });

    const result = await service.getCustomerByAddr('22 rue Denis Papin 66000');

    expect(result).toMatchObject({ success: true, customer: { id: '1' } });
    expect(queries()).toEqual(['66000', 'Saint-Laurent-de-la-Salanque', '66250']);
  });

  it('garde en cache les clients d’un code postal', async () => {
    const { service, get } = setup({ '66250': [['1', papinRaw()]] });

    await service.getCustomerByAddr(papin.label);
    await service.getCustomerByAddr(papin.label);

    expect(get).toHaveBeenCalledTimes(2) // code postal + ville, une seule fois chacun;
  });

  it('renvoie les points de livraison de tous les contrats, sans doublon', async () => {
    const { service } = setup({
      '66250': [['1', { ...papinRaw(), contracts: [['01234567890123'], ['01234567890123', '98765432109876']] }]],
    });

    expect(await service.getCustomerByAddr(papin.label)).toMatchObject({
      success: true,
      customer: { deliveryPoints: [{ gsrn: '01234567890123' }, { gsrn: '98765432109876' }] },
    });
  });

  it('renvoie une liste vide pour un client sans contrat', async () => {
    const { service } = setup({ '66250': [['1', papinRaw()]] });

    expect(await service.getCustomerByAddr(papin.label)).toMatchObject({
      customer: { deliveryPoints: [] },
    });
  });

  it('reconnaît sans appel BAN une adresse déjà bien écrite', async () => {
    const { service, search } = setup({
      '66250': [
        ['1', { street: '22 RUE DENIS PAPIN', postalCode: '66250', city: 'ST LAURENT DE LA SALANQUE' }],
      ],
    });

    const result = await service.getCustomerByAddr(papin.label);

    expect(result).toMatchObject({
      success: true,
      customer: { id: '1', phone: '0612345678' },
      address: papin.label,
    });
    expect(search).toHaveBeenCalledTimes(1);
  });

  it('normalise par la BAN une adresse mal écrite', async () => {
    const { service, search } = setup({ '66250': [['1', papinRaw()]] });

    const result = await service.getCustomerByAddr(papin.label);

    expect(result).toMatchObject({ success: true, customer: { id: '1' } });
    expect(search).toHaveBeenCalledWith('22 R DENIS PAPIN 66250', 1);
  });

  it('cherche par ville en dernier recours les clients sans code postal', async () => {
    const { service, queries } = setup({
      'Saint-Laurent-de-la-Salanque': [
        ['autre', papinRaw('85390')],
        ['sans-cp', { street: 'R DENIS PAPIN', streetNumber: '22', city: 'SAINT LAURENT DE LA SALANQUE' }],
      ],
    });

    const result = await service.getCustomerByAddr(papin.label);

    expect(result).toMatchObject({ success: true, customer: { id: 'sans-cp' } });
    expect(queries()).toEqual(['66250', 'Saint-Laurent-de-la-Salanque']);
  });

  it("ignore sans appel BAN les clients d'un autre code postal", async () => {
    const { service, search } = setup({
      'Saint-Laurent-de-la-Salanque': [['autre', papinRaw('85390')]],
    });

    await service.getCustomerByAddr(papin.label);

    expect(search).toHaveBeenCalledTimes(1);
  });

  it('teste d’abord les rues ressemblantes et s’arrête au premier trouvé', async () => {
    const others: [string, RawAddress][] = Array.from({ length: 20 }, (_, i) => [
      `autre-${i}`,
      { street: `RUE DENIS ${i}`, postalCode: '66250' },
    ]);
    const { service, search } = setup({ '66250': [...others, ['bon', papinRaw()]] });

    const result = await service.getCustomerByAddr(papin.label);

    expect(result).toMatchObject({ success: true, customer: { id: 'bon' } });
    // 1 (adresse cherchée) + 1 lot de 10 : les 10 autres ne sont jamais normalisés
    expect(search).toHaveBeenCalledTimes(1 + 10);
  });

  it('ne normalise pas les clients sans mot commun avec la rue', async () => {
    const others: [string, RawAddress][] = Array.from({ length: 20 }, (_, i) => [
      `autre-${i}`,
      { street: `RUE VOLTAIRE`, streetNumber: `${i}`, postalCode: '66250' },
    ]);
    const { service, search } = setup({ '66250': others });

    expect(await service.getCustomerByAddr(papin.label)).toMatchObject({ success: false });
    expect(search).toHaveBeenCalledTimes(1);
  });

  it('réessaie une fois un appel BAN en échec', async () => {
    const { service, search } = setup({ '66250': [['1', papinRaw()]] });
    search.mockResolvedValueOnce([papin]).mockRejectedValueOnce(new Error('429'));

    const result = await service.getCustomerByAddr(papin.label);

    expect(result).toMatchObject({ success: true, customer: { id: '1' } });
  });

  it('renvoie success: false quand aucun client ne correspond', async () => {
    const { service } = setup({
      '66250': [['1', { street: 'RUE VOLTAIRE', streetNumber: '3', postalCode: '66250' }]],
    });

    expect(await service.getCustomerByAddr(papin.label)).toEqual({
      success: false,
      message: 'Aucun client ne correspond à cette adresse',
    });
  });

  it("renvoie success: false si l'adresse cherchée n'a pas de numéro", async () => {
    const { service, get, search } = setup({});
    search.mockResolvedValueOnce([{ ...papin, housenumber: null }]);

    expect(await service.getCustomerByAddr('Rue Denis Papin')).toMatchObject({
      success: false,
    });
    expect(get).not.toHaveBeenCalled();
  });

  it("ne dépasse pas 20 vérifications BAN par seconde", async () => {
    vi.useFakeTimers();
    try {
      const others: [string, RawAddress][] = Array.from({ length: 30 }, (_, i) => [
        `autre-${i}`,
        { street: "RUE DENIS PAPIN", streetNumber: `${100 + i}`, postalCode: "66250" },
      ]);
      const { service, search } = setup({ "66250": others });
      search.mockImplementation((query: string) =>
        Promise.resolve(query === papin.label ? [papin] : [{ ...papin, id: query, label: query }]),
      );

      const pending = service.getCustomerByAddr(papin.label);
      await vi.advanceTimersByTimeAsync(0);
      expect(search).toHaveBeenCalledTimes(20);

      await vi.advanceTimersByTimeAsync(1000);
      expect(await pending).toMatchObject({ success: false });
      expect(search).toHaveBeenCalledTimes(31);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("CustomerService.prefetch", () => {
  it("met en cache le code postal et la ville sans attendre", async () => {
    const { service, get, queries } = setup({ "66250": [["1", papinRaw()]] });

    service.prefetch("66250", "Saint-Laurent-de-la-Salanque");
    expect(queries()).toEqual(["66250", "Saint-Laurent-de-la-Salanque"]);

    expect(await service.getCustomerByAddr(papin.label)).toMatchObject({ success: true });
    expect(get).toHaveBeenCalledTimes(2);
  });

  it("n'échoue pas si Dyneff est indisponible", async () => {
    const { service, get } = setup({});
    get.mockRejectedValue(new Error("502"));

    expect(() => service.prefetch("66250", "Perpignan")).not.toThrow();
    await Promise.resolve();
  });
});
