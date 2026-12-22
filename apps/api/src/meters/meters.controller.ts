import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  HttpCode,
  Post,
} from '@nestjs/common';
import type { MeterLookupResponse } from '@tunnel/shared';
import { z } from 'zod';
import { MetersService } from './meters.service.js';

const lookupSchema = z.object({
  energy: z.enum(['electricity', 'gas']),
  situation: z.enum(['change', 'movedIn']),
  meterNumber: z
    .string()
    .regex(/^\d{14}$/, 'Le n° de compteur compte 14 chiffres'),
});

@Controller('meters')
export class MetersController {
  constructor(private readonly meters: MetersService) {}

  /**
   * POST /meters/lookup : le compteur existe-t-il chez le distributeur ?
   * Si oui : puissance, option, consommation (gaz) et adresse du logement.
   * Réservé au changement de fournisseur : un emménagement n'interroge pas
   * le distributeur (403).
   */
  @Post('lookup')
  @HttpCode(200)
  lookup(@Body() body: unknown): Promise<MeterLookupResponse> {
    const parsed = lookupSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(z.flattenError(parsed.error).fieldErrors);
    }
    if (parsed.data.situation !== 'change') {
      throw new ForbiddenException(
        'Recherche de compteur réservée au changement de fournisseur',
      );
    }
    return this.meters.lookup(parsed.data.energy, parsed.data.meterNumber);
  }
}
