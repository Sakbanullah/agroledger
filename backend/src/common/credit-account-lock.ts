/**
 * The one CreditAccount row lock.
 *
 * Every path that reads a kasbon balance and then writes it takes this lock,
 * so the lock key is the same everywhere: CreditAccount.id resolved from the
 * person, plus (inside a sale) the accounts of that sale's settlement workers.
 * Locking by personId on one path and by saleId on another, or not locking at
 * all, lets two of those paths form a lock cycle.
 *
 * Candidate ids are resolved first (no gaps: a person without an account
 * contributes no row), then the base CreditAccount rows are locked directly
 * in ascending id order. A locking read over a derived table / UNION does not
 * lock rows inside it on MySQL/MariaDB (MDEV-11953), so the final FOR UPDATE
 * must target CreditAccount itself.
 *
 * Lives in its own module so SettlementsService and CreditService do not have
 * to import each other.
 */
export async function lockCreditAccountFor(
  tx: { $queryRaw: (strings: TemplateStringsArray, ...values: unknown[]) => Promise<unknown> },
  personId: number,
  settlementId?: number,
) {
  const own: unknown = await tx.$queryRaw`
    SELECT id FROM CreditAccount WHERE personId = ${personId}
  `;

  const related: unknown = settlementId
    ? await tx.$queryRaw`
        SELECT DISTINCT ca.id FROM CreditAccount ca
        INNER JOIN Settlement s ON s.workerId = ca.personId
        WHERE s.saleId = (SELECT saleId FROM Settlement WHERE id = ${settlementId})
      `
    : [];

  const rows = [
    ...(Array.isArray(own) ? own : []),
    ...(Array.isArray(related) ? related : []),
  ];
  const ids = [
    ...new Set(
      rows
        .filter(
          (row): row is { id: number } =>
            row !== null &&
            typeof row === 'object' &&
            'id' in row &&
            typeof row.id === 'number',
        )
        .map((row) => row.id),
    ),
  ].sort((a, b) => a - b);

  if (ids.length === 0) return;

  await tx.$queryRaw`
    SELECT id FROM CreditAccount WHERE id IN (${ids.join(',')}) ORDER BY id FOR UPDATE
  `;
}
