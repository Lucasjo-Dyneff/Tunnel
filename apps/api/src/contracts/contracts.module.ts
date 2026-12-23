import { Module } from '@nestjs/common';
import { OffersModule } from '../offers/offers.module.js';
import { CalindaClient } from './calinda/calinda.client.js';
import { ContractsController } from './contracts.controller.js';
import { ContractsService } from './contracts.service.js';

@Module({
  imports: [OffersModule],
  controllers: [ContractsController],
  providers: [ContractsService, CalindaClient],
})
export class ContractsModule {}
