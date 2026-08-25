import { Injectable, InternalServerErrorException } from '@nestjs/common';

import type { EmbeddingProvider } from './embedding.interface';

interface OllamaEmbeddingResponse {
  model: string;
  embeddings: number[][];
}

@Injectable()
export class OllamaEmbeddingProvider implements EmbeddingProvider {
  private readonly baseUrl =
    process.env.OLLAMA_BASE_URL ?? 'http://localhost:11434';

  private readonly model =
    process.env.AI_EMBEDDING_MODEL ?? 'nomic-embed-text:latest';

  private readonly dimensions = 768;

  async embed(text: string): Promise<number[]> {
    const response = await fetch(`${this.baseUrl}/api/embed`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: this.model,
        input: text,
      }),
    });

    if (!response.ok) {
      const body = await response.text();

      throw new InternalServerErrorException(
        `Embedding provider failed: ${body}`,
      );
    }

    const data = (await response.json()) as OllamaEmbeddingResponse;

    const embedding = data.embeddings?.[0];

    if (!embedding || embedding.length === 0) {
      throw new InternalServerErrorException(
        'Embedding provider returned an empty embedding',
      );
    }

    return embedding;
  }

  async embedMany(texts: string[]): Promise<number[][]> {
    if (texts.length === 0) {
      return [];
    }

    const response = await fetch(`${this.baseUrl}/api/embed`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: this.model,
        input: texts,
      }),
    });

    if (!response.ok) {
      const body = await response.text();

      throw new InternalServerErrorException(
        `Embedding provider failed: ${body}`,
      );
    }

    const data = (await response.json()) as OllamaEmbeddingResponse;

    if (!data.embeddings || data.embeddings.length !== texts.length) {
      throw new InternalServerErrorException(
        'Embedding provider returned an invalid batch response',
      );
    }

    return data.embeddings;
  }

  getDimensions(): number {
    return this.dimensions;
  }

  getModel(): string {
    return this.model;
  }
}
