import { useState } from "react";
import { brl, dateBR } from "@/lib/finance/format";
import { addMonthsKey, monthsBetweenKeys } from "@/lib/finance/dates";
import { num } from "@/lib/finance/types";
import { cx } from "@/components/ui";
import { panel } from "../panel";
import { useRoute } from "../router";
import { useStore } from "../store";
import { inspect } from "../ui-state";
import { Amount, Panel, Row, Ruler, Section, Switcher, ddmm } from "./common";
import { BillRow, cycleParts, dayBefore, monthYear } from "./inspector";

export function Contas() {
  useStore();
  const p = panel();
  const route = useRoute();
  const [key, setKey] = useState(route.params.mes ?? p.cycle.key);
  const c = p.cycleOf(key);
  const k = cycleParts(c);
  const offset = monthsBetweenKeys(p.cycle.key, key);
  const isFuture = offset > 0;
  const due = c.bills.filter((b) => !b.paid);
  const paid = c.bills.filter((b) => b.paid);
  const extras = p.data.transactions.filter((t) => t.kind === "income" && t.occurred_on >= c.start && t.occurred_on < c.end);
  const out = k.paid + k.due + k.res + k.spent;

  return (
    <div className="mx-auto max-w-2xl space-y-6 pt-1">
      <h1 className="text-[34px] font-bold leading-tight tracking-tight">Contas</h1>
      <Switcher label={monthYear(key, p.today)} sub={`salário de ${ddmm(c.start)} a ${ddmm(dayBefore(c.end))}${offset === 0 ? " · agora" : ""}`}
        onPrev={() => setKey(addMonthsKey(key, -1))} onNext={() => setKey(addMonthsKey(key, 1))} prevDisabled={offset <= -6} nextDisabled={offset >= 12} />

      <Panel className="p-5">
        <div className="grid grid-cols-3 gap-2">
          <button onClick={() => inspect({ t: "income", cycleKey: key })} className="tap -m-2 rounded-xl p-2 text-left">
            <span className="block text-[13px] font-semibold text-muted">Entra</span>
            <span className="num block text-[clamp(16px,4.6vw,22px)] font-bold text-pos">{brl(k.income)}</span>
          </button>
          <button onClick={() => inspect({ t: "bills", cycleKey: key })} className="tap -m-2 rounded-xl p-2 text-left">
            <span className="block text-[13px] font-semibold text-muted">Sai</span>
            <span className="num block text-[clamp(16px,4.6vw,22px)] font-bold">{brl(out)}</span>
          </button>
          <button onClick={() => inspect({ t: "free", cycleKey: key })} className="tap -m-2 rounded-xl p-2 text-left">
            <span className="block text-[13px] font-semibold text-muted">{isFuture ? "Sobra" : "Livre"}</span>
            <span className={cx("num block text-[clamp(16px,4.6vw,22px)] font-bold", c.free < 0 && "text-neg")}>{brl(c.free)}</span>
          </button>
        </div>
        <Ruler className="mt-4" total={k.income} height={14} segments={[
          { key: "paid", value: k.paid, cls: "seg-paid", label: "Contas pagas", onClick: () => inspect({ t: "bills", cycleKey: key }) },
          { key: "due", value: k.due, cls: "seg-due", label: "Contas a pagar", onClick: () => inspect({ t: "bills", cycleKey: key }) },
          { key: "res", value: k.res, cls: "seg-res", label: "Reserva", onClick: () => inspect({ t: "reserve", cycleKey: key }) },
          { key: "spent", value: k.spent, cls: "seg-spent", label: "Já gasto", onClick: () => inspect({ t: "spent", cycleKey: key }) },
          c.free >= 0 ? { key: "free", value: c.free, cls: "seg-free", label: "Livre" } : { key: "over", value: -c.free, cls: "seg-over", label: "Faltando" },
        ]} />
        {isFuture && <p className="mt-3 text-[12.5px] leading-relaxed text-muted">Previsão: contas que já se sabe que vêm (parcelas, consórcios, assinaturas, compras parceladas e agendadas) e a reserva planejada.</p>}
      </Panel>

      <Section title={isFuture ? "Previstas" : "A pagar"} aside={due.length > 0 ? <span className="num nowrap ml-auto text-[15px] font-bold">{brl(k.due)}</span> : undefined}>
        <Panel className="divide-y divide-line overflow-hidden">
          {due.length === 0 && <p className="px-4 py-4 text-[14px] text-muted">{c.bills.length ? "Tudo pago." : "Nenhuma conta neste salário."}</p>}
          {due.map((b) => <BillRow key={b.id} b={b} cycleKey={key} today={p.today} />)}
        </Panel>
      </Section>

      {paid.length > 0 && (
        <Section title="Pagas" aside={<span className="num nowrap ml-auto text-[15px] font-bold text-muted">{brl(k.paid)}</span>}>
          <Panel className="divide-y divide-line overflow-hidden">
            {paid.map((b) => <BillRow key={b.id} b={b} cycleKey={key} today={p.today} />)}
          </Panel>
        </Section>
      )}

      {c.reserveDetail.length > 0 && (
        <Section title="Guardar" aside={<span className="num nowrap ml-auto text-[15px] font-bold">{brl(k.res)}</span>}>
          <Panel className="divide-y divide-line overflow-hidden">
            {c.reserveDetail.map((g) => (
              <Row key={g.name} onClick={() => inspect({ t: "reserve", cycleKey: key })} chevron title={g.name}
                subtitle={key === p.cycle.key ? `${brl(c.saved)} já guardados` : "planejado"} right={<Amount value={g.amount} className="font-bold" />} />
            ))}
          </Panel>
        </Section>
      )}

      <Section title="Entra" aside={<span className="num nowrap ml-auto text-[15px] font-bold text-pos">{brl(k.income)}</span>}>
        <Panel className="divide-y divide-line overflow-hidden">
          {c.salarySources.map((s) => <Row key={s.id} title={s.name} subtitle={`${dateBR(c.start)}`} right={<Amount value={num(s.net_amount)} className="font-semibold" />} />)}
          {extras.map((t) => <Row key={t.id} onClick={() => inspect({ t: "tx", id: t.id })} chevron title={t.description} subtitle={`${dateBR(t.occurred_on)}${t.occurred_on > p.today ? " · a receber" : ""}`} right={<Amount value={num(t.amount)} signed className="font-semibold" />} />)}
        </Panel>
      </Section>
    </div>
  );
}
