import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { xmlParser } from '../xml.js';
import {
  isPointInactive,
  latestEstimate,
  parseDeliveryPointResponse,
} from './energycom.parser.js';
import { buildDeliveryPointRequest } from './energycom.xml.js';

const fixture = (name: string) =>
  readFileSync(join(import.meta.dirname, '../__fixtures__', name), 'utf8');

describe('parseDeliveryPointResponse', () => {
  it('lit un PCE et ses estimations de consommation', () => {
    const { point, estimates } = parseDeliveryPointResponse(
      fixture('energycom-pce-with-estimate.xml'),
    );

    expect(point).toMatchObject({
      meterNumber: '21128146619280',
      postcode: '85800',
      city: 'ST GILLES CROIX DE VIE',
      gridRate: 'T2',
    });
    expect(estimates.length).toBeGreaterThan(0);
    expect(latestEstimate(estimates)?.kwh).toBe(17000);
  });

  it('lit un PDL C5 : catégorie, option réseau, puissance', () => {
    const { point } = parseDeliveryPointResponse(
      fixture('energycom-pdl-c5-hphc.xml'),
    );

    expect(point).toMatchObject({
      category: 'C5',
      gridRate: 'BTINFMUDT',
      contractedCapacity: 12,
      timeframeCapacities: [],
      deliveryStatus: 'ACTIVE',
    });
  });

  it('lit les puissances par plage horaire d’un PDL C4', () => {
    const { point } = parseDeliveryPointResponse(
      fixture('energycom-pdl-c4.xml'),
    );

    expect(point?.category).toBe('C4');
    expect(point?.contractedCapacity).toBe(60);
    expect(point?.timeframeCapacities).toEqual([60, 60, 60, 60, 60]);
  });

  it('renvoie un point vide sans message GeneralMasterData', () => {
    expect(
      parseDeliveryPointResponse(
        '<ResponseMessageList><resultset/></ResponseMessageList>',
      ),
    ).toEqual({
      point: null,
      estimates: [],
    });
  });
});

describe('latestEstimate / isPointInactive', () => {
  it('garde l’estimation la plus récente', () => {
    expect(
      latestEstimate([
        { kwh: 1, fromDate: '2019-04-01+02:00', toDate: '2020-04-01+02:00' },
        { kwh: 2, fromDate: '2020-04-01+02:00', toDate: '2021-04-01+02:00' },
        { kwh: 3, fromDate: '2020-01-01+01:00', toDate: null },
      ])?.kwh,
    ).toBe(2);
    expect(latestEstimate([])).toBeNull();
  });

  it('écarte un compteur en construction ou inactif', () => {
    const point = {
      meterNumber: null,
      state: 'IN_USE',
      deliveryStatus: 'ACTIVE',
      street: null,
      postcode: null,
      city: null,
      gridRate: null,
      category: null,
      contractedCapacity: null,
      timeframeCapacities: [],
    };
    expect(isPointInactive(point)).toBe(false);
    expect(isPointInactive({ ...point, state: 'UNDER_CONSTRUCTION' })).toBe(
      true,
    );
    expect(isPointInactive({ ...point, deliveryStatus: 'INACTIVE' })).toBe(
      true,
    );
  });
});

describe('buildDeliveryPointRequest', () => {
  const input = {
    meterNumber: '09712286431517',
    supplierId: 'SUPPLIER',
    gridOperator: 'GRID',
    transactionId: 'tx-1',
  };

  it('demande les données d’un PDL avec l’accord du client', () => {
    const body = xmlParser.parse(
      buildDeliveryPointRequest({
        ...input,
        energy: 'electricity',
        mockResponse: false,
      }),
    ).DeliveryPoints_Information_Request;

    expect(body).toMatchObject({
      transactionid: 'tx-1',
      market: 'EL',
      gridoperator: 'GRID',
    });
    expect(body.informationrequest).toMatchObject({
      gsrn: '09712286431517',
      globalauthorization: 'true',
    });
  });

  it('ajoute la réponse simulée en recette', () => {
    const xml = buildDeliveryPointRequest({
      ...input,
      energy: 'gas',
      mockResponse: true,
    });
    expect(xml).toContain(
      '<transactionid context="MockResponse">RecupererDonneesPCEReponse-09712286431517</transactionid>',
    );
    expect(xml).toContain('<market>NG</market>');
  });
});

describe('parseDeliveryPointResponse : demande refusée', () => {
  const invalid = (content: string) => `<ResponseMessageList><resultset>
      <message><msgtype>Request</msgtype><msgcontext>Invalid</msgcontext>
      <counterpart>BackOffice</counterpart><msgdir>OUT</msgdir>
      <content>${content.replace(/</g, '&lt;').replace(/>/g, '&gt;')}</content></message>
    </resultset></ResponseMessageList>`;

  it('refus du distributeur (MARKET_REJECTION) : compteur inconnu', () => {
    const result = parseDeliveryPointResponse(
      invalid(
        '<RequestStatus><processdata><status>Rejected</status><reason>MARKET_REJECTION</reason><explanation>Numéro de PCE incorrect ou inconnu</explanation></processdata></RequestStatus>',
      ),
    );
    expect(result.point).toBeNull();
    expect(result.rejected).toBeUndefined();
  });

  it('refus technique (Unknown grid operator) : demande refusée', () => {
    expect(
      parseDeliveryPointResponse(
        invalid(
          '<RequestError><failingruleref>DlpInf-ToReq_v-Std-Dgo</failingruleref><comment>Unknown grid operator</comment></RequestError>',
        ),
      ).rejected,
    ).toBe(true);
  });

  it('repère un message Request / Invalid (ce n’est pas un compteur inconnu)', () => {
    const xml = `<ResponseMessageList><resultset>
      <message><msgtype>Request</msgtype><msgcontext>Invalid</msgcontext>
      <counterpart>BackOffice</counterpart><msgdir>OUT</msgdir></message>
    </resultset></ResponseMessageList>`;
    expect(parseDeliveryPointResponse(xml)).toMatchObject({
      point: null,
      rejected: true,
    });
  });
});
