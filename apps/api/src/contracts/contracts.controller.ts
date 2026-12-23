import {
  BadRequestException,
  Body,
  Controller,
  HttpCode,
  Post,
} from '@nestjs/common';
import type { CreateSignatureSessionResponse } from '@tunnel/shared';
import { z } from 'zod';
import { ContractsService } from './contracts.service.js';

const address = z.object({
  number: z.string().trim().max(20),
  street: z.string().trim().min(1).max(200),
  postcode: z.string().regex(/^\d{5}$/, 'Code postal invalide'),
  city: z.string().trim().min(1).max(100),
  complement: z.string().trim().max(200).nullish(),
});

const meterNumber = z
  .string()
  .regex(/^\d{14}$/, 'Le n° de compteur compte 14 chiffres');

const sessionSchema = z.object({
  energy: z.enum(['electricity', 'gas']),
  situation: z.enum(['change', 'movedIn']),
  haugazelCode: z.string().trim().min(1).max(200),
  meterNumber,
  startDate: z.iso.date().nullish(),
  partnerToken: z.string().trim().min(1).max(200).nullish(),
  address: z.object({
    postcode: z.string().regex(/^\d{5}$/, 'Code postal invalide'),
    city: z.string().trim().min(1).max(100),
  }),
  electricity: z
    .object({
      power: z.number().int().min(3).max(36),
      option: z.enum(['BASE', 'HPHC']),
      kwh: z.number().positive().max(100_000).optional(),
    })
    .nullish(),
  gas: z.object({ kwh: z.number().positive().max(1_000_000) }).nullish(),
  meterState: z
    .enum([
      'in_service',
      'active',
      'inactive',
      'cut',
      'never_activated',
      'out_of_service',
      'under_construction',
    ])
    .nullish(),
  smartMeter: z.boolean().nullish(),
  holder: z.object({
    gender: z.enum(['MO', 'MA']).nullish(),
    firstName: z.string().trim().min(1).max(100),
    lastName: z.string().trim().min(1).max(100),
    birthDate: z.iso.date().nullish(),
    email: z.email().max(200),
    mobile: z.string().regex(/^0[1-9]\d{8}$/, 'Téléphone invalide'),
    phone: z
      .string()
      .regex(/^0[1-9]\d{8}$/)
      .nullish(),
  }),
  consumptionAddress: address,
  invoicingAddress: address,
  bank: z.object({
    iban: z.string().regex(/^FR\d{2}\s?(\d{4}\s?){5}\d{3}$/, 'IBAN invalide'),
    // Exigé par le mandat SEPA : Haugazel refuse de le générer sans BIC
    bic: z
      .string()
      .regex(/^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/, 'BIC invalide'),
    holderFirstName: z.string().trim().min(1).max(100).nullish(),
    holderLastName: z.string().trim().min(1).max(100).nullish(),
  }),
  billingDay: z.union([z.literal(5), z.literal(15)]),
});

const resultSchema = z.object({
  energy: z.enum(['electricity', 'gas']),
  situation: z.enum(['change', 'movedIn']),
  contractNumber: z.string().trim().min(1).max(50),
  calindaContractId: z.string().regex(/^\d+$/).max(20),
  signed: z.boolean(),
  meterState: sessionSchema.shape.meterState,
});

@Controller('contracts')
export class ContractsController {
  constructor(private readonly contracts: ContractsService) {}

  /**
   * POST /contracts/signature-session : crée le contrat (Haugazel) et la
   * signature (Calinda) ; retourne le jeton de l'iframe de signature.
   */
  @Post('signature-session')
  @HttpCode(200)
  createSession(@Body() body: unknown): Promise<CreateSignatureSessionResponse> {
    const parsed = sessionSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(z.flattenError(parsed.error).fieldErrors);
    }
    return this.contracts.createSignatureSession(parsed.data);
  }

  /** POST /contracts/signature-result : signé ou refusé, annoncé par l'iframe */
  @Post('signature-result')
  @HttpCode(204)
  async complete(@Body() body: unknown): Promise<void> {
    const parsed = resultSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(z.flattenError(parsed.error).fieldErrors);
    }
    await this.contracts.completeSignature(parsed.data);
  }
}
