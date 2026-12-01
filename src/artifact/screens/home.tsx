import { ChevronRight, Sparkles, TriangleExclamationPoint, OctagonExclamationPoint, Lightbulb, CircleCheck } from "lucide-react";
import { brl, dateBR } from "@/lib/finance/format";
import { monthLabelFull, monthLabel } from "@/lib/finance/dates";
import { num } from "@/lib/finance/types";
import { buttonClass, cx } from "@/components/ui";
import { analysisNow } from "../data-shim";
import { navigate } from "../router";
import { relevantCycle, cycleFor, type CycleBill } from "../cycle";
import { addMonthsKey } from "@/lib/finance/dates";
import { billPayments } from "../store";
import { BillSheet, SavingSheet } from "./sheets";
import { useState } from "react";
import { CircleCheck as Check } from "lucide-react";
import { Amount, CatIcon, Panel, Row, Section } from "./common";

const DOW = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const dayChip = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return { day: d, dow: DOW[new Date(Date.UTC(y, m - 1, d)).getUTCDay()] };
};

const Dot = ({ c }: { c: string }) => <span className="inline-block h-2 w-2 rounded-full" style={{ background: c }} />;

export function Home() {
  const { data, analysis: a, today } = analysisNow();
  const s = a.snapshot;
  const name = data.profile?.full_name?.split(" ")[0];
  const benefit = data.incomes.filter((i) => i.active && i.type === "beneficio").reduce((t, i) => t + num(i.net_amount), 0);
  const { cycle, upcoming } = relevantCycle(data, a, today, billPayments());
  // Teto do cartão: o que o PRÓXIMO salário consegue pagar de fatura, depois das outras contas e da reserva
  const next = cycleFor(data, a, addMonthsKey(cycle.key, 1), today, billPayments(), cycle.key);
  const nextCard = next.bills.filter((b) => b.kind === "cartao");
  const cardProjected = nextCard.reduce((t, b) => t + b.amount, 0);
  const nonCardNext = next.billsTotal - cardProjected;
  const cardCeiling = Math.max(0, next.salary + next.extraIncome - nonCardNext - next.reserve);
  const cardLeft = cardCeiling - cardProjected;
  const cardDue = nextCard[0]?.date ?? null;
  const cardLimitFree = a.snapshot.cards.reduce((t, c) => t + c.available, 0);
  const [openBill, setOpenBill] = useState<CycleBill | null>(null);
  const [savingGoal, setSavingGoal] = useState<{ id: string; name: string } | null>(null);
  const savingSuggested = (goalId: string) => {
    const g = data.goals.find((x) => x.id === goalId);
    if (!g) return 0;
    const planned = num(g.schedule?.[cycle.key] ?? g.monthly_contribution);
    const savedForGoal = data.transactions.filter((t) => t.notes === `goal:${goalId}` && t.occurred_on >= cycle.savingStart && t.occurred_on < cycle.end).reduce((x, t) => x + num(t.amount), 0);
    return Math.max(0, planned - savedForGoal);
  };
  const pct = (v: number) => (cycle.salary + cycle.extraIncome > 0 ? Math.min(100, (v / (cycle.salary + cycle.extraIncome)) * 100) : 0);
  const goals = a.goals.filter((g) => g.goal.status === "ativa").slice(0, 3);
  const alert = a.insights.find((i) => i.kind !== "positivo") ?? a.insights[0];
  const catById = new Map(data.categories.map((c) => [c.id, c]));
  const recent = data.transactions.filter((t) => t.occurred_on <= today).slice(0, 5);

  if (!s.dataQuality.hasIncome) {
    return (
      <div className="space-y-6 pt-2">
        <h1 className="text-[28px] font-semibold tracking-tight">Olá{name ? `, ${name}` : ""}</h1>
        <Panel className="p-5">
          <p className="text-[15px]">Comece cadastrando sua renda e seus saldos. Em poucos minutos o app já mostra quanto você pode gastar.</p>
          <button onClick={() => navigate("/perfil")} className="mt-4 text-[15px] font-semibold text-accent">Abrir perfil financeiro →</button>
        </Panel>
      </div>
    );
  }

  return (
    <div className="space-y-7 pt-1">
      <header>
        <p className="text-[13px] font-medium text-muted first-letter:uppercase">{monthLabelFull(s.monthKey)}</p>
        <h1 className="text-[28px] font-semibold tracking-tight">Olá{name ? `, ${name}` : ""}</h1>
      </header>

      <Panel className="hero p-5">
        <p className="text-[13px] font-medium text-muted">
          {upcoming ? <>Próximo salário · <span className="text-fg">{dateBR(cycle.start)}</span></> : <>Salário de {dateBR(cycle.start)} · até {dateBR(cycle.end)}</>}
        </p>
        <p className={cx("num mt-1 text-[44px] font-semibold leading-none tracking-tight", cycle.free < 0 && "text-neg")}>{brl(cycle.free)}</p>
        <p className="mt-2 text-[14px] text-muted">
          {cycle.free > 0
            ? <>livre até {dateBR(cycle.end)} · ≈ <span className="num font-medium text-fg">{brl(cycle.perDay)}</span> por dia</>
            : "As contas deste salário já consomem tudo. Revise a reserva ou os gastos."}
        </p>

        <div className="mt-5 flex h-2.5 overflow-hidden rounded-full bg-surface-2" aria-hidden>
          <div style={{ width: `${pct(cycle.billsTotal)}%`, background: "var(--c-slate)" }} />
          <div style={{ width: `${pct(cycle.reserve)}%`, background: "var(--c-blue)" }} />
          <div style={{ width: `${pct(cycle.spentOutsideCard)}%`, background: "var(--c-amber)" }} />
          <div style={{ width: `${pct(Math.max(0, cycle.free))}%`, background: "var(--accent)" }} />
        </div>

        <dl className="mt-4 space-y-2 text-[14px]">
          <div className="flex justify-between"><dt className="text-muted">Salário {upcoming ? "previsto" : ""}</dt><dd className="num font-semibold">{brl(cycle.salary)}</dd></div>
          {cycle.extraIncomeItems.map((x, i) => (
            <div key={i} className="flex justify-between"><dt className="text-muted">+ {x.description} <span className="text-[12px] text-faint">({dateBR(x.date).slice(0, 5)})</span></dt><dd className="num font-semibold text-pos">+ {brl(x.amount)}</dd></div>
          ))}
          <div className="flex justify-between"><dt className="flex items-center gap-2 text-muted"><Dot c="var(--c-slate)" /><span>Contas até {dateBR(cycle.end)}{cycle.paidTotal > 0 && <span className="block text-[12px] text-faint">{brl(cycle.paidTotal)} já pagas</span>}</span></dt><dd className="num">− {brl(cycle.billsTotal)}</dd></div>
          <div className="flex justify-between"><dt className="flex items-center gap-2 text-muted"><Dot c="var(--c-blue)" /><span>Reserva e metas{cycle.saved > 0 && <span className="block text-[12px] text-faint">{brl(cycle.saved)} já guardados</span>}</span></dt><dd className="num">− {brl(Math.max(cycle.reserve, cycle.saved))}</dd></div>
          {cycle.spentOutsideCard > 0 && <div className="flex justify-between"><dt className="flex items-center gap-2 text-muted"><Dot c="var(--c-amber)" />Já gasto neste salário</dt><dd className="num">− {brl(cycle.spentOutsideCard)}</dd></div>}
          <div className="flex justify-between border-t border-line pt-2"><dt className="flex items-center gap-2 font-semibold"><Dot c="var(--accent)" />Livre</dt><dd className="num font-semibold">{brl(cycle.free)}</dd></div>
        </dl>

        <p className="mt-4 text-[12px] leading-relaxed text-faint">
          {upcoming && <>Até {dateBR(cycle.start)}: {brl(s.assets.available)} em conta. </>}
          Compras no cartão neste período entram na fatura do próximo salário{cycle.cardSpending > 0 ? ` (até agora ${brl(cycle.cardSpending)})` : ""}. O vale alimentação ({brl(benefit)}) fica de fora: só serve para comida.
        </p>
      </Panel>

      {data.cards.length > 0 && cardCeiling > 0 && (
        <Panel className="p-4">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-[15px] font-semibold">Teto do cartão</span>
            <span className="text-[12px] text-muted">{cardDue ? `fatura de ${dateBR(cardDue).slice(0, 5)}` : "próxima fatura"}</span>
          </div>
          <div className="mt-2.5 h-2.5 overflow-hidden rounded-full bg-surface-2">
            <div className="h-full rounded-full" style={{ width: `${Math.min(100, (cardProjected / cardCeiling) * 100)}%`, background: cardLeft < 0 ? "var(--neg)" : cardProjected / cardCeiling > 0.85 ? "var(--warn)" : "var(--accent)" }} />
          </div>
          <div className="mt-2 flex justify-between text-[13px]">
            <span className="num text-muted">{brl(cardProjected)} de {brl(cardCeiling)}</span>
            <span className={cx("num font-semibold", cardLeft < 0 ? "text-neg" : "text-fg")}>{cardLeft >= 0 ? `pode gastar ${brl(cardLeft)}` : `passou ${brl(-cardLeft)}`}</span>
          </div>
          <p className="mt-2 text-[12px] leading-relaxed text-faint">
            Teto = salário de {dateBR(next.start).slice(0, 5)} − contas fora do cartão − reserva. Inclui as assinaturas e o combustível previstos.
            {cardLimitFree < cardLeft && ` Limite disponível no banco: ${brl(cardLimitFree)}.`}
          </p>
        </Panel>
      )}

      {alert && (
        <Panel onClick={() => navigate(alert.href ?? "/analise")} className="flex items-start gap-3 p-4">
          <span className="mt-0.5">
            {alert.kind === "positivo" ? <CircleCheck size={20} className="text-pos" /> : alert.kind === "oportunidade" ? <Lightbulb size={20} className="text-info" />
              : alert.severity === "critico" ? <OctagonExclamationPoint size={20} className="text-neg" /> : <TriangleExclamationPoint size={20} className={alert.severity === "alto" ? "text-neg" : "text-warn"} />}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] font-semibold">{alert.title}</span>
            <span className="mt-0.5 block text-[13px] text-muted">{alert.detail}</span>
          </span>
          <ChevronRight size={18} className="mt-1 shrink-0 text-faint" />
        </Panel>
      )}

      <Section title={`Contas deste salário · ${brl(cycle.billsTotal - cycle.paidTotal)} a pagar`}>
        <Panel className="divide-y divide-line overflow-hidden">
          {cycle.bills.length === 0 && <p className="p-4 text-[14px] text-muted">Nenhuma conta prevista para este salário.</p>}
          {cycle.bills.map((b) => {
            const chip = b.date ? dayChip(b.date) : null;
            return (
              <Row key={b.id} onClick={() => setOpenBill(b)}
                left={b.paid
                  ? <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-pos"><Check size={22} /></span>
                  : <span className="flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-xl bg-surface-2 leading-none">
                    {chip ? <><span className="num text-[16px] font-semibold">{chip.day}</span><span className="mt-0.5 text-[10px] uppercase text-muted">{chip.dow}</span></> : <span className="text-[10px] font-semibold uppercase text-muted">sem dia</span>}
                  </span>}
                title={<span className={b.paid ? "text-muted line-through decoration-1" : undefined}>{b.label}</span>}
                subtitle={b.paid ? `Paga em ${dateBR(b.paid.paid_on)}` : `${b.detail} · toque para pagar`}
                right={<Amount value={b.amount} className={cx("text-[15px] font-semibold", b.paid && "text-muted")} />} />
            );
          })}
        </Panel>
      </Section>

      {goals.length > 0 && (
        <Section title="Metas" action={{ label: "Ver todas", href: "/plano?aba=metas" }}>
          <div className="grid gap-3 sm:grid-cols-2">
            {goals.map((g) => (
              <Panel key={g.goal.id} className="p-4">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="truncate text-[15px] font-semibold">{g.goal.name}</span>
                  <span className="num text-[13px] text-muted">{Math.round(g.progress * 100)}%</span>
                </div>
                <div className="mt-2.5 h-2 overflow-hidden rounded-full bg-surface-2"><div className="h-full rounded-full bg-accent" style={{ width: `${Math.max(2, g.progress * 100)}%` }} /></div>
                <div className="mt-2 flex justify-between text-[12px] text-muted">
                  <span className="num">{brl(g.current)} de {brl(g.target)}</span>
                  <span>{(() => { const v = num(g.goal.schedule?.[cycle.key] ?? g.goal.monthly_contribution); return v ? `${brl(v)} neste salário` : "sem aporte"; })()}</span>
                </div>
                <div className="mt-3 flex gap-2">
                  <button onClick={() => setSavingGoal({ id: g.goal.id, name: g.goal.name })} className={cx(buttonClass("primary", "sm"), "rounded-full px-4")}>Guardar</button>
                  <button onClick={() => navigate("/plano?aba=metas")} className={cx(buttonClass("ghost", "sm"), "rounded-full")}>Detalhes</button>
                </div>
              </Panel>
            ))}
          </div>
        </Section>
      )}

      <Section title="Últimos lançamentos" action={{ label: "Ver todos", href: "/lancamentos" }}>
        <Panel className="divide-y divide-line overflow-hidden">
          {recent.length === 0 && <p className="p-4 text-[14px] text-muted">Nada lançado ainda. Use o botão + para registrar.</p>}
          {recent.map((t) => {
            const c = t.category_id ? catById.get(t.category_id) : null;
            return <Row key={t.id} left={<CatIcon cat={c} kind={t.kind} />} title={t.description} subtitle={`${c?.name ?? (t.kind === "income" ? "Receita" : t.kind === "card_payment" ? "Pagamento de fatura" : "Sem categoria")} · ${dateBR(t.occurred_on)}`}
              right={<Amount value={t.kind === "income" ? num(t.amount) : -num(t.amount)} signed={t.kind === "income"} className={cx("text-[15px] font-semibold", t.kind === "card_payment" && "text-muted")} />} />;
          })}
        </Panel>
      </Section>

      <div className="grid grid-cols-2 gap-3">
        <Panel onClick={() => navigate("/consultor")} className="p-4">
          <Sparkles size={20} className="text-accent" />
          <span className="mt-2 block text-[15px] font-semibold">Perguntar ao consultor</span>
          <span className="block text-[12px] text-muted">"Posso comprar…?"</span>
        </Panel>
        <Panel onClick={() => navigate("/analise")} className="p-4">
          <span className="num block text-[22px] font-semibold" style={{ color: a.health.score === null ? undefined : a.health.score >= 65 ? "var(--pos)" : a.health.score >= 45 ? "var(--warn)" : "var(--neg)" }}>{a.health.score ?? "—"}</span>
          <span className="mt-1 block text-[15px] font-semibold">Saúde financeira</span>
          <span className="block text-[12px] text-muted">Ver análise completa</span>
        </Panel>
      </div>
      <BillSheet bill={openBill} cycleKey={cycle.key} onClose={() => setOpenBill(null)} />
      <SavingSheet goal={savingGoal} suggested={savingGoal ? savingSuggested(savingGoal.id) : 0} onClose={() => setSavingGoal(null)} />
    </div>
  );
}
