import { useMemo, useState } from "react";
import { Search, X } from "lucide-react";
import { addMonthsKey, monthKey } from "@/lib/finance/dates";
import { brl, dateBR } from "@/lib/finance/format";
import { num, type Transaction } from "@/lib/finance/types";
import { cx } from "@/components/ui";
import { spendingByGroup } from "../model";
import { panel } from "../panel";
import { useRoute } from "../router";
import { useStore } from "../store";
import { inspect } from "../ui-state";
import { Amount, CatIcon, Panel, Row, Switcher, groupHue } from "./common";
import { monthYear } from "./inspector";

const DOW_FULL = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
type Filter = "todos" | "saidas" | "entradas" | "cartao" | "avista";
const FILTERS: [Filter, string][] = [["todos", "Tudo"], ["saidas", "Gastos"], ["cartao", "No cartão"], ["avista", "Pix e débito"], ["entradas", "Entradas"]];

export function Lancamentos() {
  useStore();
  const p = panel();
  const { data, today, catById, cardById } = p;
  const route = useRoute();
  const [month, setMonth] = useState(route.params.mes ?? monthKey(today));
  const [filter, setFilter] = useState<Filter>("todos");
  const [group, setGroup] = useState<string | null>(null);
  const [q, setQ] = useState("");

  const spend = useMemo(() => spendingByGroup(data, month), [data, month]);
  const groupOf = (t: Transaction) => (t.category_id ? catById.get(t.category_id)?.group_name : null) ?? "Outros";
  const query = q.trim().toLowerCase();

  const rows = data.transactions.filter((t) => {
    if (query ? !t.description.toLowerCase().includes(query) && !String(t.notes ?? "").toLowerCase().includes(query) : monthKey(t.occurred_on) !== month) return false;
    if (filter === "saidas" && t.kind !== "expense") return false;
    if (filter === "entradas" && t.kind !== "income") return false;
    if (filter === "cartao" && !(t.kind === "expense" && t.payment_method === "credito")) return false;
    if (filter === "avista" && !(t.kind !== "income" && t.payment_method !== "credito")) return false;
    if (group && (t.kind !== "expense" || groupOf(t) !== group)) return false;
    return true;
  });
  const groups = new Map<string, Transaction[]>();
  rows.forEach((t) => groups.set(t.occurred_on, [...(groups.get(t.occurred_on) ?? []), t]));
  const out = rows.filter((t) => t.kind === "expense").reduce((s, t) => s + num(t.amount), 0);

  return (
    <div className="mx-auto max-w-2xl space-y-5 pt-1">
      <h1 className="text-[34px] font-bold leading-tight tracking-tight">Extrato</h1>

      <label className="relative block">
        <Search size={18} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-faint" />
        <input id="busca" className="input pl-10 pr-10" placeholder="Buscar em todos os meses" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar lançamentos" />
        {q && <button onClick={() => setQ("")} className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full text-muted" aria-label="Limpar busca"><X size={16} /></button>}
      </label>

      {!query && <Switcher label={monthYear(month, today)} onPrev={() => { setMonth(addMonthsKey(month, -1)); setGroup(null); }} onNext={() => { setMonth(addMonthsKey(month, 1)); setGroup(null); }} />}

      {!query && spend.total > 0 && (
        <Panel className="p-4">
          <div className="flex items-baseline justify-between">
            <span className="text-[14px] font-semibold text-muted">Para onde foi o dinheiro</span>
            <span className="num nowrap text-[17px] font-bold">{brl(spend.total)}</span>
          </div>
          <div className="mt-3 flex h-3.5 w-full gap-[2px] overflow-hidden rounded-full">
            {spend.groups.map((g) => (
              <button key={g.group} onClick={() => setGroup(group === g.group ? null : g.group)} aria-label={`${g.group}: ${brl(g.total)}`}
                className={cx("h-full first:rounded-l-full last:rounded-r-full transition-opacity", group && group !== g.group && "opacity-30")}
                style={{ width: `${(g.total / spend.total) * 100}%`, minWidth: 4, background: groupHue(g.group) }} />
            ))}
          </div>
          <div className="mt-3 grid grid-cols-1 gap-x-6 gap-y-0.5 min-[480px]:grid-cols-2">
            {spend.groups.map((g) => (
              <button key={g.group} onClick={() => setGroup(group === g.group ? null : g.group)} aria-pressed={group === g.group}
                className={cx("tap -mx-1.5 flex items-center gap-2 rounded-lg px-1.5 py-1.5 text-left", group && group !== g.group && "opacity-40")}>
                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: groupHue(g.group) }} />
                <span className="min-w-0 flex-1 truncate text-[13.5px]">{g.group}</span>
                <span className="num nowrap text-[13.5px] font-semibold">{brl(g.total)}</span>
              </button>
            ))}
          </div>
          <p className="mt-2 text-[12px] text-muted">Compras no cartão contam no dia da compra. Aportes na reserva e pagamentos de fatura ficam de fora. Toque num grupo para filtrar.</p>
        </Panel>
      )}

      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 lg:mx-0 lg:flex-wrap lg:px-0">
        {FILTERS.map(([k, l]) => <button key={k} aria-pressed={filter === k} onClick={() => setFilter(k)} className="seg-btn shrink-0">{l}</button>)}
        {group && <button aria-pressed onClick={() => setGroup(null)} className="seg-btn flex shrink-0 items-center gap-1">{group} <X size={14} /></button>}
      </div>

      {rows.length > 0 && (filter !== "todos" || group || query) && (
        <p className="px-1 text-[13px] text-muted">{rows.length} {rows.length === 1 ? "lançamento" : "lançamentos"}{out > 0 && <> · <span className="num font-semibold text-fg">{brl(out)}</span> em gastos</>}</p>
      )}
      {rows.length === 0 && <Panel className="p-6 text-center text-[14px] text-muted">{query ? "Nada encontrado." : "Nenhum lançamento aqui. Toque em + para registrar."}</Panel>}

      {[...groups.entries()].map(([date, list]) => {
        const [y, m, d] = date.split("-").map(Number);
        const dow = DOW_FULL[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
        return (
          <section key={date} className="space-y-2">
            <div className="flex justify-between px-1 text-[13px] text-muted">
              <span><span className="font-bold text-fg">{dow}</span>, {query ? dateBR(date) : dateBR(date).slice(0, 5)}{date > today && " · agendado"}</span>
            </div>
            <Panel className="divide-y divide-line overflow-hidden">
              {list.map((t) => {
                const c = t.category_id ? catById.get(t.category_id) : null;
                const sub = [
                  c?.name ?? (t.kind === "income" ? "Receita" : t.kind === "card_payment" ? "Fatura paga" : "Sem categoria"),
                  t.kind === "expense" && t.payment_method === "credito" ? (t.card_id ? `cartão${data.cards.length > 1 ? ` ${cardById.get(t.card_id)?.name ?? ""}` : ""}` : "cartão") : null,
                  t.installments > 1 ? `${t.installments}x` : null,
                  t.recurrence === "mensal" ? "todo mês" : null,
                ].filter(Boolean).join(" · ");
                return <Row key={t.id} onClick={() => inspect({ t: "tx", id: t.id })} left={<CatIcon cat={c} kind={t.kind} />} title={t.description} subtitle={sub}
                  right={<Amount value={t.kind === "income" ? num(t.amount) : -num(t.amount)} signed={t.kind === "income"} className={cx("text-[15px] font-bold", t.kind === "card_payment" && "text-muted")} />} />;
              })}
            </Panel>
          </section>
        );
      })}
    </div>
  );
}
