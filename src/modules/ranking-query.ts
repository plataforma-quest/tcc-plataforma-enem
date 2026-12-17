import { Prisma, type PrismaClient } from '@prisma/client';

type RankedStudent = {
  id: string;
  name: string;
  xp: number;
  totalXp: number;
  position: number;
  frame: string;
  medalCount: number;
};

type RankingInput = {
  period: 'all' | 'week';
  page: number;
  pageSize: number;
  monday: string;
  today: string;
  now: Date;
  userId: string | null;
};

export async function readRanking(db: PrismaClient, input: RankingInput) {
  const { monday, today, now, userId, page, pageSize } = input;
  const offset = (page - 1) * pageSize;
  const score = input.period === 'week'
    // Prisma stores DateTime as UTC timestamp without time zone; keep raw comparisons in UTC too.
    ? Prisma.sql`COALESCE(SUM(a.amount) FILTER (WHERE a.day >= ${monday} AND a.day <= ${today} AND a."earnedAt" <= ${now.toISOString()}::timestamp), 0)::int`
    : Prisma.sql`COALESCE(SUM(a.amount), 0)::int`;
  // Rank once, before joining decorations. Multiple medals must never multiply XP.
  const rows = await db.$queryRaw<(RankedStudent & { total: number })[]>(Prisma.sql`
    WITH scores AS (
      SELECT u.id, u.name, u."createdAt", ${score} AS xp, COALESCE(SUM(a.amount), 0)::int AS "totalXp"
      FROM users u
      LEFT JOIN xp_events a ON a."userId" = u.id
      WHERE u.role = 'STUDENT'
      GROUP BY u.id
    ), ranked AS (
      SELECT id, name, xp, "totalXp", COUNT(*) OVER ()::int AS total,
        ROW_NUMBER() OVER (ORDER BY xp DESC, "createdAt", id)::int AS position
      FROM scores
    )
    SELECT r.*, COALESCE(pa.frame, 'base') AS frame,
      (SELECT COUNT(*)::int FROM user_achievements ua WHERE ua."userId" = r.id) AS "medalCount"
    FROM ranked r
    LEFT JOIN profile_appearances pa ON pa."userId" = r.id
    WHERE r.position BETWEEN ${offset + 1} AND ${offset + pageSize} OR r.id = ${userId}
    ORDER BY r.position
  `);
  // A visitor requesting a page beyond the end has no row carrying the total.
  const total = rows[0]?.total ?? (offset ? await db.user.count({ where: { role: 'STUDENT' } }) : 0);
  return {
    rows: rows.filter(row => row.position > offset && row.position <= offset + pageSize),
    own: rows.find(row => row.id === userId),
    total,
  };
}
