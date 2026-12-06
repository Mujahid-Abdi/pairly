import { PurchaseStatus } from '@prisma/client';
import { Markup, type Context } from 'telegraf';
import { prisma } from '../database/prisma';
import { allowanceService } from '../modules/allowances/allowance.service';
import { packageService } from '../modules/packages/package.service';
import { paymentService } from '../modules/payments/payment.service';
import { AppError } from '../utils/AppError';
import { getBotMessages } from './i18n';

type PaymentWizardStep =
  | 'TRANSACTION_ID'
  | 'AMOUNT_ETB'
  | 'RECEIPT_PROOF';

interface PaymentWizardDraft {
  userId: string;
  purchaseId: string;
  purchaseReference: string;
  expectedAmountEtb: string;
  paymentMethodId: string;
  paymentMethodName: string;
  step: PaymentWizardStep;
  transactionId?: string;
  amountPaidEtb?: number;
}

const billingDrafts = new Map<string, PaymentWizardDraft>();

export function clearBillingDraft(telegramId: bigint): void {
  billingDrafts.delete(telegramId.toString());
}

async function loadRegisteredUser(ctx: Context, telegramId: bigint) {
  const user = await prisma.user.findUnique({
    where: { telegramId },
    select: {
      id: true,
      telegramId: true,
      preferredLanguage: true,
      accountStatus: true,
    },
  });

  if (!user) {
    await ctx.reply(getBotMessages().useStartFirst);
    return null;
  }

  if (user.accountStatus !== 'ACTIVE') {
    clearBillingDraft(telegramId);
    await ctx.reply(getBotMessages(user.preferredLanguage).accountInactiveNotice);
    return null;
  }

  return user;
}

export async function handleMyPlanCommand(
  ctx: Context,
  telegramId: bigint,
): Promise<void> {
  const user = await loadRegisteredUser(ctx, telegramId);
  if (!user) return;

  const messages = getBotMessages(user.preferredLanguage);
  const summary = await allowanceService.getUserBalanceSummary(user.id);

  await ctx.reply(
    messages.myPlanSummary({
      welcomeRemaining: summary.welcomeRemaining,
      monthlyRemaining: summary.monthlyRemaining,
      monthlyPeriodEnd: summary.monthlyPeriodEnd
        ? summary.monthlyPeriodEnd.toISOString().slice(0, 10)
        : null,
      paidPackagesRemaining: summary.paidPackagesRemaining,
      adminAdjustmentRemaining: summary.adminAdjustmentRemaining,
      totalRemaining: summary.totalRemaining,
      activePackages: summary.paidPackages.map((p) => ({
        name: p.packageName,
        remainingAmount: p.remainingAmount,
        expiresAt: p.expiresAt ? p.expiresAt.toISOString().slice(0, 10) : null,
      })),
    }),
  );
}

async function sendPackagesList(
  ctx: Context,
  user: { id: string; preferredLanguage: NonNullable<Parameters<typeof getBotMessages>[0]> },
): Promise<void> {
  const messages = getBotMessages(user.preferredLanguage);
  const packages = await packageService.listActivePackages();

  if (packages.length === 0) {
    await ctx.reply(messages.noPackagesAvailable);
    return;
  }

  const lines = [messages.packagesCatalogHeader, ''];
  const buttons = [];

  for (const pkg of packages) {
    lines.push(
      `• ${pkg.name} [${pkg.code}] — ${pkg.assessmentCredits} credits — ${pkg.priceEtb} ETB${pkg.validityDays ? ` (${pkg.validityDays}d)` : ''}`,
    );
    buttons.push([
      Markup.button.callback(
        messages.btnBuyPackage(pkg.name, pkg.priceEtb),
        `buy_pkg:${pkg.id}`,
      ),
    ]);
  }

  await ctx.reply(lines.join('\n'), Markup.inlineKeyboard(buttons));
}

export async function handlePlansCommand(
  ctx: Context,
  telegramId: bigint,
): Promise<void> {
  const user = await loadRegisteredUser(ctx, telegramId);
  if (!user) return;
  await sendPackagesList(ctx, user);
}

export async function handleBuyCommand(
  ctx: Context,
  telegramId: bigint,
): Promise<void> {
  const user = await loadRegisteredUser(ctx, telegramId);
  if (!user) return;
  await sendPackagesList(ctx, user);
}

export async function handleBuyPackageAction(
  ctx: Context,
  telegramId: bigint,
  packageId: string,
): Promise<void> {
  const user = await loadRegisteredUser(ctx, telegramId);
  if (!user) return;

  const messages = getBotMessages(user.preferredLanguage);
  const [purchase, methods] = await Promise.all([
    paymentService.createPurchase(user.id, packageId),
    paymentService.listActivePaymentMethods(),
  ]);

  const text = messages.purchaseCreatedInstructions({
    purchaseReference: purchase.purchaseReference,
    packageName: purchase.packageName,
    amountEtb: purchase.amountEtb,
    noRefundPolicy: purchase.noRefundPolicy,
    paymentMethods: methods.map((m) => ({
      name: m.name,
      methodType: m.methodType,
      accountName: m.accountName,
      accountNumber: m.accountNumber,
      instructions: m.instructions,
    })),
  });

  await ctx.reply(
    text,
    Markup.inlineKeyboard([
      [Markup.button.callback('/payment', `pay_start:${purchase.id}`)],
    ]),
  );
}

export async function handlePaymentCommand(
  ctx: Context,
  telegramId: bigint,
): Promise<void> {
  const user = await loadRegisteredUser(ctx, telegramId);
  if (!user) return;

  clearBillingDraft(telegramId);
  const messages = getBotMessages(user.preferredLanguage);
  const purchases = await paymentService.listUserPurchases(user.id);
  const pending = purchases.filter(
    (p) => p.status === PurchaseStatus.PENDING_PAYMENT,
  );

  if (pending.length === 0) {
    await ctx.reply(messages.noPendingPurchasesForPayment);
    return;
  }

  const buttons = pending.slice(0, 8).map((p) => [
    Markup.button.callback(
      `${p.purchaseReference} — ${p.packageName} (${p.amountEtb} ETB)`,
      `pay_start:${p.id}`,
    ),
  ]);

  await ctx.reply(
    messages.choosePurchaseForPayment,
    Markup.inlineKeyboard(buttons),
  );
}

export async function handleStartPaymentAction(
  ctx: Context,
  telegramId: bigint,
  purchaseId: string,
): Promise<void> {
  const user = await loadRegisteredUser(ctx, telegramId);
  if (!user) return;

  const messages = getBotMessages(user.preferredLanguage);
  const [purchases, methods] = await Promise.all([
    paymentService.listUserPurchases(user.id),
    paymentService.listActivePaymentMethods(),
  ]);

  const purchase = purchases.find(
    (p) => p.id === purchaseId && p.status === PurchaseStatus.PENDING_PAYMENT,
  );
  if (!purchase) {
    await ctx.reply(messages.noPendingPurchasesForPayment);
    return;
  }

  if (methods.length === 0) {
    await ctx.reply(messages.noPaymentMethodsAvailable);
    return;
  }

  billingDrafts.set(telegramId.toString(), {
    userId: user.id,
    purchaseId: purchase.id,
    purchaseReference: purchase.purchaseReference,
    expectedAmountEtb: purchase.amountEtb,
    paymentMethodId: '',
    paymentMethodName: '',
    step: 'TRANSACTION_ID',
  });

  const buttons = methods.map((m) => [
    Markup.button.callback(`${m.name} (${m.methodType})`, `pay_method:${m.id}`),
  ]);

  await ctx.reply(
    messages.choosePaymentMethodForSubmission(
      purchase.purchaseReference,
      purchase.amountEtb,
    ),
    Markup.inlineKeyboard(buttons),
  );
}

export async function handleSelectPaymentMethodAction(
  ctx: Context,
  telegramId: bigint,
  paymentMethodId: string,
): Promise<void> {
  const user = await loadRegisteredUser(ctx, telegramId);
  if (!user) return;

  const draft = billingDrafts.get(telegramId.toString());
  if (!draft) {
    await handlePaymentCommand(ctx, telegramId);
    return;
  }

  const messages = getBotMessages(user.preferredLanguage);
  const methods = await paymentService.listActivePaymentMethods();
  const method = methods.find((m) => m.id === paymentMethodId);
  if (!method) {
    await ctx.reply(messages.noPaymentMethodsAvailable);
    return;
  }

  draft.paymentMethodId = method.id;
  draft.paymentMethodName = method.name;
  draft.step = 'TRANSACTION_ID';

  await ctx.reply(
    messages.askPaymentTransactionId(draft.purchaseReference, method.name),
  );
}

export async function handleBillingWizardTextInput(
  ctx: Context,
  telegramId: bigint,
  text: string,
): Promise<boolean> {
  const draft = billingDrafts.get(telegramId.toString());
  if (!draft || !draft.paymentMethodId) {
    return false;
  }

  const user = await loadRegisteredUser(ctx, telegramId);
  if (!user) {
    clearBillingDraft(telegramId);
    return true;
  }

  const messages = getBotMessages(user.preferredLanguage);

  if (draft.step === 'TRANSACTION_ID') {
    if (text.trim().length < 3 || text.trim().length > 120) {
      await ctx.reply(
        messages.askPaymentTransactionId(
          draft.purchaseReference,
          draft.paymentMethodName,
        ),
      );
      return true;
    }
    draft.transactionId = text.trim();
    draft.step = 'AMOUNT_ETB';
    await ctx.reply(messages.askPaymentAmountEtb(draft.expectedAmountEtb));
    return true;
  }

  if (draft.step === 'AMOUNT_ETB') {
    const parsedAmount = Number(text.trim());
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0 || parsedAmount > 1000000) {
      await ctx.reply(messages.invalidPaymentAmountEtb);
      return true;
    }
    draft.amountPaidEtb = Number(parsedAmount.toFixed(2));
    draft.step = 'RECEIPT_PROOF';
    await ctx.reply(messages.askPaymentProofReceipt);
    return true;
  }

  if (draft.step === 'RECEIPT_PROOF') {
    await ctx.reply(messages.invalidPaymentProofReceipt);
    return true;
  }

  return false;
}

export async function handleBillingMediaInput(
  ctx: Context,
  telegramId: bigint,
): Promise<boolean> {
  const draft = billingDrafts.get(telegramId.toString());
  if (!draft || draft.step !== 'RECEIPT_PROOF') {
    return false;
  }

  const user = await loadRegisteredUser(ctx, telegramId);
  if (!user) {
    clearBillingDraft(telegramId);
    return true;
  }

  const messages = getBotMessages(user.preferredLanguage);
  const message = ctx.message as
    | {
        photo?: Array<{ file_id: string }>;
        document?: { file_id: string; mime_type?: string };
      }
    | undefined;

  let telegramFileId: string | undefined;
  if (message?.photo && message.photo.length > 0) {
    telegramFileId = message.photo[message.photo.length - 1]?.file_id;
  } else if (message?.document?.file_id) {
    const mime = message.document.mime_type?.toLowerCase() ?? '';
    if (mime.startsWith('image/') || mime === 'application/pdf') {
      telegramFileId = message.document.file_id;
    }
  }

  if (!telegramFileId || !draft.transactionId || !draft.amountPaidEtb) {
    await ctx.reply(messages.invalidPaymentProofReceipt);
    return true;
  }

  try {
    const created = await paymentService.submitPaymentProof(user.id, {
      purchaseId: draft.purchaseId,
      paymentMethodId: draft.paymentMethodId,
      transactionId: draft.transactionId,
      amountPaidEtb: draft.amountPaidEtb,
      receiptTelegramFileId: telegramFileId,
    });

    clearBillingDraft(telegramId);
    await ctx.reply(
      messages.paymentSubmissionCreatedNotice(
        created.purchaseReference,
        created.transactionId,
        created.amountPaidEtb,
      ),
    );
  } catch (err) {
    clearBillingDraft(telegramId);
    if (
      err instanceof AppError &&
      err.statusCode === 409 &&
      err.details &&
      typeof err.details === 'object' &&
      String((err.details as Record<string, unknown>).code ?? '').startsWith(
        'DUPLICATE_',
      )
    ) {
      await ctx.reply(messages.paymentDuplicateFlaggedNotice);
      return true;
    }
    throw err;
  }

  return true;
}

export async function handleHistoryCommand(
  ctx: Context,
  telegramId: bigint,
): Promise<void> {
  const user = await loadRegisteredUser(ctx, telegramId);
  if (!user) return;

  const messages = getBotMessages(user.preferredLanguage);
  const history = await allowanceService.getUserHistory(user.id);

  await ctx.reply(
    messages.userHistorySummary({
      totalRemaining: history.balances.totalRemaining,
      transactions: history.allowanceTransactions.map((t) => ({
        type: t.transactionType,
        delta: t.delta,
        reason: t.reason,
        date: t.createdAt.toISOString().slice(0, 10),
      })),
      purchases: history.purchases.map((p) => ({
        reference: p.purchaseReference,
        packageName: p.packageName,
        amountEtb: p.amountEtb,
        status: p.status,
      })),
      submissions: history.paymentSubmissions.map((s) => ({
        reference: s.purchaseReference,
        transactionId: s.transactionId,
        status: s.status,
        rejectionReason: s.rejectionReason,
      })),
    }),
  );
}
