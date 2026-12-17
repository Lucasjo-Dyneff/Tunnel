import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class ContentBlocksService {
  constructor(private readonly prisma: PrismaService) {}

  async getContentBlocks(reference: string) {
    return await this.prisma.contentBlock.findUnique({
      where: { reference },
      select: { id: true, reference: true, content: true },
    });
  }
}
