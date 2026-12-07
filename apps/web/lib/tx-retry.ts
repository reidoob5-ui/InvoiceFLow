export type RetryOptions = {
  /** Total number of attempts (the first call counts). Default 8. */
  attempts?: number;
  /**
   * Also retry unique-constraint violations (Prisma P2002 / PostgreSQL 23505).
   * Only for transactions whose unique key is derived from a counter read inside the same transaction
   * (e.g. document numbers): there, a duplicate can only mean another transaction won the race, and the
   * retry re-reads the counter. Do NOT enable it for user-supplied unique fields (a real duplicate would
   * just be retried to exhaustion before failing).
   */
  retryUniqueViolation?: boolean;
};

/**
 * Repete uma operação quando a base de dados recusa por conflito de concorrência
 * (transações Serializable: Prisma P2034 / PostgreSQL 40001). Útil ao emitir facturas
 * ou registar pagamentos em simultâneo.
 *
 * Seguro porque estes erros abortam a transação antes de qualquer commit: nada ficou gravado.
 * `fn` deve ser a transação inteira e não pode ter efeitos externos (e-mails, chamadas HTTP).
 *
 * Com vários pedidos a disputar a mesma linha (o contador de numeração da empresa) só um confirma por
 * ronda, por isso são precisas tantas tentativas como pedidos simultâneos; a espera cresce de forma
 * exponencial, com variação aleatória para os pedidos não voltarem a colidir todos ao mesmo tempo.
 */
export async function retryOnConflict<T>(fn: () => Promise<T>, options: number | RetryOptions = {}): Promise<T> {
  const { attempts = 8, retryUniqueViolation = false } = typeof options === "number" ? { attempts: options } : options;
  for (let attempt = 1; ; attempt++) {
    try {
      return await fn();
    } catch (error) {
      const code = (error as { code?: string } | null)?.code;
      const conflict = code === "P2034" || code === "40001" || (retryUniqueViolation && (code === "P2002" || code === "23505"));
      if (!conflict || attempt >= attempts) throw error;
      const base = Math.min(25 * 2 ** (attempt - 1), 400);
      await new Promise((resolve) => setTimeout(resolve, base * (0.5 + Math.random())));
    }
  }
}
