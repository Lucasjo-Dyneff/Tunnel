import { Module } from '@nestjs/common';
import { EnergycomClient } from './energycom/energycom.client.js';
import { HaugazelClient } from './haugazel/haugazel.client.js';
import { OfferProbeService } from './offer-probe.service.js';
import { OffersController } from './offers.controller.js';
import { OffersService } from './offers.service.js';

@Module({
  controllers: [OffersController],
  providers: [OffersService, HaugazelClient, EnergycomClient, OfferProbeService],
  // Réutilisés par MetersModule (vérification des compteurs) et par
  // ContractsModule (profil, prix et appels Haugazel du contrat)
  exports: [EnergycomClient, HaugazelClient, OffersService],
})
export class OffersModule {}
