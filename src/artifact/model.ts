// Números do painel e a origem de cada um. Tudo aqui é função pura: recebe os
// dados e devolve valores já explicados (com os itens que os compõem), para que
// qualquer valor na tela possa ser tocado e mostrar de onde veio.

import type { Analysis } from "@/lib/finance/analyze";
import { splitInstallments, statementDates, statementKeyForPurchase } from "@/lib/finance/cards";
import { addMonthsKey, clampDate, monthKey, monthsBetweenKeys, parseISO } from "@/lib/finance/dates";
import { isInvestmentCategory } from "@/lib/finance/snapshot";
import { num, round2, type Category, type CreditCard, type FinancialData, type Transaction } from "@/lib/finance/types";
import { cycleFor, cycleKeyFor, isScheduled, payDate, payDay, salaryTotal, type Cycle } from "./cycle";
import type { BillPayment } from "./store";

type AnyRow = Record<string, unknown>;

// ---------- Carteira ----------

export interface WalletMove {
  date: string;
  label: string;
  amount: number; // + entrada, − saída
  kind: "salario" | "receita" | "gasto" | "fatura" | "parcela" | "reserva";
  txId?: string;
}

export interface Wallet {
  hasAccount: boolean;
  accounts: { id: string; name: string; value: number }[];
  base: number;            // soma dos saldos informados
  baseDate: string | null; // dia em que o saldo foi informado (Brasília)
  moves: WalletMove[];     // o que entrou e saiu depois disso, até hoje
  now: number;
  reserve: { id: string; name: string; value: number; lastResort: boolean }[];
  reserveTotal: number;
}

export const isWalletAccount = (a: AnyRow) => (a.type === "conta" || a.type === "especie") && !a.is_emergency_reserve;
export const isLastResort = (a: AnyRow) => /garantia|garantido/i.test(String(a.name ?? ""));
const stampOf = (a: AnyRow) => String(a.balance_at ?? a.updated_at ?? a.created_at ?? "");

/**
 * Quanto há na conta hoje: o último saldo informado, mais o que entrou e menos o
 * que saiu depois dele (gastos no Pix/débito/dinheiro, faturas e parcelas pagas,
 * aportes na reserva, receitas e o salário no dia do pagamento). Compras no
 * crédito não mexem na conta: só o pagamento da fatura.
 */
export function computeWallet(data: FinancialData, payments: BillPayment[], today: string): Wallet {
  const assets = data.assets as unknown as AnyRow[];
  const accts = assets.filter(isWalletAccount);
  const reserve = assets.filter((a) => a.is_emergency_reserve)
    .map((a) => ({ id: String(a.id), name: String(a.name), value: num(a.value as number), lastResort: isLastResort(a) }))
    .sort((x, y) => Number(x.lastResort) - Number(y.lastResort));
  const stamps = accts.map(stampOf).filter(Boolean).sort();
  const snapTs = stamps[stamps.length - 1] ?? null;
  const baseDate = snapTs ? localDay(snapTs) : null;
  // Saldo informado pela tela "Atualizar saldo" tem hora exata; saldos antigos (só a data
  // da última edição da conta) valem como fechamento daquele dia.
  const exact = accts.some((a) => String(a.balance_at ?? "") === snapTs);
  const moves: WalletMove[] = [];

  if (snapTs && baseDate) {
    // Entra na conta se aconteceu depois do saldo informado (no mesmo dia: se foi registrado depois dele)
    const counts = (eff: string, created: unknown) =>
      eff <= today && (eff > baseDate || (exact && eff === baseDate && String(created ?? "") > snapTs));
    const paidBy = new Map(payments.map((p) => [p.bill_key, p as BillPayment & AnyRow]));
    const cat = new Map(data.categories.map((c) => [c.id, c]));

    for (const t of data.transactions) {
      const amount = num(t.amount);
      if (t.kind === "income") {
        if (counts(t.occurred_on, t.created_at)) moves.push({ date: t.occurred_on, label: t.description, amount, kind: "receita", txId: t.id });
        continue;
      }
      if (t.kind === "card_payment") {
        if (counts(t.occurred_on, t.created_at)) moves.push({ date: t.occurred_on, label: t.description, amount: -amount, kind: "fatura", txId: t.id });
        continue;
      }
      if (t.payment_method === "credito") continue;
      let eff = t.occurred_on;
      let created: unknown = t.created_at;
      if (isScheduled(t)) {
        // Conta agendada: sai da conta quando é marcada como paga
        const p = paidBy.get(`tx-${t.id}`);
        if (!p) continue;
        eff = p.paid_on;
        created = p.created_at;
      }
      if (!counts(eff, created)) continue;
      const c = t.category_id ? cat.get(t.category_id) : undefined;
      moves.push({ date: eff, label: t.description, amount: -amount, kind: c && isInvestmentCategory(c) ? "reserva" : "gasto", txId: t.id });
    }

    // Parcelas pagas (não geram lançamento: ficam só no registro de pagamento)
    for (const p of payments as (BillPayment & AnyRow)[]) {
      if (!String(p.bill_key).startsWith("debt-")) continue;
      if (counts(p.paid_on, p.created_at)) moves.push({ date: p.paid_on, label: String(p.label ?? "Parcela"), amount: -num(p.amount), kind: "parcela" });
    }

    // Salário no dia do pagamento (no próprio dia do saldo, considera-se já incluído)
    const salary = salaryTotal(data);
    const day = payDay(data);
    if (salary > 0) {
      for (let k = monthKey(baseDate); k <= monthKey(today); k = addMonthsKey(k, 1)) {
        const d = payDate(k, day);
        if (d > baseDate && d <= today) moves.push({ date: d, label: "Salário", amount: salary, kind: "salario" });
      }
    }
  }

  moves.sort((x, y) => y.date.localeCompare(x.date));
  const base = round2(accts.reduce((s, a) => s + num(a.value as number), 0));
  return {
    hasAccount: accts.length > 0,
    accounts: accts.map((a) => ({ id: String(a.id), name: String(a.name), value: num(a.value as number) })),
    base, baseDate, moves,
    now: round2(base + moves.reduce((s, m) => s + m.amount, 0)),
    reserve, reserveTotal: round2(reserve.reduce((s, r) => s + r.value, 0)),
  };
}

function localDay(ts: string): string {
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return ts.slice(0, 10);
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(d);
  const g = (t: string) => parts.find((p) => p.type === t)!.value;
  return `${g("year")}-${g("month")}-${g("day")}`;
}

// ---------- Faturas ----------

export interface StatementItem {
  id: string;
  txId?: string;
  date: string;
  label: string;
  amount: number;
  categoryId: string | null;
  n?: number;   // parcela atual
  of?: number;  // total de parcelas
  projected?: boolean; // recorrente que ainda não caiu nesta fatura
  carried?: boolean;
}

export interface StatementView {
  card: CreditCard;
  closeKey: string;
  closeDate: string;
  dueDate: string;
  state: "fechada" | "aberta" | "futura";
  items: StatementItem[];
  launched: number;  // compras e parcelas já lançadas
  projected: number; // recorrências previstas
  total: number;     // launched + projected
  paid: number;
  remaining: number;
  overdue: boolean;
  payment?: BillPayment;
}

/** Compras que compõem a fatura de um cartão (fechamento `closeKey`). */
export function statementView(data: FinancialData, a: Analysis, card: CreditCard, closeKey: string, today: string, payments: BillPayment[] = []): StatementView {
  const items: StatementItem[] = [];
  for (const t of data.transactions) {
    if (t.card_id !== card.id || t.kind !== "expense" || t.payment_method !== "credito") continue;
    const first = statementKeyForPurchase(t.occurred_on, card.closing_day);
    const n = t.installments || 1;
    const idx = monthsBetweenKeys(first, closeKey);
    if (idx < 0 || idx >= n) continue;
    items.push({
      id: `${t.id}#${idx}`, txId: t.id, date: t.occurred_on, label: t.description, categoryId: t.category_id,
      amount: splitInstallments(num(t.amount), n)[idx], ...(n > 1 ? { n: idx + 1, of: n } : {}),
    });
  }
  const carried = num(card.carried_balance);
  if (carried > 0 && closeKey === addMonthsKey(statementKeyForPurchase(today, card.closing_day), -1)) {
    items.push({ id: "carried", date: "", label: "Saldo anterior ao app", amount: carried, categoryId: null, carried: true });
  }

  const { closeDate, dueDate } = statementDates(closeKey, card.closing_day, card.due_day);
  const status = a.snapshot.cards.find((c) => c.card.id === card.id);
  const st = status?.statements.find((s) => s.closeKey === closeKey);
  const openKey = statementKeyForPurchase(today, card.closing_day);
  const state: StatementView["state"] = st?.state ?? (closeDate <= today ? "fechada" : closeKey === openKey ? "aberta" : "futura");

  // Recorrências mensais no cartão que ainda vão cair nesta fatura
  if (closeDate > today) {
    for (const r of a.snapshot.recurring) {
      if (r.recurrence !== "mensal") continue;
      const tx = data.transactions.find((t) => t.description === r.description && t.occurred_on === r.lastDate);
      if (!tx || tx.payment_method !== "credito" || tx.card_id !== card.id) continue;
      if (statementKeyForPurchase(r.lastDate, card.closing_day) >= closeKey) continue;
      const { d } = parseISO(r.lastDate);
      const [y, m] = (d >= card.closing_day ? addMonthsKey(closeKey, -1) : closeKey).split("-").map(Number);
      items.push({ id: `proj-${tx.id}`, txId: tx.id, date: clampDate(y, m, d), label: r.description, amount: r.amount, categoryId: r.categoryId, projected: true });
    }
  }

  items.sort((x, y) => Number(!!x.projected) - Number(!!y.projected) || y.date.localeCompare(x.date));
  const launched = round2(items.filter((i) => !i.projected).reduce((s, i) => s + i.amount, 0));
  const projected = round2(items.filter((i) => i.projected).reduce((s, i) => s + i.amount, 0));
  const paid = st?.paid ?? 0;
  return {
    card, closeKey, closeDate, dueDate, state, items, launched, projected,
    total: round2(launched + projected), paid, remaining: round2(Math.max(0, launched - paid) + projected),
    overdue: st?.overdue ?? false,
    payment: payments.find((p) => p.bill_key === `card-${card.id}-${closeKey}`),
  };
}

/** Faturas que dá para navegar: da primeira com compras até um ano depois da aberta. */
export function statementRange(data: FinancialData, card: CreditCard, today: string): string[] {
  const open = statementKeyForPurchase(today, card.closing_day);
  let first = open;
  for (const t of data.transactions) {
    if (t.card_id !== card.id || t.payment_method !== "credito" || t.kind !== "expense") continue;
    const k = statementKeyForPurchase(t.occurred_on, card.closing_day);
    if (k < first) first = k;
  }
  let last = addMonthsKey(open, 3);
  for (const t of data.transactions) {
    if (t.card_id !== card.id || t.payment_method !== "credito" || t.kind !== "expense" || (t.installments || 1) < 2) continue;
    const k = addMonthsKey(statementKeyForPurchase(t.occurred_on, card.closing_day), (t.installments || 1) - 1);
    if (k > last) last = k;
  }
  const out: string[] = [];
  for (let k = first; k <= last && out.length < 48; k = addMonthsKey(k, 1)) out.push(k);
  return out;
}

/** Fatura que a tela do cartão abre: a fechada ainda não paga ou, se não houver, a aberta. */
export function focusStatement(a: Analysis, card: CreditCard, today: string): string {
  const st = a.snapshot.cards.find((c) => c.card.id === card.id);
  const unpaidClosed = st?.statements.find((s) => s.state === "fechada" && s.remaining > 0.009);
  return unpaidClosed?.closeKey ?? statementKeyForPurchase(today, card.closing_day);
}

// ---------- Quanto ainda dá para gastar no cartão ----------

export interface CardRoom {
  card: CreditCard;
  statement: StatementView; // fatura em que uma compra feita hoje entra
  cycle: Cycle;             // salário que vai pagar essa fatura
  sameCycle: boolean;       // a fatura vence antes do próximo salário (sai do mesmo dinheiro)
  limitLeft: number;        // limite do banco ainda livre (descontando as recorrências previstas)
  room: number;             // quanto ainda cabe sem apertar aquele salário
}

export function cardRooms(data: FinancialData, a: Analysis, today: string, payments: BillPayment[], current: Cycle): CardRoom[] {
  return data.cards.map((card) => {
    const key = statementKeyForPurchase(today, card.closing_day);
    const statement = statementView(data, a, card, key, today, payments);
    const ck = cycleKeyFor(data, statement.dueDate);
    const sameCycle = ck === current.key;
    const cycle = sameCycle ? current : cycleFor(data, a, ck, today, payments, current.key);
    const status = a.snapshot.cards.find((c) => c.card.id === card.id);
    const limitLeft = round2(Math.max(0, (status?.available ?? num(card.credit_limit)) - statement.projected));
    return { card, statement, cycle, sameCycle, limitLeft, room: round2(Math.min(cycle.free, limitLeft)) };
  });
}

// ---------- Previsão ----------

/** Este salário e os próximos, com as contas já conhecidas de cada um. */
export function forecast(data: FinancialData, a: Analysis, today: string, payments: BillPayment[], current: Cycle, n = 6): Cycle[] {
  return Array.from({ length: n }, (_, i) => (i === 0 ? current : cycleFor(data, a, addMonthsKey(current.key, i), today, payments, current.key)));
}

// ---------- Livre conferido com a conta ----------

/**
 * O livre do ciclo atual parte do saldo real da conta: hoje na conta + o que ainda entra
 * − contas ainda não pagas − o que falta guardar. A diferença para o livre "só pelo salário"
 * é o dinheiro que já estava na conta antes do salário (ou, se negativa, algo que não foi lançado).
 * Só vale quando o saldo foi informado dentro do ciclo.
 */
export function anchorToWallet(data: FinancialData, c: Cycle, w: Wallet, today: string): Cycle {
  if (!w.hasAccount || !w.baseDate || w.baseDate < c.start || today < c.start || today >= c.end) return c;
  const txById = new Map(data.transactions.map((t) => [t.id, t]));
  const toCome = c.extraIncomeItems.filter((i) => i.date > today).reduce((s, i) => s + i.amount, 0);
  const billsLeft = c.bills.filter((b) => {
    if (b.paid) return false;
    // Conta mensal cujo lançamento deste mês já existe: o dinheiro já saiu da conta
    if (b.kind === "conta" && b.ref.templateTxId) {
      const t = txById.get(b.ref.templateTxId);
      if (t && t.occurred_on >= c.start && t.occurred_on <= today) return false;
    }
    return true;
  }).reduce((s, b) => s + b.amount, 0);
  const reserveLeft = Math.max(0, c.reserve - c.saved);
  const free = round2(w.now + toCome - billsLeft - reserveLeft);
  const carried = round2(free - c.free);
  if (Math.abs(carried) < 0.01) return c;
  return { ...c, carried, salaryFree: c.free, free, perDay: round2(Math.max(0, free) / c.remainingDays) };
}

// ---------- Para onde foi o dinheiro ----------

export interface GroupSpend { group: string; total: number; items: Transaction[] }

/** Consumo do mês por grupo de categoria (compras no cartão contam na data da compra; aportes e faturas, não). */
export function spendingByGroup(data: FinancialData, month: string, upTo?: string): { total: number; groups: GroupSpend[] } {
  const cat = new Map<string, Category>(data.categories.map((c) => [c.id, c]));
  const map = new Map<string, GroupSpend>();
  for (const t of data.transactions) {
    if (t.kind !== "expense" || monthKey(t.occurred_on) !== month) continue;
    if (upTo && t.occurred_on > upTo) continue;
    const c = t.category_id ? cat.get(t.category_id) : undefined;
    if (c && isInvestmentCategory(c)) continue;
    const g = c?.group_name ?? "Outros";
    const cur = map.get(g) ?? { group: g, total: 0, items: [] };
    cur.total = round2(cur.total + num(t.amount));
    cur.items.push(t);
    map.set(g, cur);
  }
  const groups = [...map.values()].sort((x, y) => y.total - x.total);
  return { total: round2(groups.reduce((s, g) => s + g.total, 0)), groups };
}

/** Lançamentos com a mesma descrição (histórico de uma conta mensal). */
export function sameDescription(data: FinancialData, description: string): Transaction[] {
  const k = description.trim().toLowerCase();
  return data.transactions.filter((t) => t.description.trim().toLowerCase() === k);
}

/** Gastos à vista (fora do cartão e fora das contas) feitos dentro do ciclo. */
export function cashSpentInCycle(data: FinancialData, cycle: Cycle, today: string): Transaction[] {
  const cat = new Map(data.categories.map((c) => [c.id, c]));
  const last = today < cycle.end ? today : cycle.end;
  return data.transactions.filter((t) => {
    if (t.kind !== "expense" || t.payment_method === "credito" || t.recurrence !== "nenhuma") return false;
    if (t.occurred_on < cycle.start || t.occurred_on >= cycle.end || t.occurred_on > last) return false;
    if (isScheduled(t)) return false;
    const c = t.category_id ? cat.get(t.category_id) : undefined;
    return !(c && isInvestmentCategory(c));
  });
}

/** Compras no cartão feitas dentro do ciclo (vão para faturas seguintes). */
export function cardSpentInCycle(data: FinancialData, cycle: Cycle, today: string): Transaction[] {
  const last = today < cycle.end ? today : cycle.end;
  return data.transactions.filter((t) => t.kind === "expense" && t.payment_method === "credito" && t.occurred_on >= cycle.start && t.occurred_on < cycle.end && t.occurred_on <= last);
}
