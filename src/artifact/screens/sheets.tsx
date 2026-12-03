import { useEffect, useState, useTransition } from "react";
import { todayISO } from "@/lib/finance/dates";
import { brl } from "@/lib/finance/format";
import { parseBRNumber } from "@/components/forms";
import { buttonClass, cx } from "@/components/ui";
import { addSaving, reserveAccounts, isGuarantee } from "../bills-actions";
import { useStore } from "../store";
import { Sheet } from "./common";

const fmt = (n: number) => n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function SavingSheet({ goal, suggested, onClose }: { goal: { id: string; name: string } | null; suggested: number; onClose: () => void }) {
  useStore();
  const accounts = reserveAccounts();
  const defaultDest = accounts.find((a) => !isGuarantee(a))?.id ?? "new";
  const [dest, setDest] = useState<string>(defaultDest);
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(todayISO());
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  useEffect(() => { if (goal) { setAmount(suggested > 0 ? fmt(suggested) : ""); setDate(todayISO()); setError(null); setDest(defaultDest); } }, [goal, suggested, defaultDest]);
  if (!goal) return null;
  const isReserve = /reserva/i.test(goal.name);
  const save = () => start(async () => {
    const v = parseBRNumber(amount);
    if (!v || v <= 0) { setError("Informe quanto você guardou."); return; }
    await addSaving(goal.id, v, date, isReserve ? dest : undefined);
    onClose();
  });
  return (
    <Sheet open onClose={onClose} title={`Guardar em ${goal.name}`}>
      <div className="space-y-5">
        <label className="block text-center">
          <span className="sr-only">Valor</span>
          <span className="flex items-baseline justify-center gap-2">
            <span className="text-2xl font-medium text-faint">R$</span>
            <input autoFocus inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0,00"
              className="num w-48 bg-transparent text-center text-5xl font-semibold tracking-tight outline-none focus-visible:outline-none placeholder:text-line" />
          </span>
        </label>
        {suggested > 0 && <p className="text-center text-[13px] text-muted">Plano para este salário: {brl(suggested)}</p>}
        <label className="block">
          <span className="mb-1 block text-[13px] font-medium text-muted">Data</span>
          <input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
        {isReserve && (
          <label className="block">
            <span className="mb-1 block text-[13px] font-medium text-muted">Onde você guardou</span>
            <select className="input" value={dest} onChange={(e) => setDest(e.target.value)}>
              {accounts.map((a) => <option key={a.id} value={a.id}>{String(a.name)}{isGuarantee(a) ? " (só casos extremos)" : ""}</option>)}
              {!accounts.some((a) => !isGuarantee(a)) && <option value="new">Nova reserva com resgate 24h</option>}
            </select>
          </label>
        )}
        <p className="text-[12px] text-faint">O valor sai como aporte (não é gasto) e soma no saldo da meta{goal.name.toLowerCase().includes("reserva") ? " e da sua reserva de emergência" : ""}.</p>
        {error && <p className="text-sm text-neg">{error}</p>}
        <button onClick={save} disabled={pending} className={cx(buttonClass("primary"), "w-full rounded-full py-3 text-base")}>{pending ? "Salvando…" : "Guardar"}</button>
      </div>
    </Sheet>
  );
}
