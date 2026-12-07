import { describe, expect, it } from "vitest";
import { retryOnConflict } from "@/lib/tx-retry";

describe("retryOnConflict", () => {
  it("repete em conflito de serialização e devolve o resultado", async () => {
    let calls = 0;
    const result = await retryOnConflict(async () => {
      calls++;
      if (calls < 3) throw Object.assign(new Error("conflict"), { code: "P2034" });
      return "ok";
    });
    expect(result).toBe("ok");
    expect(calls).toBe(3);
  });

  it("não repete outros erros", async () => {
    let calls = 0;
    await retryOnConflict(async () => { calls++; throw new Error("outro"); }).catch(() => undefined);
    expect(calls).toBe(1);
  });

  it("por defeito aguenta muitos pedidos a disputar o mesmo contador (8 tentativas)", async () => {
    let calls = 0;
    const result = await retryOnConflict(async () => {
      calls++;
      if (calls < 8) throw Object.assign(new Error("c"), { code: "P2034" });
      return "ok";
    });
    expect(result).toBe("ok");
    expect(calls).toBe(8);
  });

  it("só repete duplicados (P2002/23505) quando a opção está activa", async () => {
    let plain = 0;
    await retryOnConflict(async () => { plain++; throw Object.assign(new Error("dup"), { code: "P2002" }); }).catch(() => undefined);
    expect(plain).toBe(1);

    let opted = 0;
    const result = await retryOnConflict(async () => {
      opted++;
      if (opted < 3) throw Object.assign(new Error("dup"), { code: opted === 1 ? "P2002" : "23505" });
      return "ok";
    }, { retryUniqueViolation: true });
    expect(result).toBe("ok");
    expect(opted).toBe(3);
  });

  it("com a opção activa continua a desistir ao fim das tentativas e propaga o erro original", async () => {
    let calls = 0;
    const boom = Object.assign(new Error("dup"), { code: "P2002" });
    await expect(retryOnConflict(async () => { calls++; throw boom; }, { attempts: 3, retryUniqueViolation: true })).rejects.toBe(boom);
    expect(calls).toBe(3);
  });

  it("desiste depois do limite de tentativas", async () => {
    let calls = 0;
    await retryOnConflict(async () => { calls++; throw Object.assign(new Error("c"), { code: "40001" }); }, 3).catch(() => undefined);
    expect(calls).toBe(3);
  });
});
