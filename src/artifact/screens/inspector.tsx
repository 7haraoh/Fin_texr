// "De onde vem esse valor?": cada toque num valor abre aqui o que o compõe.
import { useEffect, useState, useTransition } from "react";
import { ArrowRight, CreditCard, Pencil, Trash2 } from "lucide-react";
import { brl, dateBR } from "@/lib/finance/format";
import { monthKey, todayISO } from "@/lib/finance/dates";
import { statementKeyForPurchase, statementDates, splitInstallments } from "@/lib/finance/cards";
import { num } from "@/lib/finance/types";
import { PAYMENT } from "@/lib/labels";
import { EntityForm, parseBRNumber } from "@/components/forms";
import { transactionFields } from "@/components/transactions";
import { buttonClass, cx } from "@/components/ui";
import { deleteRecord } from "../actions-shim";
import { payBill, setWalletBalance, undoPayment } from "../bills-actions";
import { cycleKeyFor, isScheduled, type Cycle, type CycleBill } from "../cycle";
import { cardSpentInCycle, cashSpentInCycle, sameDescription, type StatementView } from "../model";
import { panel } from "../panel";
import { navigate } from "../router";
import { useStore } from "../store";
import { back, closeAll, inspect, replaceTop, toast, useUi, type Target } from "../ui-state";
import { Amount, CatIcon, DateBadge, Legend, Panel, Row, Sheet, ddmm, monthName } from "./common";
import { SavingSheet } from "./sheets";

const fmt = (n: number) => n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const DOWF = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
export const longDate = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return `${DOWF[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]}, ${dateBR(iso)}`;
};
export function dayBefore(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d - 1)).toISOString().slice(0, 10);
}
export const monthYear = (key: string, ref?: string) => `${monthName(key)}${ref && key.slice(0, 4) === ref.slice(0, 4) ? "" : ` de ${key.slice(0, 4)}`}`;

export function Inspector() {
  useStore();
  const ui = useUi();
  const top = ui.stack[ui.stack.length - 1];
  if (!top) return null;
  return (
    <Sheet open onClose={closeAll} onBack={ui.stack.length > 1 ? back : undefined} title={titleOf(top)}>
      <div key={`${ui.stack.length}-${top.t}`}><Body target={top} /></div>
    </Sheet>
  );
}

function titleOf(t: Target): string {
  const p = panel();
  switch (t.t) {
    case "bill": return p.cycleOf(t.cycleKey).bills.find((b) => b.id === t.id)?.label ?? "Conta";
    case "statement": { const s = p.statementOf(t.cardId, t.closeKey); return s ? `Fatura de ${monthName(monthKey(s.dueDate))}` : "Fatura"; }
    case "tx": return t.edit ? "Editar lançamento" : "Lançamento";
    case "wallet": return "Na carteira";
    case "balance": return "Atualizar saldo";
    case "free": return "Como chegamos no livre";
    case "bills": return `Contas de ${monthName(t.cycleKey)}`;
    case "spent": return "Já gasto neste salário";
    case "reserve": return "Reserva e metas";
    case "income": return "O que entra";
    case "card-room": return "Quanto cabe no cartão";
    case "group": return t.group;
  }
}

function Body({ target: t }: { target: Target }) {
  switch (t.t) {
    case "bill": return <BillView id={t.id} cycleKey={t.cycleKey} />;
    case "statement": return <StatementSheet cardId={t.cardId} closeKey={t.closeKey} />;
    case "tx": return <TxView id={t.id} edit={!!t.edit} />;
    case "wallet": return <WalletView />;
    case "balance": return <BalanceForm />;
    case "free": return <FreeView cycleKey={t.cycleKey} />;
    case "bills": return <BillsList cycleKey={t.cycleKey} />;
    case "spent": return <SpentList cycleKey={t.cycleKey} />;
    case "reserve": return <ReserveView cycleKey={t.cycleKey} />;
    case "income": return <IncomeView cycleKey={t.cycleKey} />;
    case "card-room": return <CardRoomView cardId={t.cardId} />;
    case "group": return <GroupView month={t.month} group={t.group} />;
  }
}

// ---------- peças ----------

function Big({ label, value, tone, sub }: { label: React.ReactNode; value: number; tone?: "neg" | "pos" | "mark"; sub?: React.ReactNode }) {
  return (
    <div className="pb-4">
      <div className="text-[14px] font-semibold text-muted">{label}</div>
      <div className="mt-1">
        <span className={cx("num nowrap text-[38px] font-bold leading-tight tracking-tight", tone === "neg" && "text-neg", tone === "pos" && "text-pos", tone === "mark" && "slab")}>{brl(value)}</span>
      </div>
      {sub && <div className="mt-2 flex flex-wrap gap-1.5">{sub}</div>}
    </div>
  );
}

function Facts({ rows }: { rows: [React.ReactNode, React.ReactNode, (() => void)?][] }) {
  return (
    <dl className="divide-y divide-line rounded-2xl border border-line">
      {rows.map(([k, v, onClick], i) => {
        const Tag = onClick ? "button" : "div";
        return (
          <Tag key={i} onClick={onClick} className={cx("flex w-full items-start justify-between gap-4 px-4 py-3 text-left", onClick && "tap")}>
            <dt className="shrink-0 text-[14px] text-muted">{k}</dt>
            <dd className="min-w-0 text-right text-[14px] font-semibold">{v}{onClick && <ArrowRight size={14} className="ml-1 inline text-faint" />}</dd>
          </Tag>
        );
      })}
    </dl>
  );
}

function Note({ children }: { children: React.ReactNode }) {
  return <p className="whitespace-pre-wrap rounded-2xl bg-surface-2 px-4 py-3 text-[14px] leading-relaxed text-muted">{children}</p>;
}

function H({ children }: { children: React.ReactNode }) {
  return <h3 className="mb-2 mt-6 text-[15px] font-bold">{children}</h3>;
}

function billChip(b: CycleBill, today: string) {
  if (b.paid) return <span className="chip chip-pos">Paga em {ddmm(b.paid.paid_on)}</span>;
  if (!b.date) return <span className="chip">Sem dia definido</span>;
  if (b.date < today) return <span className="chip chip-neg">Venceu {ddmm(b.date)}</span>;
  if (b.date === today) return <span className="chip chip-mark">Vence hoje</span>;
  return <span className="chip">Vence {longDate(b.date).split(",")[0]}, {ddmm(b.date)}</span>;
}

export function BillRow({ b, cycleKey, today }: { b: CycleBill; cycleKey: string; today: string }) {
  const late = !b.paid && !!b.date && b.date < today;
  return (
    <Row onClick={() => inspect({ t: "bill", id: b.id, cycleKey })} chevron
      left={<DateBadge iso={b.date} done={!!b.paid} tone={late ? "neg" : undefined} />}
      title={<span className={b.paid ? "text-muted" : undefined}>{b.label}</span>}
      subtitle={b.paid ? `paga em ${ddmm(b.paid.paid_on)}` : late ? <span className="text-neg">venceu — já pagou? toque para dar baixa</span> : b.detail}
      right={<Amount value={b.amount} className={cx("text-[15px] font-bold", b.paid && "text-muted")} />} />
  );
}

const KIND_LABEL: Record<CycleBill["kind"], string> = { cartao: "Fatura do cartão", parcela: "Parcela", conta: "Conta mensal", agendado: "Conta agendada" };

// ---------- conta ----------

function BillView({ id, cycleKey }: { id: string; cycleKey: string }) {
  const p = panel();
  const cyc = p.cycleOf(cycleKey);
  const b = cyc.bills.find((x) => x.id === id);
  if (!b) return <p className="py-6 text-center text-muted">Esta conta não existe mais neste salário.</p>;
  const canPay = cycleKey <= p.cycle.key || (!!b.date && b.date <= p.today);
  return (
    <div>
      <Big label={KIND_LABEL[b.kind]} value={b.amount} sub={<>{billChip(b, p.today)}<span className="chip">salário de {monthName(cycleKey)}</span></>} />
      {b.kind === "cartao" && b.ref.cardId && b.ref.closeKey && (() => {
        const sv = p.statementOf(b.ref.cardId, b.ref.closeKey);
        return sv ? (
          <>
            <H>O que tem nesta fatura</H>
            <StatementBody sv={sv} />
            <button onClick={() => { closeAll(); navigate(`/cartao?c=${b.ref.cardId}&f=${b.ref.closeKey}`); }} className="mt-3 flex items-center gap-1 text-[14px] font-semibold text-muted hover:text-fg">Abrir no Cartão <ArrowRight size={14} /></button>
          </>
        ) : null;
      })()}
      {b.kind === "parcela" && <DebtOrigin debtId={b.ref.debtId!} />}
      {b.kind === "conta" && <RecurringOrigin bill={b} />}
      {b.kind === "agendado" && b.ref.txId && <ScheduledOrigin txId={b.ref.txId} />}
      {canPay ? <PayBox bill={b} cycleKey={cycleKey} /> : <p className="mt-6 text-[13px] text-muted">Prevista para o salário de {monthName(cycleKey)}. Você dá baixa quando ela chegar.</p>}
    </div>
  );
}

function DebtOrigin({ debtId }: { debtId: string }) {
  const { data } = panel();
  const d = data.debts.find((x) => x.id === debtId);
  if (!d) return null;
  return (
    <>
      <H>De onde vem</H>
      <Facts rows={[
        ["Compromisso", d.name],
        ["Parcela", brl(num(d.monthly_payment))],
        ["Parcelas que faltam", d.remaining_installments === null || d.remaining_installments === undefined ? "sem prazo cadastrado" : `${d.remaining_installments}`],
        ...(num(d.outstanding_balance) > 0 ? [["Saldo devedor", brl(num(d.outstanding_balance))] as [string, string]] : []),
        ["Vencimento", d.due_day ? `todo dia ${d.due_day}` : "sem dia definido"],
      ]} />
      {d.notes && <div className="mt-3"><Note>{d.notes}</Note></div>}
      <button onClick={() => { closeAll(); navigate("/parcelas"); }} className="mt-3 flex items-center gap-1 text-[14px] font-semibold text-muted hover:text-fg"><Pencil size={14} /> Editar em Ajustes › Parcelas</button>
    </>
  );
}

function RecurringOrigin({ bill }: { bill: CycleBill }) {
  const { data, catById } = panel();
  const tpl = data.transactions.find((t) => t.id === bill.ref.templateTxId);
  const hist = sameDescription(data, bill.label).filter((t) => t.payment_method !== "credito").sort((a, b) => b.occurred_on.localeCompare(a.occurred_on));
  return (
    <>
      <H>De onde vem</H>
      <p className="mb-3 text-[14px] text-muted">Conta que se repete todo mês{tpl ? ` (${PAYMENT[tpl.payment_method] ?? tpl.payment_method})` : ""}. O valor previsto é o do último pagamento.</p>
      {tpl?.notes && <div className="mb-3"><Note>{tpl.notes}</Note></div>}
      <Panel className="divide-y divide-line overflow-hidden">
        {hist.map((t) => (
          <Row key={t.id} onClick={() => inspect({ t: "tx", id: t.id })} left={<CatIcon cat={t.category_id ? catById.get(t.category_id) : null} size={34} />}
            title={dateBR(t.occurred_on)} subtitle={t.description} right={<Amount value={num(t.amount)} className="font-semibold" />} />
        ))}
      </Panel>
    </>
  );
}

function ScheduledOrigin({ txId }: { txId: string }) {
  const { data, catById } = panel();
  const t = data.transactions.find((x) => x.id === txId);
  if (!t) return null;
  const c = t.category_id ? catById.get(t.category_id) : null;
  return (
    <>
      <H>De onde vem</H>
      <Facts rows={[
        ["Lançado em", t.created_at ? dateBR(String(t.created_at).slice(0, 10)) : "—"],
        ["Para o dia", dateBR(t.occurred_on)],
        ["Categoria", c ? `${c.group_name} › ${c.name}` : "Sem categoria"],
        ["Forma", PAYMENT[t.payment_method] ?? t.payment_method],
      ]} />
      {t.notes && <div className="mt-3"><Note>{t.notes}</Note></div>}
      <button onClick={() => inspect({ t: "tx", id: t.id, edit: true })} className="mt-3 flex items-center gap-1 text-[14px] font-semibold text-muted hover:text-fg"><Pencil size={14} /> Editar lançamento</button>
    </>
  );
}

function PayBox({ bill, cycleKey }: { bill: CycleBill; cycleKey: string }) {
  const [amount, setAmount] = useState(fmt(bill.amount));
  const [date, setDate] = useState(todayISO());
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  useEffect(() => { setAmount(fmt(bill.amount)); }, [bill.amount]);

  if (bill.paid) {
    return (
      <div className="mt-6 space-y-3">
        <p className="text-[14px] text-muted">Paga em {dateBR(bill.paid.paid_on)} · {brl(bill.paid.amount)}</p>
        <button onClick={() => start(async () => { await undoPayment(bill.paid!.id); toast("Pagamento desfeito"); })} disabled={pending}
          className={cx(buttonClass("outline"), "w-full rounded-full py-3 text-[15px]")}>{pending ? "Desfazendo…" : "Desfazer pagamento"}</button>
      </div>
    );
  }
  const pay = () => start(async () => {
    const v = parseBRNumber(amount);
    if (!v || v <= 0) { setError("Informe o valor pago."); return; }
    try { await payBill(bill, cycleKey, v, date); toast(`${bill.label}: paga`); back(); } catch (e) { setError((e as Error).message); }
  });
  return (
    <div className="mt-6 space-y-3 border-t border-line pt-5">
      <div className="grid grid-cols-2 gap-3">
        <label className="block">
          <span className="mb-1 block text-[13px] font-semibold text-muted">Valor pago</span>
          <span className="relative block">
            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-faint">R$</span>
            <input id="pay-amount" className="input num pl-9" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
          </span>
        </label>
        <label className="block">
          <span className="mb-1 block text-[13px] font-semibold text-muted">Pago em</span>
          <input id="pay-date" className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
      </div>
      {bill.kind === "cartao" && <p className="text-[12.5px] text-muted">Dá baixa na fatura. As compras já foram contadas quando você as fez, então isso não vira um gasto novo.</p>}
      {bill.kind === "parcela" && <p className="text-[12.5px] text-muted">Desconta uma parcela e o saldo devedor.</p>}
      {error && <p className="text-sm text-neg">{error}</p>}
      <button onClick={pay} disabled={pending} className={cx(buttonClass("primary"), "w-full rounded-full py-3 text-[15px] font-bold")}>{pending ? "Salvando…" : "Marcar como paga"}</button>
    </div>
  );
}

// ---------- fatura ----------

const STATE_CHIP: Record<StatementView["state"], string> = { aberta: "Aberta", fechada: "Fechada", futura: "Futura" };

export function statementChips(sv: StatementView, today: string) {
  const paid = sv.payment || (sv.launched > 0 && sv.paid >= sv.launched - 0.009 && sv.projected === 0);
  return (
    <>
      {paid ? <span className="chip chip-pos">Paga</span> : sv.overdue ? <span className="chip chip-neg">Vencida</span> : <span className={cx("chip", sv.state === "aberta" && "chip-mark")}>{STATE_CHIP[sv.state]}</span>}
      <span className="chip">{sv.closeDate <= today ? "fechou" : "fecha"} {ddmm(sv.closeDate)}</span>
      <span className="chip">vence {ddmm(sv.dueDate)}</span>
    </>
  );
}

export function StatementBody({ sv }: { sv: StatementView }) {
  const { catById } = panel();
  const launched = sv.items.filter((i) => !i.projected);
  const projected = sv.items.filter((i) => i.projected);
  const row = (i: StatementView["items"][number]) => (
    <Row key={i.id} onClick={i.txId ? () => inspect({ t: "tx", id: i.txId! }) : undefined} chevron={!!i.txId}
      left={<CatIcon cat={i.categoryId ? catById.get(i.categoryId) : null} size={36} />}
      title={i.label}
      subtitle={[i.date ? ddmm(i.date) : null, i.n ? `parcela ${i.n} de ${i.of}` : null, i.projected ? "previsto · todo mês" : null].filter(Boolean).join(" · ")}
      right={<Amount value={i.amount} className={cx("text-[15px] font-bold", i.projected && "text-muted")} />} />
  );
  return (
    <div className="space-y-3">
      {launched.length === 0 && projected.length === 0 && <p className="rounded-2xl border border-dashed border-line px-4 py-5 text-center text-[14px] text-muted">Nenhuma compra nesta fatura.</p>}
      {launched.length > 0 && (
        <Panel className="divide-y divide-line overflow-hidden">
          {launched.map(row)}
          <div className="flex justify-between px-4 py-2.5 text-[13px] text-muted"><span>{launched.length} {launched.length === 1 ? "compra" : "compras"}</span><span className="num font-semibold">{brl(sv.launched)}</span></div>
        </Panel>
      )}
      {projected.length > 0 && (
        <>
          <p className="px-1 pt-1 text-[13px] text-muted">Previstas: recorrentes que ainda vão cair nesta fatura</p>
          <Panel className="divide-y divide-line overflow-hidden border-dashed">{projected.map(row)}</Panel>
        </>
      )}
      {sv.paid > 0 && sv.remaining > 0.009 && <p className="px-1 text-[13px] text-muted">Pago: <span className="num font-semibold text-fg">{brl(sv.paid)}</span>{sv.remaining > 0.009 && <> · falta <span className="num font-semibold text-fg">{brl(sv.remaining)}</span></>}</p>}
    </div>
  );
}

function StatementSheet({ cardId, closeKey }: { cardId: string; closeKey: string }) {
  const p = panel();
  const sv = p.statementOf(cardId, closeKey);
  if (!sv) return null;
  const ck = cycleKeyFor(p.data, sv.dueDate);
  const bill = p.cycleOf(ck).bills.find((b) => b.id === `card-${cardId}-${closeKey}`);
  return (
    <div>
      <Big label={sv.card.name} value={sv.total} sub={statementChips(sv, p.today)} />
      <StatementBody sv={sv} />
      {bill && <button onClick={() => inspect({ t: "bill", id: bill.id, cycleKey: ck })} className={cx(buttonClass(bill.paid ? "outline" : "primary"), "mt-5 w-full rounded-full py-3 text-[15px] font-bold")}>{bill.paid ? "Ver pagamento" : "Pagar esta fatura"}</button>}
    </div>
  );
}

// ---------- lançamento ----------

function TxView({ id, edit }: { id: string; edit: boolean }) {
  const p = panel();
  const { data, catById, cardById } = p;
  const t = data.transactions.find((x) => x.id === id);
  const [confirm, setConfirm] = useState(false);
  if (!t) return <p className="py-6 text-center text-muted">Lançamento excluído.</p>;
  if (edit) {
    return <EntityForm table="transactions" fields={transactionFields(data.categories, data.cards)} initial={t as unknown as Record<string, unknown>} id={t.id}
      onDone={() => replaceTop({ t: "tx", id: t.id })} />;
  }
  const c = t.category_id ? catById.get(t.category_id) : null;
  const amount = num(t.amount);
  const card = t.card_id ? cardById.get(t.card_id) : null;
  const rows: [React.ReactNode, React.ReactNode, (() => void)?][] = [["Data", longDate(t.occurred_on)]];
  if (t.kind !== "card_payment") rows.push(["Categoria", c ? `${c.group_name} › ${c.name}` : t.kind === "income" ? "Receita" : "Sem categoria"]);
  rows.push(["Forma", t.kind === "card_payment" ? `Pagamento da fatura${card ? ` · ${card.name}` : ""}` : `${PAYMENT[t.payment_method] ?? t.payment_method}${t.payment_method === "credito" && card ? ` · ${card.name}` : ""}`]);
  if (t.installments > 1) rows.push(["Parcelas", `${t.installments}× de ${brl(splitInstallments(amount, t.installments)[0])}`]);
  if (t.recurrence !== "nenhuma") rows.push(["Repete", t.recurrence === "mensal" ? "todo mês" : t.recurrence === "semanal" ? "toda semana" : "todo ano"]);

  // Onde esse valor aparece
  if (t.kind === "expense" && t.payment_method === "credito" && card) {
    const first = statementKeyForPurchase(t.occurred_on, card.closing_day);
    const { dueDate } = statementDates(first, card.closing_day, card.due_day);
    rows.push(["Entra na fatura", `de ${ddmm(dueDate)}${t.installments > 1 ? ` (1ª de ${t.installments})` : ""}`, () => inspect({ t: "statement", cardId: card.id, closeKey: first })]);
  } else if (t.kind === "expense" && isScheduled(t)) {
    const ck = cycleKeyFor(data, t.occurred_on);
    rows.push(["É uma conta", `do salário de ${monthName(ck)}`, () => inspect({ t: "bill", id: `tx-${t.id}`, cycleKey: ck })]);
  } else if (t.kind === "income") {
    rows.push(["Soma no", `salário de ${monthName(cycleKeyFor(data, t.occurred_on))}`]);
  } else if (t.kind === "expense") {
    rows.push(["Saiu da conta", dateBR(t.occurred_on)]);
  }

  return (
    <div>
      <div className="flex items-center gap-3 pb-4">
        <CatIcon cat={c} kind={t.kind} size={48} />
        <div className="min-w-0">
          <div className="truncate text-[17px] font-bold">{t.description}</div>
          <Amount value={t.kind === "income" ? amount : -amount} signed={t.kind === "income"} className="text-[28px] font-bold tracking-tight" />
        </div>
      </div>
      <Facts rows={rows} />
      {t.notes && !String(t.notes).startsWith("goal:") && <div className="mt-3"><Note>{t.notes}</Note></div>}
      <div className="mt-5 grid grid-cols-2 gap-2">
        <button onClick={() => replaceTop({ t: "tx", id: t.id, edit: true })} className={cx(buttonClass("outline"), "rounded-full py-3 text-[15px]")}><Pencil size={16} /> Editar</button>
        {confirm
          ? <button onClick={async () => { await deleteRecord("transactions", t.id); toast("Lançamento excluído"); back(); }} className={cx(buttonClass("danger"), "rounded-full py-3 text-[15px]")}>Confirmar exclusão</button>
          : <button onClick={() => setConfirm(true)} className={cx(buttonClass("outline"), "rounded-full py-3 text-[15px] text-neg")}><Trash2 size={16} /> Excluir</button>}
      </div>
    </div>
  );
}

// ---------- carteira ----------

const MOVE_LABEL: Record<string, string> = { salario: "salário", receita: "receita", gasto: "gasto", fatura: "fatura paga", parcela: "parcela paga", reserva: "guardado na reserva" };

function WalletView() {
  const { wallet: w } = panel();
  return (
    <div>
      <Big label="Hoje, na conta" value={w.now} tone={w.now < 0 ? "neg" : undefined} />
      {!w.hasAccount ? (
        <p className="mb-4 text-[14px] text-muted">Você ainda não informou quanto tem na conta. Informe o saldo de hoje e o app passa a descontar sozinho cada gasto no Pix ou débito, cada conta paga e somar o salário quando cair.</p>
      ) : (
        <>
          <Panel className="divide-y divide-line overflow-hidden">
            <Row title="Saldo que você informou" subtitle={w.baseDate ? `em ${dateBR(w.baseDate)}` : undefined} right={<Amount value={w.base} className="font-bold" />} />
            {w.moves.map((m, i) => (
              <Row key={i} onClick={m.txId ? () => inspect({ t: "tx", id: m.txId! }) : undefined} chevron={!!m.txId}
                title={m.label} subtitle={`${ddmm(m.date)} · ${MOVE_LABEL[m.kind]}`}
                right={<Amount value={m.amount} signed className="font-semibold" />} />
            ))}
            <Row title={<span className="font-bold">Na carteira hoje</span>} right={<Amount value={w.now} className="text-[16px] font-bold" />} />
          </Panel>
          {w.moves.length === 0 && <p className="mt-2 px-1 text-[13px] text-muted">Nada entrou ou saiu desde o saldo informado.</p>}
          <p className="mt-3 px-1 text-[13px] text-muted">Compras no crédito não saem da conta agora: saem quando a fatura é paga.</p>
        </>
      )}
      <button onClick={() => inspect({ t: "balance" })} className={cx(buttonClass("primary"), "mt-4 w-full rounded-full py-3 text-[15px] font-bold")}>{w.hasAccount ? "Conferir com o banco e ajustar" : "Informar saldo de hoje"}</button>
      {w.reserve.length > 0 && (
        <>
          <H>Guardado (fica fora da carteira)</H>
          <Panel className="divide-y divide-line overflow-hidden">
            {w.reserve.map((r) => <Row key={r.id} title={r.name} subtitle={r.lastResort ? "só em último caso" : "reserva de emergência"} right={<Amount value={r.value} className="font-semibold" />} />)}
          </Panel>
        </>
      )}
    </div>
  );
}

function BalanceForm() {
  const { wallet: w } = panel();
  const initial = w.accounts.length ? w.accounts : [{ id: "", name: "Conta corrente", value: 0 }];
  const [vals, setVals] = useState<Record<string, string>>(() => Object.fromEntries(initial.map((a) => [a.id || "new", w.accounts.length === 1 ? fmt(w.now) : fmt(a.value)])));
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const save = () => start(async () => {
    const out = initial.map((a) => ({ id: a.id || undefined, name: a.name, value: parseBRNumber(vals[a.id || "new"] ?? "") }));
    if (out.some((o) => o.value === "")) { setError("Informe o valor."); return; }
    await setWalletBalance(out.map((o) => ({ ...o, value: Number(o.value) })));
    toast("Saldo atualizado");
    back();
  });
  return (
    <div className="space-y-4">
      <p className="text-[14px] text-muted">Abra o app do banco e digite o saldo de agora. Daqui em diante o app desconta e soma sozinho a partir desse valor.</p>
      {initial.map((a) => (
        <label key={a.id || "new"} className="block">
          <span className="mb-1 block text-[13px] font-semibold text-muted">{a.name}</span>
          <span className="relative block">
            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint">R$</span>
            <input id={`bal-${a.id || "new"}`} className="input num pl-10 text-[20px] font-bold" inputMode="decimal" value={vals[a.id || "new"]} onChange={(e) => setVals({ ...vals, [a.id || "new"]: e.target.value })} />
          </span>
        </label>
      ))}
      {error && <p className="text-sm text-neg">{error}</p>}
      <button onClick={save} disabled={pending} className={cx(buttonClass("primary"), "w-full rounded-full py-3 text-[15px] font-bold")}>{pending ? "Salvando…" : "Salvar saldo"}</button>
    </div>
  );
}

// ---------- livre, contas, gastos, reserva, receitas ----------

export function cycleParts(c: Cycle) {
  // Dinheiro que já estava na conta entra como receita; se falta na conta, conta como gasto
  const carried = Math.max(0, c.carried ?? 0);
  const gap = Math.max(0, -(c.carried ?? 0));
  const income = c.salary + c.extraIncome - c.incoming + carried;
  const paid = c.paidTotal;
  const due = Math.max(0, c.billsTotal - c.paidTotal);
  const res = Math.max(c.reserve, c.saved);
  return { income, paid, due, res, spent: c.spentOutsideCard + gap, free: c.free, carried, gap };
}

function FreeView({ cycleKey }: { cycleKey: string }) {
  const p = panel();
  const c = p.cycleOf(cycleKey);
  const k = cycleParts(c);
  const room = p.rooms[0];
  return (
    <div>
      <Big label={`Livre até ${ddmm(dayBefore(c.end))}`} value={c.free} tone={c.free < 0 ? "neg" : "mark"} />
      <Legend items={[
        { cls: "bg-transparent border border-line", label: `Salário${c.extraIncome - c.incoming > 0 ? " e receitas" : ""}`, value: c.salary + c.extraIncome - c.incoming, onClick: () => inspect({ t: "income", cycleKey }) },
        ...(k.carried > 0 ? [{ cls: "bg-transparent border border-line", label: "+ Já estava na conta", value: k.carried, onClick: () => inspect({ t: "wallet" }) }] : []),
        { cls: "seg-paid", label: "− Contas já pagas", value: k.paid, onClick: () => inspect({ t: "bills", cycleKey }) },
        { cls: "seg-due", label: "− Contas a pagar", value: k.due, onClick: () => inspect({ t: "bills", cycleKey }) },
        { cls: "seg-res", label: "− Reserva e metas", value: k.res, onClick: () => inspect({ t: "reserve", cycleKey }) },
        { cls: "seg-spent", label: "− Gasto no Pix, débito e dinheiro", value: c.spentOutsideCard, onClick: () => inspect({ t: "spent", cycleKey }) },
        ...(k.gap > 0 ? [{ cls: "seg-spent", label: "− Falta na conta", value: k.gap, onClick: () => inspect({ t: "wallet" }) }] : []),
        { cls: c.free < 0 ? "seg-over" : "seg-free", label: "= Livre", value: c.free, strong: true },
      ]} />
      {c.carried !== undefined && p.wallet.baseDate && (
        <p className="mt-3 text-[13.5px] leading-relaxed text-muted">
          Conferido com o saldo da conta informado em {ddmm(p.wallet.baseDate)}: hoje há <b className="num text-fg">{brl(p.wallet.now)}</b> na conta.
          {" "}Só com o salário de {monthName(c.key)} sobraria <b className="num text-fg">{brl(c.salaryFree ?? 0)}</b>
          {k.carried > 0 ? "; o resto vem do que você já tinha antes do salário." : "; a conta tem menos do que o esperado, então pode haver algum gasto no Pix ou débito ainda não lançado."}
        </p>
      )}
      {c.incoming > 0 && (
        <p className="mt-2 text-[13.5px] text-muted">A receber, fora do livre até cair: {c.extraIncomeItems.filter((i) => i.date > p.today).map((i) => `${i.description} (${brl(i.amount)} em ${ddmm(i.date)})`).join(", ")}.</p>
      )}
      {c.perDay >= 1 && <p className="mt-3 text-[14px] text-muted">Dá cerca de <b className="text-fg">{brl(c.perDay)}</b> por dia até o próximo salário ({c.remainingDays} {c.remainingDays === 1 ? "dia" : "dias"}).</p>}
      {room && !room.sameCycle && (
        <button onClick={() => inspect({ t: "card-room", cardId: room.card.id })} className="mt-4 w-full rounded-2xl bg-surface-2 px-4 py-3 text-left text-[14px] text-muted tap">
          <CreditCard size={15} className="mr-1 inline" /> Compras no cartão ficam fora dessa conta: entram na fatura de {ddmm(room.statement.dueDate)} e saem do salário de {monthName(room.cycle.key)}. <b className="text-fg">Ver quanto cabe no cartão →</b>
        </button>
      )}
    </div>
  );
}

function BillsList({ cycleKey }: { cycleKey: string }) {
  const p = panel();
  const c = p.cycleOf(cycleKey);
  const due = c.bills.filter((b) => !b.paid);
  const paid = c.bills.filter((b) => b.paid);
  return (
    <div>
      <Big label={`Total de contas · salário de ${monthName(cycleKey)}`} value={c.billsTotal} sub={<><span className="chip">{brl(c.paidTotal)} pagas</span><span className="chip chip-mark">{brl(c.billsTotal - c.paidTotal)} a pagar</span></>} />
      {due.length > 0 && <><H>A pagar</H><Panel className="divide-y divide-line overflow-hidden">{due.map((b) => <BillRow key={b.id} b={b} cycleKey={cycleKey} today={p.today} />)}</Panel></>}
      {paid.length > 0 && <><H>Pagas</H><Panel className="divide-y divide-line overflow-hidden">{paid.map((b) => <BillRow key={b.id} b={b} cycleKey={cycleKey} today={p.today} />)}</Panel></>}
      {c.bills.length === 0 && <p className="text-muted">Nenhuma conta neste salário.</p>}
    </div>
  );
}

function TxList({ list }: { list: ReturnType<typeof cashSpentInCycle> }) {
  const { catById } = panel();
  return (
    <Panel className="divide-y divide-line overflow-hidden">
      {list.map((t) => (
        <Row key={t.id} onClick={() => inspect({ t: "tx", id: t.id })} chevron left={<CatIcon cat={t.category_id ? catById.get(t.category_id) : null} kind={t.kind} size={36} />}
          title={t.description} subtitle={ddmm(t.occurred_on)} right={<Amount value={t.kind === "income" ? num(t.amount) : -num(t.amount)} signed={t.kind === "income"} className="font-semibold" />} />
      ))}
    </Panel>
  );
}

function SpentList({ cycleKey }: { cycleKey: string }) {
  const p = panel();
  const c = p.cycleOf(cycleKey);
  const cash = cashSpentInCycle(p.data, c, p.today);
  const card = cardSpentInCycle(p.data, c, p.today);
  return (
    <div>
      <Big label="No Pix, débito e dinheiro" value={c.spentOutsideCard} />
      {cash.length ? <TxList list={cash} /> : <p className="text-[14px] text-muted">Nenhum gasto à vista neste salário.</p>}
      {card.length > 0 && (
        <>
          <H>No cartão (vai para a fatura)</H>
          <TxList list={card} />
        </>
      )}
    </div>
  );
}

function ReserveView({ cycleKey }: { cycleKey: string }) {
  const p = panel();
  const c = p.cycleOf(cycleKey);
  const [goal, setGoal] = useState<{ id: string; name: string } | null>(null);
  const goals = p.data.goals.filter((g) => g.status === "ativa");
  const savedFor = (id: string) => p.data.transactions.filter((t) => t.notes === `goal:${id}` && t.occurred_on >= c.savingStart && t.occurred_on < c.end).reduce((s, t) => s + num(t.amount), 0);
  const planned = (g: (typeof goals)[number]) => num(g.schedule?.[cycleKey] ?? g.monthly_contribution);
  return (
    <div>
      <Big label={`Planejado para o salário de ${monthName(cycleKey)}`} value={c.reserve} sub={<span className="chip chip-pos">{brl(c.saved)} já guardados</span>} />
      <Panel className="divide-y divide-line overflow-hidden">
        {goals.map((g) => {
          const left = Math.max(0, planned(g) - savedFor(g.id));
          return (
            <div key={g.id} className="flex items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <div className="truncate text-[15px] font-semibold">{g.name}</div>
                <div className="num text-[13px] text-muted">{brl(savedFor(g.id))} de {brl(planned(g))} neste salário · total {brl(num(g.current_amount))} de {brl(num(g.target_amount))}</div>
              </div>
              {cycleKey === p.cycle.key && left > 0 && <button onClick={() => setGoal({ id: g.id, name: g.name })} className={cx(buttonClass("primary", "sm"), "rounded-full px-4")}>Guardar</button>}
            </div>
          );
        })}
        {goals.length === 0 && <p className="px-4 py-4 text-[14px] text-muted">Nenhuma meta ativa.</p>}
      </Panel>
      <button onClick={() => { closeAll(); navigate("/metas"); }} className="mt-3 flex items-center gap-1 text-[14px] font-semibold text-muted hover:text-fg">Editar metas <ArrowRight size={14} /></button>
      <SavingSheet goal={goal} suggested={goal ? Math.max(0, planned(goals.find((g) => g.id === goal.id)!) - savedFor(goal.id)) : 0} onClose={() => setGoal(null)} />
    </div>
  );
}

function IncomeView({ cycleKey }: { cycleKey: string }) {
  const p = panel();
  const c = p.cycleOf(cycleKey);
  const extras = p.data.transactions.filter((t) => t.kind === "income" && t.occurred_on >= c.start && t.occurred_on < c.end);
  return (
    <div>
      <Big label={`Entra no salário de ${monthName(cycleKey)}`} value={c.salary + c.extraIncome - c.incoming + Math.max(0, c.carried ?? 0)} tone="pos" />
      {c.incoming > 0 && <p className="-mt-2 mb-4 text-[14px] text-muted">+ <b className="num text-fg">{brl(c.incoming)}</b> a receber. Entra no livre quando cair.</p>}
      <Panel className="divide-y divide-line overflow-hidden">
        {c.salarySources.map((s) => <Row key={s.id} title={s.name} subtitle={`cai dia ${s.pay_day ?? "—"} · ${dateBR(c.start)}`} right={<Amount value={num(s.net_amount)} className="font-semibold" />} />)}
        {(c.carried ?? 0) > 0 && <Row onClick={() => inspect({ t: "wallet" })} chevron title="Já estava na conta antes do salário" subtitle="calculado pelo saldo da conta" right={<Amount value={c.carried!} className="font-semibold" />} />}
      </Panel>
      {extras.length > 0 && <><H>Receitas extras</H><TxList list={extras} /></>}
      {p.data.incomes.some((i) => i.active && i.type === "beneficio") && <p className="mt-3 text-[13px] text-muted">O vale alimentação fica de fora: só serve para comida.</p>}
      <button onClick={() => { closeAll(); navigate("/renda"); }} className="mt-3 flex items-center gap-1 text-[14px] font-semibold text-muted hover:text-fg">Editar salário <ArrowRight size={14} /></button>
    </div>
  );
}

function CardRoomView({ cardId }: { cardId: string }) {
  const p = panel();
  const r = p.rooms.find((x) => x.card.id === cardId);
  if (!r) return null;
  const c = r.cycle;
  const thisBill = c.bills.find((b) => b.id === `card-${cardId}-${r.statement.closeKey}`)?.amount ?? 0;
  const k = cycleParts(c);
  return (
    <div>
      <Big label="Ainda cabe no cartão" value={r.room} tone={r.room < 0 ? "neg" : "mark"} />
      <p className="mb-4 text-[14px] leading-relaxed text-muted">
        Uma compra hoje entra na fatura que fecha em <b className="text-fg">{ddmm(r.statement.closeDate)}</b> e vence em <b className="text-fg">{ddmm(r.statement.dueDate)}</b>.
        {r.sameCycle ? " Ela vence antes do próximo salário: sai do mesmo dinheiro do livre para gastar." : <> Quem paga é o salário de <b className="text-fg">{monthName(c.key)}</b>.</>}
      </p>
      <Legend items={[
        { cls: "bg-transparent border border-line", label: `Salário de ${monthName(c.key)}${c.extraIncome - c.incoming > 0 ? " e receitas" : ""}`, value: k.income, onClick: () => inspect({ t: "income", cycleKey: c.key }) },
        { cls: "seg-due", label: "− Outras contas desse salário", value: Math.max(0, c.billsTotal - thisBill), onClick: () => inspect({ t: "bills", cycleKey: c.key }) },
        { cls: "seg-res", label: "− Reserva planejada", value: k.res, onClick: () => inspect({ t: "reserve", cycleKey: c.key }) },
        ...(k.spent > 0 ? [{ cls: "seg-spent", label: "− Já gasto à vista", value: k.spent }] : []),
        { cls: "seg-paid", label: "− Esta fatura até agora", value: thisBill, onClick: () => inspect({ t: "statement", cardId, closeKey: r.statement.closeKey }) },
        { cls: c.free < 0 ? "seg-over" : "seg-free", label: "= Cabe ainda", value: c.free, strong: true },
      ]} />
      <p className="mt-3 text-[13px] text-muted">Limite livre no banco: <b className="num text-fg">{brl(r.limitLeft)}</b>{r.limitLeft < c.free ? " (é ele que limita agora)" : ""}. A fatura até agora já inclui as recorrências previstas (assinaturas, combustível…).</p>
    </div>
  );
}

function GroupView({ month, group }: { month: string; group: string }) {
  const p = panel();
  const cat = p.catById;
  const list = p.data.transactions.filter((t) => t.kind === "expense" && monthKey(t.occurred_on) === month && (t.category_id ? cat.get(t.category_id)?.group_name ?? "Outros" : "Outros") === group && t.occurred_on <= p.today)
    .filter((t) => !(t.category_id && cat.get(t.category_id)?.name === "Investimentos"));
  const total = list.reduce((s, t) => s + num(t.amount), 0);
  return (
    <div>
      <Big label={`${monthName(month)}`} value={total} />
      <TxList list={list} />
    </div>
  );
}

