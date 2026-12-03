// Tudo que as telas mostram, calculado uma vez por versão dos dados.
import { analysisNow } from "./data-shim";
import { billPayments, getState } from "./store";
import { cycleFor, relevantCycle, type Cycle } from "./cycle";
import { anchorToWallet, cardRooms, computeWallet, statementView, type CardRoom, type StatementView, type Wallet } from "./model";
import type { Category, CreditCard } from "@/lib/finance/types";

export interface Panel {
  data: ReturnType<typeof analysisNow>["data"];
  a: ReturnType<typeof analysisNow>["analysis"];
  today: string;
  payments: ReturnType<typeof billPayments>;
  cycle: Cycle;
  upcoming: boolean;
  wallet: Wallet;
  rooms: CardRoom[];
  catById: Map<string, Category>;
  cardById: Map<string, CreditCard>;
  cycleOf(key: string): Cycle;
  statementOf(cardId: string, closeKey: string): StatementView | null;
}

let memo: { v: number; p: Panel } | null = null;

export function panel(): Panel {
  const v = getState().version;
  if (memo && memo.v === v) return memo.p;
  const { data, analysis: a, today } = analysisNow();
  const payments = billPayments();
  const relevant = relevantCycle(data, a, today, payments);
  const upcoming = relevant.upcoming;
  const wallet = computeWallet(data, payments, today);
  // O livre de agora parte do saldo real da conta (quando informado neste ciclo)
  const cycle = anchorToWallet(data, relevant.cycle, wallet, today);
  const cycles = new Map<string, Cycle>([[cycle.key, cycle]]);
  const cardById = new Map(data.cards.map((c) => [c.id, c]));
  const p: Panel = {
    data, a, today, payments, cycle, upcoming,
    wallet,
    rooms: cardRooms(data, a, today, payments, cycle),
    catById: new Map(data.categories.map((c) => [c.id, c])),
    cardById,
    cycleOf(key) {
      if (!cycles.has(key)) cycles.set(key, cycleFor(data, a, key, today, payments, cycle.key));
      return cycles.get(key)!;
    },
    statementOf(cardId, closeKey) {
      const card = cardById.get(cardId);
      return card ? statementView(data, a, card, closeKey, today, payments) : null;
    },
  };
  memo = { v, p };
  return p;
}
