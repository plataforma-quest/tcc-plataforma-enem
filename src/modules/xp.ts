import { randomUUID } from 'node:crypto';
import type { Area, Prisma, PrismaClient } from '@prisma/client';
import { studyDay } from '../lib/study-time';

export const XP_RULE_VERSION = 2;
export const XP_RULE = '3 XP no primeiro acerto de cada questão; 1 XP por uma revisão após 24h de um erro; foco: 1 XP por 5 minutos confirmados, até 24 XP/dia. Missões, metas, presença e marcos concedem os bônus exibidos somente após coleta.';
export async function lockXpUser(tx: Prisma.TransactionClient, userId: string) {
  await tx.$queryRaw`SELECT "id" FROM "users" WHERE "id" = ${userId} FOR UPDATE`;
}
// Also supports historical fixture/import records introduced after the additive migration.
export async function syncLegacyXp(tx: Prisma.TransactionClient, userId: string) {
  await tx.$executeRaw`
    INSERT INTO "xp_events" ("id","userId","sourceKey","kind","amount","ruleVersion","earnedAt","day","attemptId")
    SELECT md5('legacy-xp:' || a."id")::uuid::text, s."userId", 'legacy-attempt:' || a."id", 'LEGACY', a."xpEarned", 1,
      a."finishedAt", to_char(a."finishedAt" AT TIME ZONE 'UTC' AT TIME ZONE 'America/Sao_Paulo','YYYY-MM-DD'), a."id"
    FROM "simulado_attempts" a JOIN "simulados" s ON s."id" = a."simuladoId"
    WHERE s."userId" = ${userId} AND a."status" = 'FINISHED' AND a."xpRuleVersion" = 1 AND a."xpEarned" > 0
    ON CONFLICT ("userId","sourceKey") DO NOTHING`;
  await tx.$executeRaw`
    WITH inserted AS (
      INSERT INTO "learning_activities" ("id","userId","sourceKey","kind","questionId","attemptId","occurredAt","day","area","topicIds","isCorrect","durationMs","questionOrder")
      SELECT md5('legacy-activity:' || ans."attemptId" || ':' || ans."itemId")::uuid::text, s."userId",
        'answer:' || a."id" || ':' || i."id", 'QUESTION', i."questionId", a."id", a."finishedAt",
        to_char(a."finishedAt" AT TIME ZONE 'UTC' AT TIME ZONE 'America/Sao_Paulo','YYYY-MM-DD'), i."area", i."topicIds", ans."isCorrect", 0, i."order"
      FROM "simulado_answers" ans JOIN "simulado_attempts" a ON a."id" = ans."attemptId"
      JOIN "simulados" s ON s."id" = a."simuladoId" JOIN "simulado_items" i ON i."id" = ans."itemId"
      WHERE s."userId" = ${userId} AND a."status" = 'FINISHED' AND a."xpRuleVersion" = 1 AND ans."selectedKey" IS NOT NULL
      ON CONFLICT ("userId","sourceKey") DO NOTHING RETURNING "userId","day","isCorrect"
    ) INSERT INTO "daily_study" ("userId","day","answeredCount","correctCount")
      SELECT "userId","day",COUNT(*)::int,COUNT(*) FILTER (WHERE "isCorrect" = true)::int FROM inserted GROUP BY "userId","day"
      ON CONFLICT ("userId","day") DO UPDATE SET "answeredCount" = "daily_study"."answeredCount" + EXCLUDED."answeredCount",
        "correctCount" = "daily_study"."correctCount" + EXCLUDED."correctCount"`;
}
export async function backfillXp(db: PrismaClient, userId: string) {
  await db.$transaction(async tx => { await lockXpUser(tx, userId); await syncLegacyXp(tx, userId); });
}
export async function creditXp(tx: Prisma.TransactionClient, data: { userId: string; sourceKey: string; kind: string; amount: number; earnedAt: Date; attemptId?: string; sessionId?: string }) {
  const result = await tx.xpEvent.createMany({ data: { id: randomUUID(), ...data, day: studyDay(data.earnedAt), ruleVersion: XP_RULE_VERSION }, skipDuplicates: true });
  return result.count ? data.amount : 0;
}
export async function awardAnswers(tx: Prisma.TransactionClient, input: { userId: string; attemptId?: string; studyAnswerId?: string; finishedAt: Date;
  items: { id: string; questionId: string; area: Area | null; topicIds: string[]; isCorrect: boolean; questionOrder: number }[] }) {
  const day = studyDay(input.finishedAt); let xp = 0;
  for (const item of input.items) {
    const previousCorrect = await tx.learningActivity.findFirst({ where: { userId: input.userId, questionId: item.questionId, isCorrect: true }, select: { id: true } });
    if (item.isCorrect) {
      if (!previousCorrect) xp += await creditXp(tx, { userId: input.userId, attemptId: input.attemptId, sourceKey: `question:${item.questionId}:first-correct`, kind: 'FIRST_CORRECT', amount: 3, earnedAt: input.finishedAt });
      const error = await tx.learningActivity.findFirst({ where: { userId: input.userId, questionId: item.questionId, isCorrect: false,
        occurredAt: { lte: new Date(input.finishedAt.getTime() - 86400000) } }, select: { id: true } });
      if (error) xp += await creditXp(tx, { userId: input.userId, attemptId: input.attemptId, sourceKey: `question:${item.questionId}:recovery`, kind: 'ERROR_REVIEW', amount: 1, earnedAt: input.finishedAt });
    }
    const created = await tx.learningActivity.createMany({ data: { userId: input.userId, sourceKey: input.studyAnswerId ? `study-answer:${input.studyAnswerId}` : `answer:${input.attemptId}:${item.id}`,
      kind: 'QUESTION', questionId: item.questionId, attemptId: input.attemptId, studyAnswerId: input.studyAnswerId, occurredAt: input.finishedAt, day,
      area: item.area, topicIds: item.topicIds, isCorrect: item.isCorrect, questionOrder: item.questionOrder }, skipDuplicates: true });
    if (created.count) await tx.dailyStudy.upsert({ where: { userId_day: { userId: input.userId, day } },
      create: { userId: input.userId, day, answeredCount: 1, correctCount: item.isCorrect ? 1 : 0 },
      update: { answeredCount: { increment: 1 }, correctCount: { increment: item.isCorrect ? 1 : 0 } } });
  }
  return xp;
}
export async function awardFocus(tx: Prisma.TransactionClient, userId: string, sessionId: string) {
  const days = await tx.learningActivity.findMany({ where: { sessionId, kind: 'FOCUS' }, select: { day: true } });
  let xp = 0;
  for (const { day } of days) {
    const daily = await tx.dailyStudy.findUniqueOrThrow({ where: { userId_day: { userId, day } } });
    const eligible = Math.min(24, Math.floor(daily.focusMs / 300000));
    for (let block = daily.focusXp + 1; block <= eligible; block++) {
      // earnedAt is the source day's last confirmed interval, even for a later finish.
      const activity = await tx.learningActivity.findFirstOrThrow({ where: { userId, day, kind: 'FOCUS' }, orderBy: { occurredAt: 'desc' }, select: { occurredAt: true } });
      xp += await creditXp(tx, { userId, sessionId, sourceKey: `focus:${day}:block:${block}`, kind: 'FOCUS', amount: 1, earnedAt: activity.occurredAt });
    }
    await tx.dailyStudy.update({ where: { userId_day: { userId, day } }, data: { focusXp: eligible } });
  }
  return xp;
}
