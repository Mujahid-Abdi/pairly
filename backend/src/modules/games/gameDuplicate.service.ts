import { Language, Prisma, QuestionStatus } from '@prisma/client';
import { prisma } from '../../database/prisma';
import {
  jaccardSimilarity,
  normalizeTextForComparison,
} from '../ai/ai.quality';
import type { GameDuplicateConflictDto } from './game.types';

type DbClient = Prisma.TransactionClient | typeof prisma;

const DUPLICATE_SIMILARITY_THRESHOLD = 0.75;

/**
 * Checks incoming game question translations against existing APPROVED, DRAFT, and
 * PENDING_REVIEW game questions across English, Afan Oromo, and Amharic.
 * Never mutates or deletes existing records; reports conflicts for admin review.
 */
export async function detectGameQuestionDuplicates(
  translations: Array<{ language: Language; text: string }>,
  options?: {
    db?: DbClient;
    excludeQuestionId?: string;
    similarityThreshold?: number;
  },
): Promise<GameDuplicateConflictDto[]> {
  const db = options?.db ?? prisma;
  const threshold = options?.similarityThreshold ?? DUPLICATE_SIMILARITY_THRESHOLD;

  const normalizedIncoming = translations
    .map((tr) => ({
      language: tr.language,
      normalized: normalizeTextForComparison(tr.text),
    }))
    .filter((tr) => tr.normalized.length > 0);

  if (normalizedIncoming.length === 0) {
    return [];
  }

  const candidateRows = await db.gameQuestion.findMany({
    where: {
      moderationStatus: {
        in: [
          QuestionStatus.APPROVED,
          QuestionStatus.DRAFT,
          QuestionStatus.PENDING_REVIEW,
        ],
      },
      ...(options?.excludeQuestionId
        ? { id: { not: options.excludeQuestionId } }
        : {}),
    },
    select: {
      id: true,
      gameType: true,
      moderationStatus: true,
      translations: {
        select: {
          language: true,
          text: true,
        },
      },
    },
  });

  const conflicts: GameDuplicateConflictDto[] = [];
  const seenConflictIds = new Set<string>();

  for (const existing of candidateRows) {
    for (const incoming of normalizedIncoming) {
      for (const existingTr of existing.translations) {
        if (existingTr.language !== incoming.language) {
          continue;
        }
        const existingNorm = normalizeTextForComparison(existingTr.text);
        if (!existingNorm) continue;

        const similarity =
          existingNorm === incoming.normalized
            ? 1
            : jaccardSimilarity(existingNorm, incoming.normalized);

        if (similarity >= threshold && !seenConflictIds.has(existing.id)) {
          seenConflictIds.add(existing.id);
          conflicts.push({
            existingQuestionId: existing.id,
            existingStatus: existing.moderationStatus,
            gameType: existing.gameType,
            language: existingTr.language,
            similarity: Number(similarity.toFixed(2)),
            existingText: existingTr.text,
          });
        }
      }
    }
  }

  return conflicts;
}
