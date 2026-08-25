import { Module } from '@nestjs/common';

import { AuthorizationModule } from '../../authorization/authorization.module';
import { EmbeddingModule } from '../embeddings/embedding.module';

import { AiSearchController } from './ai-search.controller';
import { AiSearchService } from './ai-search.service';

@Module({
  imports: [AuthorizationModule, EmbeddingModule],
  controllers: [AiSearchController],
  providers: [AiSearchService],
  exports: [AiSearchService],
})
export class AiSearchModule {}
