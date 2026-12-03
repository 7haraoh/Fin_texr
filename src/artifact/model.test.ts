import { describe, expect, it } from "vitest";
import { analyze } from "@/lib/finance/analyze";
import type { FinancialData, Transaction } from "@/lib/finance/types";
import { cats, tx } from "@/lib/finance/fixtures.test-helpers";
import { cycleFor, cycleKeyFor, isScheduled } from "./cycle";
import { anchorToWallet, cardRooms, computeWallet, focusStatement, forecast, spendingByGroup, statementView } from "./model";
import type { BillPayment } from "./store";

// Salário dia 1; cartão fecha dia 28 e vence dia 5 (fatura de dezembro vence em janeiro).
const card = { id: "card-x", name: "Cartão X", credit_limit: 2000, closing_day: 28, due_day: 5, carried_balance: 0 };
const T = (p: Partial<Transaction> & Pick<Transaction, "amount" | "occurred_on">, created: string) =>
  ({ ...tx(p), created_at: created }) as Transaction;

function data(extra: Partial<FinancialData> = {}): FinancialData {
  return {
    profile: null,
    incomes: [
      { id: "s", name: "Salário", type: "salario", gross_amount: null, net_amount: 4000, frequency: "mensal", stability: "estavel", pay_day: 1, expected_change_pct: null, expected_change_date: null, notes: null, active: true },
      { id: "va", name: "Vale", type: "beneficio", gross_amount: null, net_amount: 900, frequency: "mensal", stability: "estavel", pay_day: 23, expected_change_pct: null, expected_change_date: null, notes: null, active: true },
    ],
    assets: [
      { id: "acc", name: "Conta", type: "conta", value: 1000, institution: null, is_emergency_reserve: false, notes: null, balance_at: "2026-12-01T20:00:00.000Z" } as never,
      { id: "res", name: "Reserva", type: "investimento", value: 500, institution: null, is_emergency_reserve: true, notes: null },
    ],
    debts: [{ id: "d1", name: "Empréstimo", type: "emprestimo", outstanding_balance: 1500, monthly_payment: 500, interest_rate_monthly: null, remaining_installments: 3, due_day: 10, is_late: false, notes: null }],
    cards: [card],
    categories: cats,
    transactions: [
      // Recorrente no cartão lançada em novembro (vai se repetir nas próximas faturas)
      T({ description: "Academia", amount: 100, occurred_on: "2026-11-10", payment_method: "credito", card_id: card.id, recurrence: "mensal", category_id: "c-roupas" }, "2026-11-10T12:00:00Z"),
      // Compra parcelada em 3x no cartão em 02/12 (fatura de dezembro → jan, fev, mar)
      T({ description: "Fone", amount: 300, occurred_on: "2026-12-02", payment_method: "credito", card_id: card.id, installments: 3, category_id: "c-roupas" }, "2026-12-02T12:00:00Z"),
      // Gasto no Pix depois do saldo informado
      T({ description: "Mercado", amount: 120, occurred_on: "2026-12-02", category_id: "c-mercado" }, "2026-12-02T13:00:00Z"),
      // Gasto no Pix no mesmo dia do saldo, registrado antes dele (já está no saldo)
      T({ description: "Padaria", amount: 15, occurred_on: "2026-12-01", category_id: "c-mercado" }, "2026-12-01T12:00:00Z"),
      // Conta agendada (lançada antes da data), paga em 03/12
      T({ description: "Dentista", amount: 200, occurred_on: "2026-12-15" }, "2026-11-20T12:00:00Z"),
      // Aporte na reserva
      T({ description: "Aporte", amount: 50, occurred_on: "2026-12-02", category_id: "c-invest" }, "2026-12-02T14:00:00Z"),
      // Receita extra futura
      T({ description: "13º", amount: 400, occurred_on: "2026-12-18", kind: "income" }, "2026-12-02T15:00:00Z"),
    ],
    goals: [{ id: "g", name: "Reserva", type: "reserva", target_amount: 5000, current_amount: 500, deadline: null, priority: 1, monthly_contribution: 300, horizon: "curto", status: "ativa", schedule: { "2026-12": 50 } }],
    budgetPlan: null,
    categoryLimits: [],
    snapshots: [],
    ...extra,
  } as FinancialData;
}

const payments: BillPayment[] = [
  { id: "p1", bill_key: "tx-PLACEHOLDER", cycle_key: "2026-12", amount: 200, paid_on: "2026-12-03", kind: "agendado", created_at: "2026-12-03T10:00:00Z" } as never,
];

function withDentistPaid(d: FinancialData) {
  const dent = d.transactions.find((t) => t.description === "Dentista")!;
  return payments.map((p) => ({ ...p, bill_key: `tx-${dent.id}` }));
}

describe("conta agendada", () => {
  it("é agendada quando a data é posterior ao dia em que foi lançada (em Brasília)", () => {
    expect(isScheduled({ occurred_on: "2026-12-15", created_at: "2026-11-20T12:00:00Z" })).toBe(true);
    // 01:00 UTC de 3/12 = 22:00 de 2/12 em Brasília: lançada no dia 2 para o dia 3 → agendada
    expect(isScheduled({ occurred_on: "2026-12-03", created_at: "2026-12-03T01:00:00Z" })).toBe(true);
    expect(isScheduled({ occurred_on: "2026-12-02", created_at: "2026-12-02T15:00:00Z" })).toBe(false);
  });
});

describe("carteira", () => {
  it("parte do saldo informado e aplica só o que aconteceu depois dele", () => {
    const d = data();
    const w = computeWallet(d, withDentistPaid(d), "2026-12-03");
    expect(w.base).toBe(1000);
    expect(w.baseDate).toBe("2026-12-01");
    const labels = w.moves.map((m) => m.label).sort();
    // Padaria (antes do saldo), compras no crédito e o 13º futuro ficam de fora
    expect(labels).toEqual(["Aporte", "Dentista", "Mercado"]);
    expect(w.now).toBe(1000 - 120 - 50 - 200);
    expect(w.reserveTotal).toBe(500);
  });

  it("saldo antigo, sem hora exata, vale como fechamento do dia", () => {
    const d = data();
    const acc = d.assets[0] as unknown as Record<string, unknown>;
    delete acc.balance_at;
    acc.updated_at = "2026-12-01T10:00:00.000Z";
    // Padaria registrada depois das 10h do mesmo dia: já estava no saldo do fim do dia
    (d.transactions.find((t) => t.description === "Padaria") as unknown as Record<string, unknown>).created_at = "2026-12-01T22:00:00Z";
    const w = computeWallet(d, withDentistPaid(d), "2026-12-03");
    expect(w.moves.some((m) => m.label === "Padaria")).toBe(false);
  });

  it("conta agendada só sai da conta quando é paga", () => {
    const d = data();
    const w = computeWallet(d, [], "2026-12-03");
    expect(w.moves.some((m) => m.label === "Dentista")).toBe(false);
  });

  it("soma o salário no dia do pagamento e a receita quando chega", () => {
    const d = data();
    const w = computeWallet(d, withDentistPaid(d), "2027-01-02");
    expect(w.moves.find((m) => m.kind === "salario")).toMatchObject({ date: "2027-01-01", amount: 4000 });
    expect(w.moves.some((m) => m.label === "13º")).toBe(true);
  });

  it("parcela paga sai da conta", () => {
    const d = data();
    const p = [{ id: "pd", bill_key: "debt-d1", cycle_key: "2026-12", amount: 500, paid_on: "2026-12-10", kind: "parcela", label: "Empréstimo", created_at: "2026-12-10T12:00:00Z" } as never];
    expect(computeWallet(d, p, "2026-12-11").moves.find((m) => m.kind === "parcela")?.amount).toBe(-500);
  });
});

describe("fatura", () => {
  it("lista parcelas com o número e prevê a recorrência que ainda não caiu", () => {
    const d = data();
    const a = analyze(d, "2026-12-03");
    const v = statementView(d, a, card, "2026-12", "2026-12-03");
    expect(v.dueDate).toBe("2027-01-05");
    expect(v.state).toBe("aberta");
    const fone = v.items.find((i) => i.label === "Fone")!;
    expect(fone).toMatchObject({ amount: 100, n: 1, of: 3 });
    const gym = v.items.find((i) => i.label === "Academia")!;
    expect(gym).toMatchObject({ projected: true, date: "2026-12-10", amount: 100 });
    expect(v.launched).toBe(100);
    expect(v.projected).toBe(100);
    expect(v.total).toBe(200);
  });

  it("parcela 3/3 aparece na fatura de fevereiro", () => {
    const d = data();
    const a = analyze(d, "2026-12-03");
    const v = statementView(d, a, card, "2027-02", "2026-12-03");
    expect(v.items.find((i) => i.label === "Fone")).toMatchObject({ n: 3, of: 3 });
  });

  it("abre na fatura fechada ainda não paga; depois de paga, na aberta", () => {
    const d = data();
    expect(focusStatement(analyze(d, "2026-12-03"), card, "2026-12-03")).toBe("2026-11");
    const paid = data({ transactions: [...d.transactions, T({ kind: "card_payment", description: "Pagamento", amount: 100, occurred_on: "2026-12-02", card_id: card.id }, "2026-12-02T16:00:00Z")] });
    expect(focusStatement(analyze(paid, "2026-12-03"), card, "2026-12-03")).toBe("2026-12");
  });
});

describe("livre conferido com a conta", () => {
  it("parte do saldo de hoje, soma o que ainda entra e tira o que falta pagar", () => {
    const d = data();
    const pay = withDentistPaid(d);
    const a = analyze(d, "2026-12-03");
    const cur = cycleFor(d, a, "2026-12", "2026-12-03", pay);
    const w = computeWallet(d, pay, "2026-12-03");
    const c = anchorToWallet(d, cur, w, "2026-12-03");
    // 630 na conta − fatura de 05/12 (100) − parcela de 10/12 (500); a reserva do mês já foi guardada.
    // O 13º de 18/12 ainda não caiu: fica como "a receber", fora do livre.
    expect(w.now).toBe(630);
    expect(cur.incoming).toBe(400);
    expect(c.free).toBe(630 - 100 - 500);
    expect(c.salaryFree).toBe(cur.free);
    expect(c.carried).toBe(Math.round((c.free - cur.free) * 100) / 100);
  });

  it("sem saldo informado neste ciclo, fica o livre pelo salário", () => {
    const d = data();
    (d.assets[0] as unknown as Record<string, unknown>).balance_at = "2026-11-20T12:00:00.000Z";
    const pay = withDentistPaid(d);
    const a = analyze(d, "2026-12-03");
    const cur = cycleFor(d, a, "2026-12", "2026-12-03", pay);
    expect(anchorToWallet(d, cur, computeWallet(d, pay, "2026-12-03"), "2026-12-03")).toBe(cur);
  });
});

describe("ciclos e previsão", () => {
  it("encontra o ciclo de uma data", () => {
    const d = data();
    expect(cycleKeyFor(d, "2027-01-05")).toBe("2027-01");
    expect(cycleKeyFor(d, "2026-12-01")).toBe("2026-12");
  });

  it("o cartão de hoje é pago pelo salário de janeiro e cabe o que sobra nele", () => {
    const d = data();
    const a = analyze(d, "2026-12-03");
    const cur = cycleFor(d, a, "2026-12", "2026-12-03", []);
    const [room] = cardRooms(d, a, "2026-12-03", [], cur);
    expect(room.cycle.key).toBe("2027-01");
    expect(room.sameCycle).toBe(false);
    // Janeiro: 4000 − fatura (100 fone + 100 academia) − parcela 500 − reserva 300
    expect(room.cycle.free).toBe(4000 - 200 - 500 - 300);
    expect(room.room).toBe(Math.min(room.cycle.free, room.limitLeft));
  });

  it("a previsão para de contar a parcela quando acabam as prestações", () => {
    const d = data();
    const a = analyze(d, "2026-12-03");
    const cur = cycleFor(d, a, "2026-12", "2026-12-03", []);
    const months = forecast(d, a, "2026-12-03", [], cur, 5);
    const hasDebt = months.map((c) => c.bills.some((b) => b.kind === "parcela"));
    expect(hasDebt).toEqual([true, true, true, false, false]);
  });
});

describe("gastos por grupo", () => {
  it("conta compras no cartão na data e deixa aportes de fora", () => {
    const d = data();
    const s = spendingByGroup(d, "2026-12", "2026-12-03");
    expect(s.groups.map((g) => g.group)).toEqual(["Pessoal", "Alimentação"]);
    expect(s.total).toBe(300 + 120 + 15);
  });
});
