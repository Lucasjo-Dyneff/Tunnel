import {
  BadRequestException,
  Controller,
  Body,
  Get,
  HttpCode,
  NotFoundException,
  Post,
  Query,
} from '@nestjs/common';
import { z } from 'zod';
import { CustomerService } from './customer.service.js';

const byAddressSchema = z.object({
  address: z
    .string({ error: 'Indiquez une adresse' })
    .trim()
    .min(3, 'Adresse trop courte')
    .max(200, 'Adresse trop longue'),
});

const prefetchSchema = z.object({
  postcode: z.string().regex(/^\d{5}$/, 'Code postal invalide'),
  city: z.string().trim().min(1).max(100),
});

@Controller('customers')
export class CustomerController {
  constructor(private readonly customers: CustomerService) {}

  /** GET /customers/by-address?address=22 Rue Denis Papin 66250 Saint-Laurent-de-la-Salanque */
  @Get('by-address')
  async getCustomerByAddr(@Query() query: Record<string, string>) {
    const parsed = byAddressSchema.safeParse(query);
    if (!parsed.success) {
      throw new BadRequestException(z.flattenError(parsed.error).fieldErrors);
    }
    const result = await this.customers.getCustomerByAddr(parsed.data.address);
    // 404 avec le corps { success: false, message }
    if (!result.success) throw new NotFoundException(result);
    return result;
  }

  /**
   * POST /customers/prefetch { postcode, city } → 204 immédiat.
   * Met en cache les clients de la zone avant que l'adresse soit choisie.
   */
  @Post('prefetch')
  @HttpCode(204)
  prefetch(@Body() body: unknown) {
    const parsed = prefetchSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(z.flattenError(parsed.error).fieldErrors);
    }
    this.customers.prefetch(parsed.data.postcode, parsed.data.city);
  }
}
