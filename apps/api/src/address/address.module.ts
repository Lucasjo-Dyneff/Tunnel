import { Module } from '@nestjs/common';
import { AddressController } from './address.controller.js';
import { AddressService } from './address.service.js';
import { BanClient } from './ban.client.js';

@Module({
  controllers: [AddressController],
  providers: [AddressService, BanClient],
})
export class AddressModule {}
