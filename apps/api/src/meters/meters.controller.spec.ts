import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { MetersController } from './meters.controller.js';
import type { MetersService } from './meters.service.js';

const setup = () => {
  const meters = { lookup: vi.fn(async () => ({ status: 'not_found' })) };
  return {
    controller: new MetersController(meters as unknown as MetersService),
    meters,
  };
};

describe('MetersController', () => {
  it("emménagement : aucune demande n'est faite au distributeur", () => {
    const { controller, meters } = setup();
    expect(() =>
      controller.lookup({
        energy: 'gas',
        situation: 'movedIn',
        meterNumber: '21128146619280',
      }),
    ).toThrow(ForbiddenException);
    expect(meters.lookup).not.toHaveBeenCalled();
  });

  it('refuse un n° qui ne compte pas 14 chiffres', () => {
    const { controller, meters } = setup();
    expect(() =>
      controller.lookup({
        energy: 'gas',
        situation: 'change',
        meterNumber: '1234',
      }),
    ).toThrow(BadRequestException);
    expect(meters.lookup).not.toHaveBeenCalled();
  });

  it('changement de fournisseur : interroge le distributeur', async () => {
    const { controller, meters } = setup();
    await controller.lookup({
      energy: 'electricity',
      situation: 'change',
      meterNumber: '09712286431517',
    });
    expect(meters.lookup).toHaveBeenCalledWith('electricity', '09712286431517');
  });
});
