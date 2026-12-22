import { Module } from '@nestjs/common';
import { OffersModule } from '../offers/offers.module.js';
import { MetersController } from './meters.controller.js';
import { MetersService } from './meters.service.js';

@Module({
  imports: [OffersModule],
  controllers: [MetersController],
  providers: [MetersService],
})
export class MetersModule {}
