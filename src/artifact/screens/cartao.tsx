import { useState } from "react";
import { CreditCard } from "lucide-react";
import { brl } from "@/lib/finance/format";
import { monthKey } from "@/lib/finance/dates";
import { num } from "@/lib/finance/types";
import { buttonClass, cx } from "@/components/ui";
import { cycleKeyFor } from "../cycle";
import { focusStatement, statementRange } from "../model";
import { panel } from "../panel";
import { navigate, useRoute } from "../router";
import { useStore } from "../store";
import { inspect } from "../ui-state";
import { Panel, Section, Switcher, ddmm, monthName } from "./common";
import { StatementBody, statementChips } from "./inspector";

export function Cartao() {
  useStore();
  const p = panel();
  const route = useRoute();
  const cards = p.data.cards;
  const [cardId, setCardId] = useState(route.params.c && p.cardById.has(route.params.c) ? route.params.c : cards[0]?.id);
  const card = cards.find((c) => c.id === cardId) ?? cards[0];
  const [keys, setKeys] = useState<Record<string, string>>(() => (route.params.f && card ? { [card.id]: route.params.f } : {}));

  if (!card) {
    return (
      <div className="mx-auto max-w-2xl space-y-5 pt-1">
        <h1 className="text-[34px] font-bold leading-tight tracking-tight">Cartão</h1>
        <Panel className="p-5">
          <p className="text-[15px]">Cadastre seu cartão (limite, dia que fecha e dia que vence) para ver cada fatura com as compras dentro dela.</p>
          <button onClick={() => navigate("/cartoes-cad")} className={cx(buttonClass("primary"), "mt-4 rounded-full px-5 py-2.5")}>Cadastrar cartão</button>
        </Panel>
      </div>
    );
  }

  const range = statementRange(p.data, card, p.today);
  const key = keys[card.id] ?? focusStatement(p.a, card, p.today);
  const idx = range.indexOf(key);
  const sv = p.statementOf(card.id, key)!;
  const status = p.a.snapshot.cards.find((c) => c.card.id === card.id);
  const room = p.rooms.find((r) => r.card.id === card.id);
  const ck = cycleKeyFor(p.data, sv.dueDate);
  const bill = p.cycleOf(ck).bills.find((b) => b.id === `card-${card.id}-${key}`);
  const limit = num(card.credit_limit);
  const used = status?.used ?? 0;
  const go = (d: number) => { const k = range[Math.max(0, Math.min(range.length - 1, (idx < 0 ? 0 : idx) + d))]; setKeys({ ...keys, [card.id]: k }); };

  return (
    <div className="mx-auto max-w-2xl space-y-6 pt-1">
      <h1 className="text-[34px] font-bold leading-tight tracking-tight">Cartão</h1>
      {cards.length > 1 && (
        <div className="flex flex-wrap gap-2">
          {cards.map((c) => <button key={c.id} aria-pressed={c.id === card.id} onClick={() => setCardId(c.id)} className="seg-btn">{c.name}</button>)}
        </div>
      )}

      <Switcher label={`Fatura de ${monthName(monthKey(sv.dueDate))}`} sub={card.name} onPrev={() => go(-1)} onNext={() => go(1)} prevDisabled={idx <= 0} nextDisabled={idx >= range.length - 1} />

      <Panel className="p-5">
        <div className="flex flex-wrap gap-1.5">{statementChips(sv, p.today)}</div>
        <div className="mt-3 text-[14px] font-semibold text-muted">Total da fatura</div>
        <div className="num text-[clamp(36px,10vw,48px)] font-bold leading-tight tracking-tight">{brl(sv.total)}</div>
        <p className="mt-1 text-[14px] text-muted">
          <span className="num">{brl(sv.launched)}</span> já lançado{sv.projected > 0 && <> + <span className="num">{brl(sv.projected)}</span> previsto</>}
          {sv.paid > 0 && <> · pago <span className="num">{brl(sv.paid)}</span></>}
        </p>

        {sv.state === "aberta" && room && (
          <button onClick={() => inspect({ t: "card-room", cardId: card.id })} className="tap mt-4 flex w-full items-center justify-between gap-3 rounded-2xl bg-mark-soft px-4 py-3 text-left">
            <span className="text-[14px] font-semibold">{room.room >= 0 ? "Ainda cabe nesta fatura" : "Passou do que o salário aguenta"}</span>
            <span className={cx("num nowrap text-[18px] font-bold", room.room < 0 && "text-neg")}>{brl(room.room)}</span>
          </button>
        )}

        {limit > 0 && (
          <div className="mt-4">
            <div className="h-2.5 overflow-hidden rounded-full bg-surface-2">
              <div className="h-full rounded-full seg-paid" style={{ width: `${Math.min(100, (used / limit) * 100)}%` }} />
            </div>
            <div className="mt-1.5 flex justify-between text-[12.5px] text-muted">
              <span className="num">limite usado {brl(used)}</span>
              <span className="num">livre {brl(Math.max(0, limit - used))} de {brl(limit)}</span>
            </div>
          </div>
        )}

        {bill && !bill.paid && (
          <button onClick={() => inspect({ t: "bill", id: bill.id, cycleKey: ck })} className={cx(buttonClass("primary"), "mt-5 w-full rounded-full py-3 text-[15px] font-bold")}>Pagar fatura</button>
        )}
        {bill?.paid && <p className="mt-4 text-[14px] font-semibold text-pos">Paga em {ddmm(bill.paid.paid_on)}</p>}
      </Panel>

      <Section title="Compras nesta fatura" aside={<span className="ml-auto flex items-center gap-1 text-[13px] text-muted"><CreditCard size={14} /> fecha {ddmm(sv.closeDate)}</span>}>
        <StatementBody sv={sv} />
      </Section>
    </div>
  );
}
