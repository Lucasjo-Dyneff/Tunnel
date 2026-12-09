import { Module } from '@nestjs/common';
import { AddressModule } from '../address/address.module.js';
import { ExternalApiModule } from '../external-api/index.js';
import { CustomerController } from './customer.controller.js';
import { CustomerService, DYNEFF } from './customer.service.js';

@Module({
  imports: [ExternalApiModule.register(DYNEFF), AddressModule],
  controllers: [CustomerController],
  providers: [CustomerService],
})
export class CustomerModule {}
