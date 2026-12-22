import { describe, expect, it } from "vitest";
import { intakeNotes, namesMatch, sanitizeIntake } from "../apps/web/lib/intake/extract";

describe("intake: leitura de documentos", () => {
  it("compara nomes sem acentos e tolera nomes do meio em falta", () => {
    expect(namesMatch("Vanda Garcia", "VANDA MARIA GARCIA")).toBe(true);
    expect(namesMatch("José Ângelo Silva", "jose angelo silva")).toBe(true);
    expect(namesMatch("Vanda Garcia", "Maria Pedro")).toBe(false);
    expect(namesMatch(null, "Qualquer")).toBe(true);
  });

  it("avisa quando os nomes dos documentos não coincidem", () => {
    const r = sanitizeIntake({ biName: "Vanda Garcia", insuranceHolderName: "Carlos Mendes", items: [{ description: "Glicemia", quantity: 1, unitPrice: 3757 }] });
    expect(r.warnings.some((w) => w.includes("não coincide"))).toBe(true);
  });

  it("descarta linhas inválidas, mantém preço em falta a zero com aviso e limita tamanhos", () => {
    const r = sanitizeIntake({ items: [
      { description: "Raio X punho", quantity: 2, unitPrice: 6353.75 },
      { description: "Gota espessa", quantity: 1 },
      { description: "x", quantity: 1, unitPrice: 5 },
      { description: "Negativa", quantity: -1, unitPrice: 5 },
      { description: "A".repeat(900), quantity: 1, unitPrice: 1 },
    ] });
    expect(r.items.map((i) => i.description)).toEqual(["Raio X punho", "Gota espessa", "A".repeat(500)]);
    expect(r.items[1].unitPrice).toBe(0);
    expect(r.items[2].description.length).toBe(500);
    expect(r.warnings.some((w) => w.includes("sem preço"))).toBe(true);
  });

  it("não devolve BI nem data de nascimento e as notas só levam nome e apólice", () => {
    const r = sanitizeIntake({ guidePatientName: "Vanda Garcia", policyNumber: "AP-123", biName: "Vanda Garcia", items: [{ description: "Clínica geral", quantity: 1, unitPrice: 9600 }], idNumber: "004567890LA041" } as never);
    expect(JSON.stringify(r)).not.toContain("004567890LA041");
    expect(intakeNotes(r)).toBe("Doente: Vanda Garcia · Apólice/cartão: AP-123");
  });

  it("avisa de cartão expirado e de lista vazia", () => {
    const r = sanitizeIntake({ cardValidUntil: "2020-01-31", items: [] });
    expect(r.warnings.join(" ")).toContain("expirado");
    expect(r.warnings.join(" ")).toContain("nenhum acto");
  });
});
