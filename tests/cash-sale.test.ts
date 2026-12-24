import { expect, it } from "vitest";
import { saleFingerprint, parseMoment, parseSearch, isIdempotencyKey } from "@/lib/cash-sale";

const base = { operatorId: "u1", clientId: null, currency: "AOA", method: "CASH", total: "1000.00" };
it("a mesma venda tem a mesma impressão digital, mesmo com linhas em ordem diferente", () => {
  const a = { description: "Consulta", quantity: 1, unitPrice: 500 }, b = { description: " consulta  ", quantity: "1", unitPrice: "500" };
  expect(saleFingerprint({ ...base, lines: [a, { description: "X", quantity: 2, unitPrice: 250 }] })).toBe(saleFingerprint({ ...base, lines: [{ description: "X", quantity: 2, unitPrice: 250 }, b] }));
});
it("operador ou valor diferentes mudam a impressão digital", () => {
  const lines = [{ description: "A", quantity: 1, unitPrice: 1000 }];
  expect(saleFingerprint({ ...base, lines })).not.toBe(saleFingerprint({ ...base, operatorId: "u2", lines }));
  expect(saleFingerprint({ ...base, lines })).not.toBe(saleFingerprint({ ...base, total: "1001.00", lines }));
});
it("parseMoment usa hora de Luanda e segundos", () => {
  expect(parseMoment("2026-12-22T14:35:07", "from")?.toISOString()).toBe("2026-12-22T13:35:07.000Z");
  expect(parseMoment("2026-12-22", "to")?.toISOString()).toBe("2026-12-22T22:59:59.999Z");
  expect(parseMoment("lixo", "from")).toBe(null);
  expect(parseMoment("2026-13-40", "from")).toBe(null);
});
it("parseSearch valida tipo, estado e página", () => {
  const s = parseSearch(new URLSearchParams("type=INVOICE_RECEIPT&status=PAID&page=3&number=FR"));
  expect(s.type).toBe("INVOICE_RECEIPT"); expect(s.status).toBe("PAID"); expect(s.page).toBe(3); expect(s.number).toBe("FR");
  const bad = parseSearch(new URLSearchParams("type=X&status=Y&page=-5"));
  expect(bad.type).toBe(null); expect(bad.status).toBe(null); expect(bad.page).toBe(1);
});
it("chave de idempotência", () => { expect(isIdempotencyKey("a".repeat(32))).toBe(true); expect(isIdempotencyKey("curta")).toBe(false); });
