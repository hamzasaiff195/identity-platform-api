import { Injectable } from '@nestjs/common';

export interface DocumentChunk {
  chunkIndex: number;
  content: string;
  tokenCount: number;
}

@Injectable()
export class DocumentChunkerService {
  private readonly maxCharacters = 2000;
  private readonly overlapCharacters = 200;

  chunk(content: string): DocumentChunk[] {
    const normalized = content.replace(/\s+/g, ' ').trim();

    if (!normalized) {
      return [];
    }

    const chunks: DocumentChunk[] = [];

    let start = 0;
    let chunkIndex = 0;

    while (start < normalized.length) {
      let end = Math.min(start + this.maxCharacters, normalized.length);

      if (end < normalized.length) {
        const lastSpace = normalized.lastIndexOf(' ', end);

        if (lastSpace > start) {
          end = lastSpace;
        }
      }

      const chunk = normalized.slice(start, end).trim();

      if (chunk) {
        chunks.push({
          chunkIndex,
          content: chunk,
          tokenCount: this.estimateTokenCount(chunk),
        });

        chunkIndex++;
      }

      if (end >= normalized.length) {
        break;
      }

      start = Math.max(end - this.overlapCharacters, start + 1);
    }

    return chunks;
  }

  private estimateTokenCount(content: string): number {
    return Math.ceil(content.length / 4);
  }
}
