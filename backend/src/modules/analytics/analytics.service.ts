import {
  AccountStatus,
  AnonymousReportRequestStatus,
  AnswerVisibilityMode,
  AssessmentQuestionSource,
  AssessmentStatus,
  Language,
} from '@prisma/client';
import { prisma } from '../../database/prisma';

export interface OverviewAnalyticsDto {
  users: {
    total: number;
    active: number;
    suspended: number;
    banned: number;
    registrationTrends: Array<{ date: string; count: number }>;
  };
  assessments: {
    total: number;
    draft: number;
    active: number;
    completed: number;
    cancelled: number;
    expired: number;
    completionRatePercent: number;
    cancellationRatePercent: number;
  };
  religionCombinations: Array<{ code: string; count: number }>;
  languageUsage: Array<{ language: Language; count: number }>;
  mostUsedQuestions: Array<{
    questionId: string;
    code: string;
    usageCount: number;
    promptPreview: string;
  }>;
  anonymousSharing: {
    revealedAnswerPreferences: number;
    pendingRequests: number;
    publishedReports: number;
  };
}

export const analyticsService = {
  /**
   * Computes aggregated platform KPIs and trend statistics without exposing PII,
   * usernames, Telegram IDs, or private participant answers.
   */
  async getOverview(): Promise<OverviewAnalyticsDto> {
    const [
      users,
      assessments,
      assessmentQuestions,
      revealedPrefs,
      pendingRequests,
      publishedReports,
    ] = await Promise.all([
      prisma.user.findMany({
        select: {
          accountStatus: true,
          preferredLanguage: true,
          createdAt: true,
        },
      }),
      prisma.assessment.findMany({
        select: {
          status: true,
          religionCombination: { select: { code: true } },
        },
      }),
      prisma.assessmentQuestion.findMany({
        where: { sourceType: AssessmentQuestionSource.STANDARD },
        select: {
          standardQuestionId: true,
          standardQuestion: {
            select: {
              id: true,
              code: true,
              translations: {
                where: { language: Language.ENGLISH },
                select: { text: true },
                take: 1,
              },
            },
          },
        },
      }),
      prisma.answerVisibilityPreference.count({
        where: { visibilityMode: AnswerVisibilityMode.VISIBLE_TO_PARTNER },
      }),
      prisma.anonymousReportRequest.count({
        where: { status: AnonymousReportRequestStatus.PENDING },
      }),
      prisma.anonymousReportPublication.count(),
    ]);

    let activeUsers = 0;
    let suspendedUsers = 0;
    let bannedUsers = 0;
    const trendMap = new Map<string, number>();
    const langMap = new Map<Language, number>([
      [Language.ENGLISH, 0],
      [Language.AFAN_OROMO, 0],
      [Language.AMHARIC, 0],
    ]);

    for (const u of users) {
      if (u.accountStatus === AccountStatus.ACTIVE) activeUsers += 1;
      else if (u.accountStatus === AccountStatus.SUSPENDED) suspendedUsers += 1;
      else if (u.accountStatus === AccountStatus.BANNED) bannedUsers += 1;

      langMap.set(
        u.preferredLanguage,
        (langMap.get(u.preferredLanguage) ?? 0) + 1,
      );

      const dateKey = u.createdAt.toISOString().slice(0, 10);
      trendMap.set(dateKey, (trendMap.get(dateKey) ?? 0) + 1);
    }

    let draftCount = 0;
    let activeCount = 0;
    let completedCount = 0;
    let cancelledCount = 0;
    let expiredCount = 0;
    const comboMap = new Map<string, number>();

    for (const a of assessments) {
      switch (a.status) {
        case AssessmentStatus.DRAFT:
        case AssessmentStatus.WAITING:
          draftCount += 1;
          break;
        case AssessmentStatus.ACTIVE:
          activeCount += 1;
          break;
        case AssessmentStatus.COMPLETED:
          completedCount += 1;
          break;
        case AssessmentStatus.CANCELLED:
          cancelledCount += 1;
          break;
        case AssessmentStatus.EXPIRED:
          expiredCount += 1;
          break;
      }

      const code = a.religionCombination?.code;
      if (code) {
        comboMap.set(code, (comboMap.get(code) ?? 0) + 1);
      }
    }

    const totalAssessments = assessments.length;
    const nonDraftTotal = Math.max(1, totalAssessments - draftCount);
    const completionRatePercent =
      totalAssessments === 0
        ? 0
        : Number(((completedCount / nonDraftTotal) * 100).toFixed(1));
    const cancellationRatePercent =
      totalAssessments === 0
        ? 0
        : Number(((cancelledCount / totalAssessments) * 100).toFixed(1));

    const questionCounts = new Map<
      string,
      { questionId: string; code: string; usageCount: number; promptPreview: string }
    >();
    for (const aq of assessmentQuestions) {
      if (!aq.standardQuestionId || !aq.standardQuestion) continue;
      const existing = questionCounts.get(aq.standardQuestionId);
      if (existing) {
        existing.usageCount += 1;
      } else {
        const code = aq.standardQuestion.code ?? aq.standardQuestion.id;
        questionCounts.set(aq.standardQuestionId, {
          questionId: aq.standardQuestionId,
          code,
          usageCount: 1,
          promptPreview:
            aq.standardQuestion.translations[0]?.text ?? code,
        });
      }
    }

    return {
      users: {
        total: users.length,
        active: activeUsers,
        suspended: suspendedUsers,
        banned: bannedUsers,
        registrationTrends: Array.from(trendMap.entries())
          .sort((a, b) => a[0].localeCompare(b[0]))
          .slice(-30)
          .map(([date, count]) => ({ date, count })),
      },
      assessments: {
        total: totalAssessments,
        draft: draftCount,
        active: activeCount,
        completed: completedCount,
        cancelled: cancelledCount,
        expired: expiredCount,
        completionRatePercent,
        cancellationRatePercent,
      },
      religionCombinations: Array.from(comboMap.entries()).map(([code, count]) => ({
        code,
        count,
      })),
      languageUsage: Array.from(langMap.entries()).map(([language, count]) => ({
        language,
        count,
      })),
      mostUsedQuestions: Array.from(questionCounts.values())
        .sort((a, b) => b.usageCount - a.usageCount)
        .slice(0, 10),
      anonymousSharing: {
        revealedAnswerPreferences: revealedPrefs,
        pendingRequests,
        publishedReports,
      },
    };
  },
};
