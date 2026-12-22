import { Module } from '@nestjs/common';
import { EnergycomClient } from './energycom/energycom.client.js';
import { HaugazelClient } from './haugazel/haugazel.client.js';
import { OffersController } from './offers.controller.js';
import { OffersService } from './offers.service.js';

@Module({
  controllers: [OffersController],
  providers: [OffersService, HaugazelClient, EnergycomClient],
  // Réutilisé par MetersModule (vérification des compteurs)
  exports: [EnergycomClient],
})
export class OffersModule {}
