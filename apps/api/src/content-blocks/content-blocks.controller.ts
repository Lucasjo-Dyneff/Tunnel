import {
  BadRequestException,
  Controller,
  Get,
  NotFoundException,
  Param,
} from '@nestjs/common';
import { ContentBlocksService } from './content-blocks.service.js';
import { ContentBlockDto } from '@tunnel/shared';

@Controller('content-blocks')
export class ContentBlocksController {
  constructor(private readonly contentBlocks: ContentBlocksService) {}

  @Get(':reference')
  async getContentBlock(
    @Param('reference') reference: string,
  ): Promise<ContentBlockDto> {
    const block = await this.contentBlocks.getContentBlocks(reference);
    if (!block) throw new NotFoundException('Bloc de contenu introuvable');
    return block;
  }
}
