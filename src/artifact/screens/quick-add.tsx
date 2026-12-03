import { useMemo, useState, useTransition } from "react";
import { todayISO } from "@/lib/finance/dates";
import { splitInstallments, statementDates, statementKeyForPurchase } from "@/lib/finance/cards";
import { brl } from "@/lib/finance/format";
import { num, round2 } from "@/lib/finance/types";
import { EntityForm, parseBRNumber } from "@/components/forms";
import { transactionFields } from "@/components/transactions";
import { buttonClass, cx } from "@/components/ui";
import { saveRecord } from "../actions-shim";
import { cycleKeyFor } from "../cycle";
import { panel } from "../panel";
import { useStore } from "../store";
import { closeAdd, toast, useUi } from "../ui-state";
import { CatIcon, Sheet, ddmm, monthName } from "./common";
import { dayBefore } from "./inspector";

type Method = "pix" | "debito" | "credito" | "dinheiro";
const METHODS: [Method, string][] = [["pix", "Pix"], ["debito", "Débito"], ["credito", "Crédito"], ["dinheiro", "Dinheiro"]];

export function QuickAddMount() {
  const ui = useUi();
  if (!ui.adding) return null;
  return <QuickAdd preset={ui.adding} />;
}

function QuickAdd({ preset }: { preset: { kind?: "expense" | "income"; method?: string } }) {
  useStore();
  const p = panel();
  const { data, today } = p;
  const cards = data.cards;
  const lastExpense = data.transactions.find((t) => t.kind === "expense" && t.payment_method !== "transferencia");
  const [kind, setKind] = useState<"expense" | "income">(preset.kind ?? "expense");
  const [amount, setAmount] = useState("");
  const [desc, setDesc] = useState("");
  const [pickedCat, setCatId] = useState<string | null>(null);
  const [date, setDate] = useState(todayISO());
  const [method, setMethod] = useState<Method>((preset.method as Method) ?? ((lastExpense?.payment_method === "credito" && cards.length) ? "credito" : (["pix", "debito", "dinheiro"].includes(String(lastExpense?.payment_method)) ? lastExpense!.payment_method as Method : "pix")));
  const [cardId, setCardId] = useState<string>(lastExpense?.card_id ?? cards[0]?.id ?? "");
  const [inst, setInst] = useState(1);
  const [monthly, setMonthly] = useState(false);
  const [allCats, setAllCats] = useState(false);
  const [full, setFull] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const ordered = useMemo(() => {
    const count = new Map<string, number>();
    data.transactions.forEach((t) => t.category_id && count.set(t.category_id, (count.get(t.category_id) ?? 0) + 1));
    return [...data.categories].filter((c) => !(c.group_name === "Financeiro" && c.name === "Investimentos")).sort((a, b) => (count.get(b.id) ?? 0) - (count.get(a.id) ?? 0));
  }, [data]);
  // Mesma descrição de um gasto anterior: já sugere a categoria dele
  const guessCat = useMemo(() => {
    const d = desc.trim().toLowerCase();
    if (d.length < 2 || kind !== "expense") return null;
    return data.transactions.find((t) => t.kind === "expense" && t.category_id && t.description.trim().toLowerCase() === d)?.category_id ?? null;
  }, [desc, data, kind]);
  const catId = pickedCat ?? guessCat;
  const top = ordered.slice(0, 8);
  const shownCats = allCats ? ordered : catId && !top.some((c) => c.id === catId) ? [...top.slice(0, 7), ordered.find((c) => c.id === catId)!] : top;
  const cat = data.categories.find((c) => c.id === catId);

  // Sugestões: lançamentos anteriores com descrição parecida
  const suggestions = useMemo(() => {
    const s = desc.trim().toLowerCase();
    if (s.length < 2) return [];
    const seen = new Set<string>();
    return data.transactions.filter((t) => t.kind === kind && t.description.toLowerCase().includes(s) && !seen.has(t.description) && seen.add(t.description)).slice(0, 4);
  }, [desc, data, kind]);

  const value = parseBRNumber(amount) || 0;
  const isCredit = kind === "expense" && method === "credito" && !!cardId;

  // Prévia: quanto sobra depois deste lançamento
  const impact = useMemo(() => {
    if (value <= 0) return null;
    if (isCredit) {
      const card = cards.find((c) => c.id === cardId);
      if (!card) return null;
      const first = statementKeyForPurchase(date, card.closing_day);
      const due = statementDates(first, card.closing_day, card.due_day).dueDate;
      const ck = cycleKeyFor(data, due);
      const per = splitInstallments(value, inst)[0];
      const room = p.rooms.find((r) => r.card.id === card.id && r.statement.closeKey === first);
      const before = room ? room.room : p.cycleOf(ck).free;
      return { label: `Fatura de ${ddmm(due)} · salário de ${monthName(ck)}`, before, after: round2(before - per), extra: inst > 1 ? `${inst}× de ${brl(per)}: as outras ${inst - 1} parcelas entram nas faturas seguintes.` : null, what: room ? "Cabe no cartão" : "Sobra" };
    }
    const ck = cycleKeyFor(data, date);
    const c = p.cycleOf(ck);
    const sign = kind === "income" ? 1 : -1;
    const scheduled = kind === "expense" && date > today;
    // Receita com data futura no salário atual: só entra no livre quando cair
    const later = kind === "income" && date > today && ck === p.cycle.key;
    return { label: ck === p.cycle.key ? `Livre até ${ddmm(dayBefore(c.end))}` : `Salário de ${monthName(ck)}`, before: c.free, after: later ? c.free : round2(c.free + sign * value), extra: scheduled ? `Data futura: vira uma conta a pagar em ${ddmm(date)}.` : later ? `Fica como "a receber" e entra no livre em ${ddmm(date)}.` : null, what: "Livre" };
  }, [value, isCredit, cardId, date, inst, kind, p, cards, data, today]);

  const close = () => closeAdd();
  const save = () => {
    if (!value || value <= 0) { setError("Digite o valor."); return; }
    if (kind === "expense" && !catId) { setError("Escolha a categoria."); return; }
    start(async () => {
      const r = await saveRecord("transactions", {
        kind, description: desc.trim() || (kind === "income" ? "Receita extra" : cat?.name ?? "Despesa"),
        amount: value, category_id: kind === "expense" ? catId : null, occurred_on: date,
        payment_method: kind === "income" ? "pix" : method, card_id: isCredit ? cardId : null,
        installments: isCredit ? inst : 1, is_essential: cat?.essential_default ?? false, recurrence: kind === "expense" && monthly ? "mensal" : "nenhuma", notes: "",
      });
      if (r.ok) {
        toast(impact ? `Lançado. ${impact.what}: ${brl(impact.after)}` : "Lançado");
        close();
      } else setError(r.error + (r.fieldErrors ? " " + Object.values(r.fieldErrors).join(" ") : ""));
    });
  };

  const yesterday = dayBefore(todayISO());

  return (
    <Sheet open onClose={close} title={full ? "Novo lançamento" : kind === "expense" ? "Novo gasto" : "Nova entrada"}>
      {full ? (
        <EntityForm table="transactions" fields={transactionFields(data.categories, cards)}
          initial={{ kind, occurred_on: date, payment_method: method, card_id: cardId, recurrence: monthly ? "mensal" : "nenhuma", installments: inst, amount: value || "", category_id: catId ?? "", description: desc }}
          onDone={close} />
      ) : (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-1 rounded-full bg-surface-2 p-1 text-[14px] font-semibold">
            {(["expense", "income"] as const).map((k) => (
              <button key={k} onClick={() => setKind(k)} className={cx("rounded-full py-2 transition", kind === k ? "bg-surface text-fg shadow-sm" : "text-muted")}>
                {k === "expense" ? "Gasto" : "Entrada extra"}
              </button>
            ))}
          </div>

          <label className="block text-center">
            <span className="sr-only">Valor</span>
            <span className="flex items-baseline justify-center gap-2">
              <span className="text-2xl font-semibold text-faint">R$</span>
              <input id="qa-amount" autoFocus inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0,00"
                style={{ width: `${Math.min(11, Math.max(3, (amount || "0,00").length)) + 0.4}ch`, maxWidth: "75%" }}
                className="num bg-transparent text-center text-[52px] font-bold tracking-tight outline-none placeholder:text-line focus-visible:outline-none" />
            </span>
          </label>

          <div className="relative">
            <input id="qa-desc" className="input" placeholder={kind === "income" ? "De onde veio (ex.: 13º, freela)" : "O que foi (ex.: mercado, Uber)"} value={desc} onChange={(e) => setDesc(e.target.value)} maxLength={120} aria-label="Descrição" />
            {suggestions.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {suggestions.map((t) => (
                  <button key={t.id} onClick={() => {
                    setDesc(t.description); if (t.category_id) setCatId(t.category_id);
                    if (t.kind === "expense" && ["pix", "debito", "credito", "dinheiro"].includes(t.payment_method)) setMethod(t.payment_method as Method);
                    if (t.card_id) setCardId(t.card_id);
                    if (!amount) setAmount(num(t.amount).toLocaleString("pt-BR", { minimumFractionDigits: 2 }));
                  }} className="chip tap py-1.5 text-[13px]">{t.description} · {brl(num(t.amount))}</button>
                ))}
              </div>
            )}
          </div>

          {kind === "expense" && (
            <div>
              <div className="mb-2 text-[13px] font-semibold text-muted">Categoria</div>
              <div className="grid grid-cols-4 gap-1.5">
                {shownCats.map((c) => (
                  <button key={c.id} onClick={() => setCatId(c.id)} aria-pressed={catId === c.id}
                    className={cx("flex flex-col items-center gap-1 rounded-2xl p-2 text-[11.5px] font-medium leading-tight transition", catId === c.id ? "bg-mark-soft text-fg ring-2 ring-[var(--fg)]" : "text-muted hover:bg-surface-2")}>
                    <CatIcon cat={c} size={36} />
                    <span className="line-clamp-2 text-center">{c.name}</span>
                  </button>
                ))}
              </div>
              {ordered.length > 8 && <button onClick={() => setAllCats(!allCats)} className="mt-1 text-[13px] font-semibold text-muted hover:text-fg">{allCats ? "Menos categorias" : `Todas as categorias (${ordered.length})`}</button>}
            </div>
          )}

          {kind === "expense" && (
            <div className="space-y-3">
              <div className="flex flex-wrap gap-2">
                {METHODS.filter(([m]) => m !== "credito" || cards.length > 0).map(([m, l]) => <button key={m} aria-pressed={method === m} onClick={() => setMethod(m)} className="seg-btn">{l}</button>)}
              </div>
              {method === "credito" && (
                <div className="grid grid-cols-2 gap-3">
                  {cards.length > 1 && (
                    <select id="qa-card" className="input col-span-2" value={cardId} onChange={(e) => setCardId(e.target.value)} aria-label="Cartão">
                      {cards.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                  )}
                  <label className="col-span-2 flex items-center justify-between gap-3">
                    <span className="text-[14px] font-semibold text-muted">Parcelas</span>
                    <select id="qa-inst" className="input w-40" value={inst} onChange={(e) => setInst(Number(e.target.value))}>
                      {Array.from({ length: 24 }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n === 1 ? "À vista" : `${n}x${value ? ` de ${brl(splitInstallments(value, n)[0])}` : ""}`}</option>)}
                    </select>
                  </label>
                </div>
              )}
              <label className="flex items-center gap-3 text-[14px] font-medium">
                <input id="qa-monthly" type="checkbox" checked={monthly} onChange={(e) => setMonthly(e.target.checked)} className="h-5 w-5 accent-[var(--fg)]" />
                Repete todo mês (assinatura, conta fixa)
              </label>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <button aria-pressed={date === todayISO()} onClick={() => setDate(todayISO())} className="seg-btn">Hoje</button>
            <button aria-pressed={date === yesterday} onClick={() => setDate(yesterday)} className="seg-btn">Ontem</button>
            <input id="qa-date" className="input w-auto flex-1 py-1.5" type="date" value={date} onChange={(e) => setDate(e.target.value || todayISO())} aria-label="Data" />
          </div>

          {impact && (
            <div className={cx("rounded-2xl px-4 py-3", impact.after < 0 ? "bg-[color-mix(in_srgb,var(--neg)_12%,transparent)]" : "bg-surface-2")}>
              <div className="text-[13px] font-semibold text-muted">{impact.label}</div>
              <div className="mt-0.5 flex flex-wrap items-baseline gap-x-2 text-[15px]">
                <span className="num nowrap text-muted line-through decoration-1">{brl(impact.before)}</span>
                <span aria-hidden>→</span>
                <span className={cx("num nowrap text-[19px] font-bold", impact.after < 0 && "text-neg")}>{brl(impact.after)}</span>
                {impact.after < 0 && <span className="text-[13px] font-semibold text-neg">passa do que dá</span>}
              </div>
              {impact.extra && <div className="mt-1 text-[12.5px] text-muted">{impact.extra}</div>}
            </div>
          )}

          {error && <p className="text-sm text-neg">{error}</p>}
          <button onClick={save} disabled={pending} className={cx(buttonClass("primary"), "w-full rounded-full py-3.5 text-[16px] font-bold")}>{pending ? "Salvando…" : "Lançar"}</button>
          <button onClick={() => setFull(true)} className="w-full text-center text-[13px] font-semibold text-muted hover:text-fg">Mais opções (observação, essencial, outra forma de pagamento)</button>
        </div>
      )}
    </Sheet>
  );
}

