import { BadRequestException } from '@nestjs/common';
import { CustomerController } from './customer.controller.js';
import type { CustomerService } from './customer.service.js';

function setup() {
  const prefetch = vi.fn();
  const controller = new CustomerController({
    prefetch,
  } as unknown as CustomerService);
  return { controller, prefetch };
}

describe('CustomerController.prefetch', () => {
  it('précharge un code postal et une ville valides', () => {
    const { controller, prefetch } = setup();

    controller.prefetch({ postcode: '66250', city: ' Saint-Laurent-de-la-Salanque ' });

    expect(prefetch).toHaveBeenCalledWith('66250', 'Saint-Laurent-de-la-Salanque');
  });

  it.each([
    { postcode: '6625', city: 'Perpignan' },
    { postcode: 'ddddd', city: 'Perpignan' },
    { postcode: '66250', city: '' },
    {},
  ])('refuse une zone invalide (%o)', (body) => {
    const { controller, prefetch } = setup();

    expect(() => controller.prefetch(body)).toThrow(BadRequestException);
    expect(prefetch).not.toHaveBeenCalled();
  });
});
