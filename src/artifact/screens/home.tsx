import { ArrowRight, CircleCheck, CreditCard, Settings, Wallet as WalletIcon } from "lucide-react";
import { brl } from "@/lib/finance/format";
import { addMonthsKey } from "@/lib/finance/dates";
import { num } from "@/lib/finance/types";
import { cx } from "@/components/ui";
import { panel } from "../panel";
import { navigate } from "../router";
import { useStore } from "../store";
import { inspect } from "../ui-state";
import { Amount, CatIcon, Legend, Panel, Row, Ruler, Section, ddmm, monthName } from "./common";
import { BillRow, cycleParts, dayBefore } from "./inspector";

export function Home() {
  useStore();
  const p = panel();
  const { data, a, today, cycle, upcoming, wallet, rooms } = p;
  const name = data.profile?.full_name?.split(" ")[0];

  if (!a.snapshot.dataQuality.hasIncome) {
    return (
      <div className="space-y-5 pt-2">
        <h1 className="text-[34px] font-bold leading-tight tracking-tight">Olá{name ? `, ${name}` : ""}</h1>
        <Panel className="space-y-4 p-5">
          <p className="text-[16px]">Dois passos e o painel já mostra quanto você pode gastar:</p>
          <button onClick={() => navigate("/renda")} className="flex w-full items-center justify-between rounded-2xl bg-surface-2 px-4 py-3 text-left font-semibold tap">1. Cadastrar o salário <ArrowRight size={18} /></button>
          <button onClick={() => inspect({ t: "balance" })} className="flex w-full items-center justify-between rounded-2xl bg-surface-2 px-4 py-3 text-left font-semibold tap">2. Informar o saldo da conta <ArrowRight size={18} /></button>
        </Panel>
      </div>
    );
  }

  const k = cycleParts(cycle);
  const last = dayBefore(cycle.end);
  const toCome = cycle.extraIncomeItems.filter((i) => i.date > p.today);
  const unpaid = cycle.bills.filter((b) => !b.paid);
  const paid = cycle.bills.filter((b) => b.paid);
  const months = Array.from({ length: 6 }, (_, i) => p.cycleOf(addMonthsKey(cycle.key, i)));
  const recent = data.transactions.filter((t) => t.occurred_on <= today).slice(0, 5);
  const room = rooms[0];
  const maxIncome = Math.max(...months.map((m) => cycleParts(m).income), 1);

  return (
    <div className="space-y-7 pt-1 lg:grid lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] lg:items-start lg:gap-8 lg:space-y-0">
      <div className="space-y-6">
        <header className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[14px] font-semibold text-muted">{name ? `Olá, ${name}` : "Olá"}</p>
            <h1 className="text-[34px] font-bold capitalize leading-[1.05] tracking-tight">{monthName(cycle.key)}</h1>
            <p className="mt-1 text-[14px] text-muted">{upcoming ? `O salário de ${monthName(cycle.key)} cai em ${ddmm(cycle.start)}` : `Salário de ${ddmm(cycle.start)} · próximo em ${ddmm(cycle.end)}`}</p>
          </div>
          <button onClick={() => navigate("/ajustes")} className="flex h-11 w-11 items-center justify-center rounded-full border border-line text-muted hover:text-fg lg:hidden" aria-label="Ajustes"><Settings size={20} /></button>
        </header>

        {/* Régua do salário */}
        <Panel className="p-5">
          <div className="flex items-baseline justify-between gap-3">
            <p className="text-[14px] font-semibold text-muted">Livre para gastar até {ddmm(last)}</p>
            <button onClick={() => inspect({ t: "income", cycleKey: cycle.key })} className="num nowrap text-[13px] text-muted hover:text-fg">de {brl(k.income)}</button>
          </div>
          <button onClick={() => inspect({ t: "free", cycleKey: cycle.key })} className="mt-2 block text-left" aria-label="Ver como o livre é calculado">
            <span className={cycle.free >= 0 ? "slab" : "slab-neg"}><span className="num nowrap text-[clamp(40px,11vw,54px)] font-bold leading-none tracking-tight">{brl(cycle.free)}</span></span>
          </button>
          <p className="mt-3 text-[14px] text-muted">
            {cycle.free > 0 && cycle.perDay >= 1
              ? <>≈ <b className="num text-fg">{brl(cycle.perDay)}</b> por dia nos próximos {cycle.remainingDays} dias, no Pix, débito ou dinheiro.</>
              : cycle.free >= 0 && toCome.length > 0
                ? "Por enquanto é só isso na conta, até o dinheiro a receber cair."
                : cycle.free > 0 ? "Quase nada livre até o próximo salário." : "As contas deste salário já usam tudo. Toque no valor para ver o que pesa."}
          </p>
          {toCome.length > 0 && (
            <button onClick={() => inspect({ t: "income", cycleKey: cycle.key })} className="tap mt-3 flex w-full items-center justify-between gap-3 rounded-2xl bg-surface-2 px-4 py-2.5 text-left text-[14px]">
              <span className="min-w-0"><span className="font-semibold">A receber</span><span className="text-muted"> · {toCome.map((i) => `${i.description.replace(/\s*[—(].*$/, "")} em ${ddmm(i.date)}`).join(", ")} · entra no livre quando cair</span></span>
              <span className="num nowrap font-bold text-pos">+{brl(cycle.incoming)}</span>
            </button>
          )}
          <Ruler className="mt-5" total={k.income} height={16} segments={[
            { key: "paid", value: k.paid, cls: "seg-paid", label: "Contas pagas", onClick: () => inspect({ t: "bills", cycleKey: cycle.key }) },
            { key: "due", value: k.due, cls: "seg-due", label: "Contas a pagar", onClick: () => inspect({ t: "bills", cycleKey: cycle.key }) },
            { key: "res", value: k.res, cls: "seg-res", label: "Reserva", onClick: () => inspect({ t: "reserve", cycleKey: cycle.key }) },
            { key: "spent", value: k.spent, cls: "seg-spent", label: "Já gasto", onClick: () => inspect({ t: "spent", cycleKey: cycle.key }) },
            cycle.free >= 0
              ? { key: "free", value: cycle.free, cls: "seg-free", label: "Livre", onClick: () => inspect({ t: "free", cycleKey: cycle.key }) }
              : { key: "over", value: -cycle.free, cls: "seg-over", label: "Faltando", onClick: () => inspect({ t: "free", cycleKey: cycle.key }) },
          ]} />
          <div className="mt-3">
            <Legend items={[
              { cls: "seg-paid", label: "Contas pagas", value: k.paid, onClick: () => inspect({ t: "bills", cycleKey: cycle.key }) },
              { cls: "seg-due", label: "Contas a pagar", value: k.due, onClick: () => inspect({ t: "bills", cycleKey: cycle.key }) },
              { cls: "seg-res", label: "Reserva e metas", value: k.res, onClick: () => inspect({ t: "reserve", cycleKey: cycle.key }) },
              ...(k.spent > 0 ? [{ cls: "seg-spent", label: "Já gasto à vista", value: k.spent, onClick: () => inspect({ t: "spent", cycleKey: cycle.key }) }] : []),
            ]} />
          </div>
        </Panel>

        <div className="grid grid-cols-2 gap-3">
          {room ? (
            <Panel onClick={() => inspect({ t: "card-room", cardId: room.card.id })} className="p-4" label="Quanto cabe no cartão">
              <span className="flex items-center gap-1.5 text-[13px] font-semibold text-muted"><CreditCard size={15} /> No cartão</span>
              <span className={cx("num mt-1 block text-[24px] font-bold leading-tight tracking-tight", room.room < 0 && "text-neg")}>{brl(room.room)}</span>
              <span className="mt-0.5 block text-[12.5px] leading-snug text-muted">{room.room >= 0 ? "ainda cabe" : "passou"} até fechar em {ddmm(room.statement.closeDate)}</span>
            </Panel>
          ) : (
            <Panel onClick={() => navigate("/cartoes-cad")} className="p-4">
              <span className="flex items-center gap-1.5 text-[13px] font-semibold text-muted"><CreditCard size={15} /> Cartão</span>
              <span className="mt-1 block text-[15px] font-semibold">Cadastrar cartão</span>
            </Panel>
          )}
          <Panel onClick={() => inspect({ t: "wallet" })} className="p-4" label="Quanto há na carteira">
            <span className="flex items-center gap-1.5 text-[13px] font-semibold text-muted"><WalletIcon size={15} /> Na carteira</span>
            {wallet.hasAccount
              ? <>
                <span className={cx("num mt-1 block text-[24px] font-bold leading-tight tracking-tight", wallet.now < 0 && "text-neg")}>{brl(wallet.now)}</span>
                <span className="mt-0.5 block text-[12.5px] leading-snug text-muted">hoje{wallet.reserveTotal > 0 ? ` · ${brl(wallet.reserveTotal)} guardados` : ""}</span>
              </>
              : <span className="mt-1 block text-[15px] font-semibold">Informar saldo</span>}
          </Panel>
        </div>

        <Section title={`A pagar até ${ddmm(last)}`} aside={unpaid.length > 0 ? <span className="num nowrap ml-auto text-[15px] font-bold">{brl(k.due)}</span> : undefined}>
          <Panel className="divide-y divide-line overflow-hidden">
            {unpaid.length === 0 && (
              <div className="flex items-center gap-3 px-4 py-4">
                <CircleCheck size={22} className="shrink-0 text-pos" />
                <span className="text-[15px] font-semibold">Tudo pago neste salário</span>
              </div>
            )}
            {unpaid.map((b) => <BillRow key={b.id} b={b} cycleKey={cycle.key} today={today} />)}
            <Row onClick={() => navigate(`/contas?mes=${cycle.key}`)} chevron title={<span className="text-[14px] font-semibold text-muted">{paid.length > 0 ? `${paid.length} ${paid.length === 1 ? "conta paga" : "contas pagas"} · ${brl(k.paid)}` : "Ver todas as contas"}</span>} />
          </Panel>
        </Section>
      </div>

      <div className="space-y-6">
        <Section title="Próximos meses" action={{ label: "Detalhar", href: "/contas" }}>
          <Panel className="divide-y divide-line overflow-hidden">
            {months.map((m) => {
              const mk = cycleParts(m);
              const income = mk.income;
              return (
                <button key={m.key} onClick={() => navigate(`/contas?mes=${m.key}`)} className="tap block w-full px-4 py-3 text-left">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="text-[15px] font-bold capitalize">{monthName(m.key)}{m.key === cycle.key && <span className="ml-2 text-[12px] font-semibold normal-case text-muted">agora</span>}</span>
                    <span className="text-[13px] text-muted">sobra <b className={cx("num nowrap text-[15px]", m.free < 0 ? "text-neg" : "text-fg")}>{brl(m.free)}</b></span>
                  </div>
                  <div className="mt-2" style={{ width: `${Math.max(30, (income / maxIncome) * 100)}%` }}>
                    <Ruler total={income} height={10} segments={[
                      { key: "b", value: mk.paid + mk.due, cls: "seg-due", label: "Contas" },
                      { key: "r", value: mk.res, cls: "seg-res", label: "Reserva" },
                      { key: "s", value: mk.spent, cls: "seg-spent", label: "Gasto" },
                      m.free >= 0 ? { key: "f", value: m.free, cls: "seg-free", label: "Sobra" } : { key: "o", value: -m.free, cls: "seg-over", label: "Falta" },
                    ]} />
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-x-3 text-[12.5px] text-muted">
                    <span className="num nowrap">contas {brl(mk.paid + mk.due)}</span>
                    {mk.res > 0 && <span className="num nowrap">guardar {brl(mk.res)}</span>}
                    <span className="num nowrap">entra {brl(income)}</span>
                    {m.incoming > 0 && <span className="num nowrap">a receber {brl(m.incoming)}</span>}
                  </div>
                </button>
              );
            })}
          </Panel>
          <p className="px-1 text-[12.5px] leading-relaxed text-muted">Já conta parcelas, consórcios, faturas com as assinaturas e a reserva planejada. O que você ainda gastar no dia a dia sai do que sobra.</p>
        </Section>

        <Section title="Últimos lançamentos" action={{ label: "Extrato", href: "/extrato" }}>
          <Panel className="divide-y divide-line overflow-hidden">
            {recent.length === 0 && <p className="p-4 text-[14px] text-muted">Nada lançado ainda. Use o botão + para registrar.</p>}
            {recent.map((t) => {
              const c = t.category_id ? p.catById.get(t.category_id) : null;
              const card = t.payment_method === "credito" && t.card_id ? "cartão" : null;
              return <Row key={t.id} onClick={() => inspect({ t: "tx", id: t.id })} left={<CatIcon cat={c} kind={t.kind} />} title={t.description}
                subtitle={[ddmm(t.occurred_on), c?.name ?? (t.kind === "income" ? "Receita" : t.kind === "card_payment" ? "Fatura paga" : null), card].filter(Boolean).join(" · ")}
                right={<Amount value={t.kind === "income" ? num(t.amount) : -num(t.amount)} signed={t.kind === "income"} className={cx("text-[15px] font-bold", t.kind === "card_payment" && "text-muted")} />} />;
            })}
          </Panel>
        </Section>
      </div>
    </div>
  );
}
