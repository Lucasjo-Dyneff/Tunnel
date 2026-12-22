import {
  BadRequestException,
  Body,
  Controller,
  HttpCode,
  Post,
} from '@nestjs/common';
import type { SimulateOffersResponse } from '@tunnel/shared';
import { z } from 'zod';
import { OffersService } from './offers.service.js';

const meterNumber = z
  .string()
  .regex(/^\d{14}$/, 'Le n° de compteur compte 14 chiffres');

const simulateSchema = z
  .object({
    energy: z.enum(['electricity', 'gas']),
    situation: z.enum(['change', 'movedIn']),
    partnerToken: z.string().trim().min(1).max(200).nullish(),
    meterNumber: meterNumber.nullish(),
    address: z
      .object({
        postcode: z.string().regex(/^\d{5}$/, 'Code postal invalide'),
        city: z.string().trim().min(1).max(100),
      })
      .nullish(),
    startDate: z.iso.date().nullish(),
    electricity: z
      .object({
        power: z.number().int().min(3).max(36),
        option: z.enum(['BASE', 'HPHC']),
        kwh: z.number().positive().max(100_000).optional(),
      })
      .nullish(),
    gas: z.object({ kwh: z.number().positive().max(1_000_000) }).nullish(),
  })
  .refine((body) => body.meterNumber || body.address, {
    message: 'Un n° de compteur ou une adresse est requis',
  });

@Controller('offers')
export class OffersController {
  constructor(private readonly offers: OffersService) {}

  /**
   * POST /offers/simulate : offres proposées au particulier et leur prix.
   * Une énergie par appel (le front appelle deux fois pour « Les deux »).
   */
  @Post('simulate')
  @HttpCode(200)
  simulate(@Body() body: unknown): Promise<SimulateOffersResponse> {
    const parsed = simulateSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(z.flattenError(parsed.error).fieldErrors);
    }
    return this.offers.simulate(parsed.data);
  }
}
