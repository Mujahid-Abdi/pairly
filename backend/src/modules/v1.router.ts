import { Router } from 'express';
import { adminRouter } from './admins/admin.routes';
import { aiRouter } from './ai/ai.routes';
import { allowanceRouter } from './allowances/allowance.routes';
import { analyticsRouter } from './analytics/analytics.routes';
import { anonymousReportRouter } from './anonymousReports/anonymousReport.routes';
import { assessmentRouter } from './assessments/assessment.routes';
import { authRouter } from './auth/auth.routes';
import { gameRouter } from './games/game.routes';
import { invitationRouter } from './invitations/invitation.routes';
import { moderationRouter } from './moderation/moderation.routes';
import { packageRouter } from './packages/package.routes';
import {
  paymentMethodRouter,
  paymentRouter,
  purchaseRouter,
} from './payments/payment.routes';
import { questionRouter } from './questions/question.routes';
import { scoringRouter } from './scoring/scoring.routes';
import { userRouter } from './users/user.routes';

export const v1Router = Router();

v1Router.use('/auth', authRouter);
v1Router.use('/admins', adminRouter);
v1Router.use('/ai', aiRouter);
v1Router.use('/users', userRouter);
v1Router.use('/questions', questionRouter);
v1Router.use('/games', gameRouter);
v1Router.use('/scoring', scoringRouter);
v1Router.use('/assessments', assessmentRouter);
v1Router.use('/invitations', invitationRouter);
v1Router.use('/allowances', allowanceRouter);
v1Router.use('/packages', packageRouter);
v1Router.use('/payment-methods', paymentMethodRouter);
v1Router.use('/purchases', purchaseRouter);
v1Router.use('/payments', paymentRouter);
v1Router.use('/moderation', moderationRouter);
v1Router.use('/analytics', analyticsRouter);
v1Router.use('/anonymous-reports', anonymousReportRouter);
