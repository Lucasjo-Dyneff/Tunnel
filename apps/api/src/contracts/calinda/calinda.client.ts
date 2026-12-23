import { BadGatewayException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../config/env.js';

/** Délai maximal d'une requête vers Calinda */
const TIMEOUT_MS = 30_000;

/**
 * Durée de validité du jeton de signature : le temps de lire le contrat et de
 * le signer (CalindaHttpClient::createTemporaryToken)
 */
const TOKEN_VALIDITY_MS = 15 * 60_000;

/** Modes de signature de Calinda (CalindaManager::SIGNATURE_MODE_*) */
export const SignatureMode = {
  SMS: 1,
  TACTILE: 2,
  MAIL: 3,
  FACE_TO_FACE: 10,
  MAIL_SMS: 11,
} as const;
export type SignatureModeValue =
  (typeof SignatureMode)[keyof typeof SignatureMode];

/** Personne qui signe (client Calinda et signataire du contrat) */
export interface CalindaPerson {
  /** N° client Haugazel */
  customerNumber: string;
  /** MONSIEUR ou MADAME */
  civility: 'MONSIEUR' | 'MADAME';
  firstName: string;
  lastName: string;
  email: string;
  cellPhone: string;
  phone: string;
  address1: string;
  address2: string;
  postalCode: string;
  city: string;
}

/** Jeton de signature, tel que l'iframe Sell&Sign l'attend */
export interface CalindaToken {
  value: string;
  customerId: string;
  contractId: string;
  contractDefinitionId: string;
}

/** Réponse d'erreur de Calinda ou réponse inattendue */
export class CalindaError extends Error {
  constructor(
    readonly step: string,
    detail: string,
  ) {
    super(`Calinda : échec de ${step} (${detail})`);
    this.name = 'CalindaError';
  }
}

/**
 * Client HTTP de Calinda (Sell&Sign). URL de base : CALINDA_BASE_URL,
 * authentification par l'en-tête `j_token`.
 */
@Injectable()
export class CalindaClient {
  private readonly logger = new Logger('Calinda');
  private readonly baseUrl: string;
  private readonly jToken: string;
  private readonly contractDefinitionId: number;
  private readonly actorId: number;
  private readonly vendorEmail: string;

  constructor(config: ConfigService<Env, true>) {
    const url = config.get('CALINDA_BASE_URL', { infer: true });
    this.baseUrl = url.endsWith('/') ? url : `${url}/`;
    this.jToken = config.get('CALINDA_J_TOKEN', { infer: true });
    this.contractDefinitionId = config.get('CALINDA_CONTRACT_DEFINITION_ID', {
      infer: true,
    });
    this.actorId = config.get('CALINDA_SIGNATAIRE_ACTOR_ID', { infer: true });
    this.vendorEmail = config.get('CALINDA_VENDOR_EMAIL', { infer: true });
  }

  /** Crée le client Calinda, ou retrouve celui du même n° (selectOrCreateCustomer) */
  createClient(person: CalindaPerson, company = '', siret = '') {
    return this.json('createClient', 'calinda/hub/selling/model/customer/update', {
      query: { action: 'selectOrCreateCustomer' },
      body: {
        number: person.customerNumber,
        civility: person.civility,
        firstname: person.firstName,
        lastname: person.lastName,
        email: person.email,
        cell_phone: person.cellPhone,
        address_1: person.address1,
        postal_code: person.postalCode,
        city: person.city,
        country: 'FR',
        customer_code: person.customerNumber,
        company_name: company,
        registration_number: siret,
        address_2: person.address2,
        phone: person.phone,
        job_title: '',
        birthdate: '',
        birthplace: '',
      },
    });
  }

  /** Crée le contrat côté Calinda ; retourne son id */
  async createContract(customerNumber: string): Promise<number> {
    const contract = await this.json(
      'createContract',
      'calinda/hub/selling/model/contract/create',
      {
        query: { action: 'createContract' },
        body: {
          actor_id: this.actorId,
          date: Date.now(),
          vendor_email: this.vendorEmail,
          customer_number: customerNumber,
          contract_definition_id: this.contractDefinitionId,
          closed: false,
          message_title: '',
          message_body: '',
          filename: '',
          keep_on_move: true,
          transaction_id: '',
          customer_entity_id: -1,
        },
      },
    );
    return this.idOf('createContract', contract, 'id');
  }

  /** Propriété du contrat (type, canal) */
  addContractProperty(contractId: number, key: string, value: string) {
    return this.json(
      `updateContractOptions.${key}`,
      'calinda/hub/selling/model/contractproperty/insert',
      {
        query: { action: 'addContractProperty' },
        body: {
          key,
          value,
          // Tunnel web (pas de mode expert) : champs à remplir par le client
          to_fill_by_user: true,
          contract_id: contractId,
        },
      },
    );
  }

  /** Envoie le PDF du contrat (multipart) ; retourne l'id du contrat Calinda */
  async uploadContract(contractId: number, pdf: Buffer, filename: string) {
    const form = new FormData();
    form.append(
      'contents',
      new Blob([new Uint8Array(pdf)], { type: 'application/pdf' }),
      filename,
    );
    const contract = await this.request('loadContract', 'calinda/hub/selling/do', {
      query: { m: 'uploadContract', id: String(contractId) },
      form,
    });
    return this.idOf('loadContract', parseJson('loadContract', contract), 'id');
  }

  /** Crée le signataire (getOrCreateContractor) ; retourne son id */
  async createSignataire(person: CalindaPerson, company = ''): Promise<number> {
    const signataire = await this.json(
      'createSignataire',
      'calinda/hub/selling/model/contractor/create',
      {
        query: { action: 'getOrCreateContractor' },
        body: {
          customer_number: person.customerNumber,
          id: -1,
          civility: person.civility,
          firstname: person.firstName,
          lastname: person.lastName,
          email: person.email,
          cell_phone: person.cellPhone,
          address_1: person.address1,
          postal_code: person.postalCode,
          city: person.city,
          country: 'FR',
          phone: person.phone,
          address_2: person.address2,
          company_name: company,
          is_default: 'true',
          job_title: '',
          registration_number: 'siret_dyneff',
          birthdate: -1,
          birthplace: '',
          category: '',
        },
      },
    );
    return this.idOf('createSignataire', signataire, 'id');
  }

  /** Ajoute le signataire au contrat ; retourne l'id du « contractor » */
  async addSignataireToContract(
    signataireId: number,
    contractId: number,
    mode: SignatureModeValue,
  ): Promise<number> {
    const contractor = await this.json(
      'addSignataireToContract',
      'calinda/hub/selling/model/contractorsforcontract/insert',
      {
        query: { action: 'addContractorTo' },
        body: {
          contract_id: contractId,
          contractor_id: signataireId,
          signature_mode: mode,
          signature_status: 'NONE',
        },
      },
    );
    return this.idOf('addSignataireToContract', contractor, 'contractorId');
  }

  /** Jeton temporaire (15 minutes) pour ouvrir l'iframe de signature */
  async createTemporaryToken(
    customerNumber: string,
    contractId: number,
    contractorId: number,
  ): Promise<CalindaToken> {
    const response = (await this.json(
      'createTemporaryToken',
      'calinda/hub/createTemporaryToken.action',
      {
        body: {
          actorId: this.actorId,
          time: Date.now() + TOKEN_VALIDITY_MS,
          profile: 'sign_contract',
          parameters: {
            contract_definition_id: this.contractDefinitionId,
            customer_id: customerNumber,
            contract_id: String(contractId),
            contractor_id: String(contractorId),
          },
        },
      },
    )) as { token?: { Succeed?: boolean; token?: string } };

    if (!response.token?.Succeed || !response.token.token) {
      throw new CalindaError('createTemporaryToken', 'jeton refusé');
    }
    return {
      value: response.token.token,
      customerId: customerNumber,
      contractId: String(contractId),
      contractDefinitionId: String(this.contractDefinitionId),
    };
  }

  /**
   * Adresse de l'iframe de signature (sign_contract_index.html) ; le jeton
   * est dans l'URL, à ne jamais journaliser
   */
  signatureUrl(token: CalindaToken): string {
    const url = new URL('calinda/s/sign_contract_index.html', this.baseUrl);
    url.search = new URLSearchParams({
      direct_contract: token.contractDefinitionId,
      cd_id: token.contractDefinitionId,
      c_id: token.contractId,
      page: '1',
      no_ui: 'true',
      customer_number: token.customerId,
      j_token: token.value,
    }).toString();
    return url.toString();
  }

  /** Contrat prêt : déclenche l'envoi du contrat par courrier (mode « poste ») */
  async contractReady(contractId: string) {
    await this.request('contractReady', 'calinda/hub/selling/do', {
      query: { m: 'contractReady', c_id: contractId },
    });
  }

  private async json(
    step: string,
    path: string,
    options: { query?: Record<string, string>; body: unknown },
  ): Promise<unknown> {
    return parseJson(step, await this.request(step, path, options));
  }

  private async request(
    step: string,
    path: string,
    options: {
      query?: Record<string, string>;
      body?: unknown;
      form?: FormData;
    },
  ): Promise<string> {
    const url = new URL(path, this.baseUrl);
    for (const [name, value] of Object.entries(options.query ?? {})) {
      url.searchParams.set(name, value);
    }

    // Le Content-Type d'un multipart est posé par fetch (avec la frontière)
    const headers: Record<string, string> = { j_token: this.jToken };
    if (!options.form) headers['Content-Type'] = 'application/json';

    let response: Response;
    try {
      response = await fetch(url, {
        method: 'POST',
        headers,
        body: options.form ?? JSON.stringify(options.body ?? {}),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (error) {
      this.logger.error(`${step} injoignable : ${String(error)}`);
      throw new BadGatewayException('Le service de signature est injoignable');
    }

    const content = await response.text();
    if (!response.ok) {
      this.logger.error(
        `${step} refusé (${response.status}) : ${content.slice(0, 500)}`,
      );
      throw new CalindaError(step, `statut ${response.status}`);
    }
    return content;
  }

  private idOf(step: string, value: unknown, key: string): number {
    const id = Number((value as Record<string, unknown> | null)?.[key]);
    if (!Number.isFinite(id)) {
      throw new CalindaError(step, `« ${key} » absent de la réponse`);
    }
    return id;
  }
}

function parseJson(step: string, content: string): unknown {
  try {
    return JSON.parse(content);
  } catch {
    throw new CalindaError(step, 'réponse illisible');
  }
}
