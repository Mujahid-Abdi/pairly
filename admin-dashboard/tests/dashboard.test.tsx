import { render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { authState, apiRequestMock, replaceMock } = vi.hoisted(() => ({
  authState: {
    admin: null as any,
    loading: false,
  },
  apiRequestMock: vi.fn(),
  replaceMock: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  usePathname: () => '/dashboard/scoring',
  useRouter: () => ({ replace: replaceMock, push: vi.fn() }),
}));

vi.mock('next/link', () => ({
  default: ({ href, children, ...props }: any) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

vi.mock('@/lib/auth-context', () => ({
  useAdminAuth: () => ({
    admin: authState.admin,
    loading: authState.loading,
    error: null,
    signIn: vi.fn(),
    signOut: vi.fn(),
    refreshProfile: vi.fn(),
    hasPermission: (perm: string) =>
      authState.admin?.role === 'SUPER_ADMIN' ||
      authState.admin?.permissions?.includes(perm) ||
      false,
    hasRole: (...roles: string[]) =>
      authState.admin ? roles.includes(authState.admin.role) : false,
  }),
}));

vi.mock('@/lib/api', () => ({
  apiRequest: apiRequestMock,
}));

import AiGenerationPage from '@/app/dashboard/ai/page';
import AssessmentsPage from '@/app/dashboard/assessments/page';
import GameContentPage from '@/app/dashboard/games/page';
import QuestionsPage from '@/app/dashboard/questions/page';
import ScoringPage from '@/app/dashboard/scoring/page';
import { DashboardShell } from '@/components/DashboardShell';

describe('Admin Dashboard Role Gating, Scoring Regression & AI Console', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authState.loading = false;
  });

  it('enforces role-based navigation and denies unauthorized permissions in DashboardShell', () => {
    authState.admin = {
      id: 'mod-1',
      supabaseAuthId: 'sb-mod-1',
      email: 'mod@pairly.app',
      displayName: 'Moderator One',
      role: 'MODERATOR',
      permissions: ['admin:read', 'users:read', 'moderation:manage'],
      isActive: true,
    };

    render(
      <DashboardShell title="Restricted" requiredPermission="scoring:manage">
        <div>SECRET_SCORING_PANEL</div>
      </DashboardShell>,
    );

    expect(screen.queryByText('SECRET_SCORING_PANEL')).not.toBeInTheDocument();
    expect(screen.getByText(/does not have permission/i)).toBeInTheDocument();
    expect(screen.getAllByText('Users').length).toBeGreaterThan(0);
    expect(screen.queryByText('AI Generation')).not.toBeInTheDocument();
    expect(screen.queryByText('Administration')).not.toBeInTheDocument();
  });

  it('renders ScoringPage with individualPointsByOrder object cleanly without crashing', async () => {
    authState.admin = {
      id: 'score-1',
      supabaseAuthId: 'sb-score-1',
      email: 'scoring@pairly.app',
      displayName: 'Scorer',
      role: 'SCORING_ADMIN',
      permissions: ['admin:read', 'scoring:manage'],
      isActive: true,
    };

    apiRequestMock.mockImplementation(async (path: string) => {
      if (path === '/api/v1/scoring/questions') {
        return { religionCombinations: [], questions: [] };
      }
      if (path === '/api/v1/assessments/config/custom-question-weight') {
        return { defaultWeight: 1.5 };
      }
      if (path === '/api/v1/assessments/config/custom-question-scoring') {
        return {
          individualPointsByOrder: { '1': 10, '2': 5, '3': 0 },
          exactMatchCompatibilityPoints: 10,
          partialCompatibilityPoints: 4,
        };
      }
      return {};
    });

    render(<ScoringPage />);

    await waitFor(() => {
      expect(screen.getByText(/#1: 10, #2: 5, #3: 0/)).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: /Save Custom Question Defaults/i })).toBeInTheDocument();
  });

  it('hides editable settings from MODERATOR on AssessmentsPage and renders AssessmentType', async () => {
    authState.admin = {
      id: 'mod-1',
      supabaseAuthId: 'sb-mod-1',
      email: 'mod@pairly.app',
      displayName: 'Moderator One',
      role: 'MODERATOR',
      permissions: ['admin:read', 'users:read', 'moderation:manage'],
      isActive: true,
    };

    apiRequestMock.mockImplementation(async (path: string) => {
      if (path.startsWith('/api/v1/assessments/admin/list')) {
        return {
          assessments: [
            {
              id: 'asmt-1',
              status: 'ACTIVE',
              assessmentType: 'GETTING_TO_KNOW_EACH_OTHER',
              hasCustomInstructions: true,
              religionCombinationCode: 'MUSLIM_MUSLIM',
              questionCount: 10,
              customQuestionCount: 1,
              participants: [],
              createdAt: '2026-12-01T00:00:00Z',
            },
          ],
        };
      }
      return null;
    });

    render(<AssessmentsPage />);

    await waitFor(() => {
      expect(screen.getByText(/GETTING_TO_KNOW_EACH_OTHER/)).toBeInTheDocument();
    });
    expect(screen.getByText(/Active Assessment Settings \(Read-only\)/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save Configuration' })).not.toBeInTheDocument();
  });

  it('renders AiGenerationPage masked key status, EN/OM/AM queue, and SUPER_ADMIN vs QUESTION_ADMIN guards', async () => {
    authState.admin = {
      id: 'qa-1',
      supabaseAuthId: 'sb-qa-1',
      email: 'qadmin@pairly.app',
      displayName: 'Question Admin',
      role: 'QUESTION_ADMIN',
      permissions: ['admin:read', 'questions:manage'],
      isActive: true,
    };

    apiRequestMock.mockImplementation(async (path: string) => {
      if (path === '/api/v1/ai/config') {
        return {
          config: {
            enabled: true,
            model: 'openai/gpt-4o-mini',
            systemInstructions: 'Be respectful',
            restrictions: 'No hate speech',
            defaultOptionsCount: 2,
            hasApiKey: true,
            apiKeyPreview: 'sk-or-••••7654',
            usingEnvFallback: false,
            updatedAt: null,
          },
        };
      }
      if (path.startsWith('/api/v1/ai/questions')) {
        return {
          questions: [
            {
              id: 'ai-q-1',
              batchId: 'b-1',
              assessmentId: null,
              target: 'STANDARD_BANK',
              assessmentType: 'PARTNERS',
              reviewStatus: 'PENDING_REVIEW',
              translationsJson: {
                ENGLISH: { text: 'English AI prompt' },
                AFAN_OROMO: { text: 'Oromo AI prompt' },
                AMHARIC: { text: 'አማርኛ AI ጥያቄ' },
              },
              optionsJson: [
                {
                  optionKey: 'OPT_1',
                  displayOrder: 1,
                  translations: {
                    ENGLISH: { label: 'Yes' },
                    AFAN_OROMO: { label: 'Eeyyee' },
                    AMHARIC: { label: 'አዎ' },
                  },
                },
                {
                  optionKey: 'OPT_2',
                  displayOrder: 2,
                  translations: {
                    ENGLISH: { label: 'No' },
                    AFAN_OROMO: { label: 'Lakki' },
                    AMHARIC: { label: 'አይ' },
                  },
                },
              ],
              rationale: 'Alignment check',
              hasProhibitedTermMatch: true,
              prohibitedTermMatches: ['badword'],
              reviewNotes: null,
              approvedQuestionId: null,
              createdAt: '2026-12-05T00:00:00Z',
            },
          ],
        };
      }
      return {};
    });

    render(<AiGenerationPage />);

    await waitFor(() => {
      expect(screen.getByText(/sk-or-••••7654/)).toBeInTheDocument();
    });
    expect(screen.getByText(/English AI prompt/)).toBeInTheDocument();
    expect(screen.getByText(/Oromo AI prompt/)).toBeInTheDocument();
    expect(screen.getByText(/አማርኛ AI ጥያቄ/)).toBeInTheDocument();
    expect(screen.getByText(/Prohibited Term Match/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save AI Configuration' })).not.toBeInTheDocument();
  });

  it('renders Question Categories in QuestionsPage and Personalized AI Promotion queue in AiGenerationPage', async () => {
    authState.admin = {
      id: 'super-1',
      supabaseAuthId: 'sb-super-1',
      email: 'super@pairly.app',
      displayName: 'Super Admin',
      role: 'SUPER_ADMIN',
      permissions: ['admin:read', 'questions:manage', 'scoring:manage'],
      isActive: true,
    };

    apiRequestMock.mockImplementation(async (path: string) => {
      if (path === '/api/v1/questions/languages') {
        return {
          languages: [
            { language: 'ENGLISH', isActive: true },
            { language: 'AFAN_OROMO', isActive: true },
            { language: 'AMHARIC', isActive: false },
          ],
        };
      }
      if (path.startsWith('/api/v1/questions/categories')) {
        return {
          categories: [
            {
              id: 'cat-1',
              code: 'COMMUNICATION',
              nameEn: 'Communication',
              nameOm: 'Wal-qunnamtii',
              nameAm: 'ተግባቦት',
              description: null,
              isActive: true,
              displayOrder: 1,
            },
          ],
        };
      }
      if (path === '/api/v1/questions/religion-combinations') {
        return { combinations: [] };
      }
      if (path.startsWith('/api/v1/questions')) {
        return {
          questions: [
            {
              id: 'q-111',
              code: 'Q_MULTI',
              answerType: 'MULTIPLE_SELECT',
              importanceWeight: '1.0',
              status: 'APPROVED',
              isActive: true,
              translations: [
                {
                  language: 'ENGLISH',
                  text: 'Multi Question EN',
                  helpText: null,
                  isActive: true,
                },
                {
                  language: 'AMHARIC',
                  text: 'Multi Question AM',
                  helpText: null,
                  isActive: false,
                },
              ],
              answerOptions: [],
              applicabilities: [],
            },
          ],
        };
      }
      if (path === '/api/v1/ai/config') {
        return {
          config: {
            enabled: true,
            model: 'openai/gpt-4o-mini',
            systemInstructions: 'Be fair',
            restrictions: 'No hate',
            defaultOptionsCount: 2,
            hasApiKey: true,
            apiKeyPreview: 'sk-or-••••1111',
            usingEnvFallback: false,
            updatedAt: null,
          },
        };
      }
      if (path === '/api/v1/ai/personalized-questions') {
        return {
          questions: [
            {
              id: 'pq-11111111',
              assessmentId: 'asmt-11111111',
              categoryId: 'cat-1',
              categoryCode: 'COMMUNICATION',
              assessmentType: 'PARTNERS',
              religionCombinationCode: 'MUSLIM_MUSLIM',
              moderationStatus: 'APPROVED',
              translationsJson: {
                ENGLISH: { text: 'Personalized isolated question' },
                AFAN_OROMO: { text: 'Gaaffii dhuunfaa' },
                AMHARIC: { text: 'ግላዊ ጥያቄ' },
              },
              options: [],
              rationale: null,
              promotedQuestionId: null,
              promotedAt: null,
              createdAt: '2026-12-05T00:00:00Z',
            },
          ],
        };
      }
      if (path.startsWith('/api/v1/ai/questions')) {
        return { questions: [] };
      }
      return {};
    });

    const qView = render(<QuestionsPage />);
    await waitFor(() => {
      expect(screen.getAllByText(/Communication/i).length).toBeGreaterThan(0);
    });
    expect(
      screen.getByText(/Independent Translation Language Activation Controls/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/Multi Question EN/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Delete' })).toBeInTheDocument();
    expect(screen.getByLabelText('Answer type')).toBeInTheDocument();
    qView.unmount();

    render(<AiGenerationPage />);
    await waitFor(() => {
      expect(screen.getByText(/Personalized isolated question/)).toBeInTheDocument();
    });
    expect(
      screen.getByRole('button', { name: /Sanitize & Promote to Shared Bank/i }),
    ).toBeInTheDocument();
  });

  it('renders multi-model OpenRouter pool, health telemetry, and RBAC guards on AiGenerationPage', async () => {
    authState.admin = {
      id: 'super-1',
      supabaseAuthId: 'sb-super-1',
      email: 'super@pairly.app',
      displayName: 'Super Admin',
      role: 'SUPER_ADMIN',
      permissions: ['admin:read', 'questions:manage', 'scoring:manage'],
      isActive: true,
    };

    apiRequestMock.mockImplementation(async (path: string) => {
      if (path === '/api/v1/ai/config') {
        return {
          config: {
            enabled: true,
            model: 'google/gemma-4-31b-it:free',
            preferredModels: ['google/gemma-4-31b-it:free', 'openrouter/free'],
            disabledModels: [],
            autoFallback: true,
            timeoutMs: 25000,
            maxRetries: 4,
            systemInstructions: 'Be fun and imaginative',
            restrictions: 'Respectful',
            defaultOptionsCount: 4,
            hasApiKey: true,
            apiKeyPreview: 'sk-or-••••1111',
            usingEnvFallback: false,
            updatedAt: null,
            models: [
              {
                id: 'google/gemma-4-31b-it:free',
                name: 'Google: Gemma 4 31B (free)',
                contextLength: 262144,
                supportsResponseFormat: true,
                isCurated: true,
                isFree: true,
                isRouter: false,
                priorityOrder: 1,
                enabled: true,
                inCooldown: false,
                health: {
                  successCount: 5,
                  failureCount: 0,
                  consecutiveFailures: 0,
                  lastSuccessAt: '2026-12-06T00:00:00Z',
                  lastFailureAt: null,
                  lastError: null,
                  lastFailureCategory: null,
                  cooldownUntil: null,
                  avgLatencyMs: 900,
                  lastVerifiedAt: null,
                  lastVerifiedOk: true,
                },
              },
            ],
            stats: {
              totalAttempts: 6,
              totalSuccesses: 5,
              totalFailures: 1,
              fallbackSwitches: 1,
              lastSuccessfulModel: 'google/gemma-4-31b-it:free',
              lastRunAt: '2026-12-06T00:00:00Z',
              recentFailureCategories: { RATE_LIMIT_429: 1 },
            },
          },
        };
      }
      if (path.startsWith('/api/v1/ai/questions')) {
        return { questions: [] };
      }
      return {};
    });

    render(<AiGenerationPage />);

    await waitFor(() => {
      expect(
        screen.getAllByText('google/gemma-4-31b-it:free').length,
      ).toBeGreaterThan(0);
    });
    expect(
      screen.getByRole('button', { name: /Refresh Free Model Catalogue/i }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Test' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Disable' })).toBeInTheDocument();
    expect(screen.getByText('Auto-Fallbacks')).toBeInTheDocument();
  });

  it('renders GameContentPage overview, library filters, AI generation, and moderation tabs for QUESTION_ADMIN', async () => {
    authState.admin = {
      id: 'qa-1',
      supabaseAuthId: 'sb-qa-1',
      email: 'qadmin@pairly.app',
      displayName: 'Question Admin',
      role: 'QUESTION_ADMIN',
      permissions: ['admin:read', 'questions:manage'],
      isActive: true,
    };

    apiRequestMock.mockImplementation(async (path: string) => {
      if (path === '/api/v1/games/overview') {
        return {
          overview: {
            totalQuestions: 4,
            approvedQuestions: 2,
            draftQuestions: 1,
            pendingReviewQuestions: 1,
            rejectedQuestions: 0,
            archivedQuestions: 0,
            activeApprovedQuestions: 2,
            byGameType: {
              QUICK_FIRE: 2,
              WOULD_YOU_RATHER: 1,
              WHO_IS_MORE_LIKELY: 1,
              DAILY_QUESTION: 0,
              DAILY_CHALLENGE: 0,
            },
            byLanguage: {
              ENGLISH: 4,
              AFAN_OROMO: 3,
              AMHARIC: 3,
            },
            byTone: {
              FUNNY_PLAYFUL: 3,
              THOUGHTFUL: 1,
            },
            funnyPlayfulPercent: 75,
            thoughtfulPercent: 25,
          },
        };
      }
      if (path === '/api/v1/games/categories') {
        return {
          categories: [
            {
              id: 'cat-g-1',
              code: 'FUNNY_RIDICULOUS',
              nameEn: 'Funny & Ridiculous',
              nameOm: 'Kofalchiisaa',
              nameAm: 'አስቂኝ',
              isActive: true,
            },
          ],
        };
      }
      if (path.startsWith('/api/v1/games/questions')) {
        return {
          questions: [
            {
              id: 'gq-1',
              gameType: 'QUICK_FIRE',
              categoryId: 'cat-g-1',
              categoryCode: 'FUNNY_RIDICULOUS',
              categoryNameEn: 'Funny & Ridiculous',
              answerType: 'OPEN_ENDED',
              tone: 'FUNNY_PLAYFUL',
              difficulty: 'EASY',
              tags: ['fun'],
              source: 'AI',
              moderationStatus: 'PENDING_REVIEW',
              isActive: true,
              hasProhibitedTermMatch: false,
              duplicateConflicts: null,
              reviewNotes: null,
              translations: [
                {
                  id: 'tr-1',
                  language: 'ENGLISH',
                  text: 'If animals could talk, which one would be the rudest?',
                  promptHint: null,
                  isActive: true,
                },
              ],
              choices: [],
              languageCompleteness: 'PARTIAL',
              availableLanguages: ['ENGLISH'],
              createdAt: '2026-12-06T00:00:00Z',
            },
          ],
        };
      }
      return {};
    });

    render(<GameContentPage />);

    await waitFor(() => {
      expect(screen.getByText('75%')).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: 'Overview' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Question Library' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'AI Generation' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Moderation (1)' })).toBeInTheDocument();
  });
});
