import {
  ArrowDownLeft, Car, ChevronLeft, ChevronRight, CreditCard, Ellipsis, Gamepad2, House, Landmark, PiggyBank, Repeat, Shirt, UtensilsCrossed, X,
} from "lucide-react";
import { useEffect } from "react";
import type { Category, Transaction } from "@/lib/finance/types";
import { brl } from "@/lib/finance/format";
import { cx } from "@/components/ui";
import { navigate } from "../router";

const GROUP_STYLE: Record<string, { icon: typeof House; hue: string }> = {
  Moradia: { icon: House, hue: "var(--c-blue)" },
  "Alimentação": { icon: UtensilsCrossed, hue: "var(--c-amber)" },
  Transporte: { icon: Car, hue: "var(--c-teal)" },
  Pessoal: { icon: Shirt, hue: "var(--c-violet)" },
  Lazer: { icon: Gamepad2, hue: "var(--c-rose)" },
  Financeiro: { icon: Landmark, hue: "var(--c-slate)" },
  Assinaturas: { icon: Repeat, hue: "var(--c-violet)" },
};

export function categoryStyle(cat?: Category | null, kind?: Transaction["kind"]) {
  if (kind === "income") return { icon: ArrowDownLeft, hue: "var(--pos)" };
  if (kind === "card_payment") return { icon: CreditCard, hue: "var(--c-slate)" };
  if (cat?.group_name === "Financeiro" && cat.name === "Investimentos") return { icon: PiggyBank, hue: "var(--c-slate)" };
  return GROUP_STYLE[cat?.group_name ?? ""] ?? { icon: Ellipsis, hue: "var(--c-slate)" };
}

export const groupHue = (group: string) => GROUP_STYLE[group]?.hue ?? "var(--c-slate)";

export function CatIcon({ cat, kind, size = 40 }: { cat?: Category | null; kind?: Transaction["kind"]; size?: number }) {
  const { icon: Icon, hue } = categoryStyle(cat, kind);
  return (
    <span className="inline-flex shrink-0 items-center justify-center rounded-full"
      style={{ width: size, height: size, background: `color-mix(in srgb, ${hue} 14%, transparent)`, color: hue }}>
      <Icon size={Math.round(size * 0.45)} strokeWidth={2} />
    </span>
  );
}

export function Amount({ value, className, signed }: { value: number; className?: string; signed?: boolean }) {
  return <span className={cx("num nowrap", signed && value > 0 && "text-pos", className)}>{signed && value > 0 ? "+ " : ""}{brl(value)}</span>;
}

export function Section({ title, action, children, className, aside }: { title: React.ReactNode; action?: { label: string; href?: string; onClick?: () => void }; children: React.ReactNode; className?: string; aside?: React.ReactNode }) {
  return (
    <section className={cx("space-y-2.5", className)}>
      <div className="flex items-baseline justify-between gap-3 px-1">
        <h2 className="text-[17px] font-bold tracking-tight">{title}</h2>
        {aside}
        {action && <button onClick={action.onClick ?? (() => navigate(action.href!))} className="shrink-0 text-[14px] font-semibold text-muted hover:text-fg">{action.label}</button>}
      </div>
      {children}
    </section>
  );
}

export function Panel({ children, className, onClick, label }: { children: React.ReactNode; className?: string; onClick?: () => void; label?: string }) {
  const Tag = onClick ? "button" : "div";
  return <Tag onClick={onClick} aria-label={label} className={cx("panel block w-full text-left", onClick && "tap", className)}>{children}</Tag>;
}

export function Row({ left, title, subtitle, right, onClick, chevron, className }: {
  left?: React.ReactNode; title: React.ReactNode; subtitle?: React.ReactNode; right?: React.ReactNode; onClick?: () => void; chevron?: boolean; className?: string;
}) {
  const Tag = onClick ? "button" : "div";
  return (
    <Tag onClick={onClick} className={cx("flex w-full items-center gap-3 px-4 py-3 text-left", onClick && "tap", className)}>
      {left}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-semibold">{title}</span>
        {subtitle && <span className="block truncate text-[13px] text-muted">{subtitle}</span>}
      </span>
      {right}
      {chevron && <ChevronRight size={16} className="shrink-0 text-faint" />}
    </Tag>
  );
}

export function Switcher({ label, sub, onPrev, onNext, prevDisabled, nextDisabled }: { label: React.ReactNode; sub?: React.ReactNode; onPrev: () => void; onNext: () => void; prevDisabled?: boolean; nextDisabled?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <button onClick={onPrev} disabled={prevDisabled} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-line text-fg disabled:opacity-30" aria-label="Anterior"><ChevronLeft size={20} /></button>
      <div className="min-w-0 text-center">
        <div className="truncate text-[17px] font-bold first-letter:uppercase">{label}</div>
        {sub && <div className="truncate text-[13px] text-muted">{sub}</div>}
      </div>
      <button onClick={onNext} disabled={nextDisabled} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-line text-fg disabled:opacity-30" aria-label="Próximo"><ChevronRight size={20} /></button>
    </div>
  );
}

export function Sheet({ open, onClose, onBack, title, children }: { open: boolean; onClose: () => void; onBack?: () => void; title: React.ReactNode; children: React.ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => { if (e.key === "Escape") (onBack ?? onClose)(); };
    window.addEventListener("keydown", h);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", h); document.body.style.overflow = prev; };
  }, [open, onClose, onBack]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center sm:p-4" onMouseDown={onClose}>
      <div role="dialog" aria-modal="true" aria-label={typeof title === "string" ? title : undefined} onMouseDown={(e) => e.stopPropagation()}
        className="sheet flex max-h-[92dvh] w-full flex-col bg-surface sm:max-w-lg">
        <div className="flex shrink-0 items-center gap-1 px-3 pb-2 pt-3">
          {onBack
            ? <button onClick={onBack} className="flex items-center gap-0.5 rounded-full px-2 py-2 text-[15px] font-semibold text-muted hover:text-fg" aria-label="Voltar"><ChevronLeft size={20} /> Voltar</button>
            : <span className="w-2" />}
          <h2 className="min-w-0 flex-1 truncate px-1 text-[17px] font-bold">{title}</h2>
          <button onClick={onClose} className="flex h-10 w-10 items-center justify-center rounded-full text-muted hover:bg-surface-2 hover:text-fg" aria-label="Fechar"><X size={20} /></button>
        </div>
        <div className="overflow-y-auto overscroll-contain px-5 pb-7 pt-1">{children}</div>
      </div>
    </div>
  );
}

export function BackHeader({ title, back = "/ajustes", backLabel = "Ajustes" }: { title: string; back?: string; backLabel?: string }) {
  return (
    <div className="mb-5">
      <button onClick={() => navigate(back)} className="-ml-2 flex items-center gap-0.5 rounded-full px-2 py-1.5 text-[15px] font-semibold text-muted hover:text-fg">
        <ChevronLeft size={18} /> {backLabel}
      </button>
      <h1 className="mt-1 text-[30px] font-bold leading-tight tracking-tight">{title}</h1>
    </div>
  );
}

/** Régua do salário: cada parte é um pedaço do dinheiro, tocável. */
export interface Segment { key: string; value: number; cls: string; label: string; onClick?: () => void }

export function Ruler({ segments, total, height = 14, className }: { segments: Segment[]; total: number; height?: number; className?: string }) {
  const sum = segments.reduce((s, x) => s + Math.max(0, x.value), 0);
  const base = Math.max(total, sum, 1);
  return (
    <div className={cx("flex w-full gap-[2px] overflow-hidden rounded-full", className)} style={{ height }}>
      {segments.filter((s) => s.value > 0.009).map((s) => {
        const style = { width: `${(s.value / base) * 100}%`, minWidth: 4 };
        return s.onClick
          ? <button key={s.key} onClick={(e) => { e.stopPropagation(); s.onClick!(); }} aria-label={`${s.label}: ${brl(s.value)}`} className={cx(s.cls, "h-full first:rounded-l-full last:rounded-r-full hover:brightness-95")} style={style} />
          : <span key={s.key} title={s.label} className={cx(s.cls, "h-full first:rounded-l-full last:rounded-r-full")} style={style} />;
      })}
      {sum < base && <span className="h-full flex-1 rounded-r-full bg-surface-2" />}
    </div>
  );
}

export function Legend({ items }: { items: { cls: string; label: string; value: number; onClick?: () => void; strong?: boolean }[] }) {
  return (
    <dl className="divide-y divide-line">
      {items.map((it) => {
        const Tag = it.onClick ? "button" : "div";
        return (
          <Tag key={it.label} onClick={it.onClick} className={cx("-mx-2 flex w-[calc(100%+1rem)] items-center gap-3 rounded-lg px-2 py-2.5 text-left", it.onClick && "tap")}>
            <span className={cx(it.cls, "h-3 w-3 shrink-0 rounded-[4px]")} aria-hidden />
            <dt className={cx("min-w-0 flex-1 truncate text-[14px]", it.strong ? "font-bold" : "text-muted")}>{it.label}</dt>
            <dd className={cx("num nowrap text-[15px]", it.strong ? "font-bold" : "font-semibold")}>{brl(it.value)}</dd>
            {it.onClick && <ChevronRight size={15} className="shrink-0 text-faint" />}
          </Tag>
        );
      })}
    </dl>
  );
}

const DOW = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
export function dayChip(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  return { day: d, dow: DOW[new Date(Date.UTC(y, m - 1, d)).getUTCDay()] };
}

export function DateBadge({ iso, done, tone }: { iso: string | null; done?: boolean; tone?: "neg" }) {
  if (done) return <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-surface-2 text-[18px] font-bold text-pos" aria-label="paga">✓</span>;
  if (!iso) return <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-surface-2 text-center text-[10px] font-bold leading-tight text-muted">sem<br />dia</span>;
  const c = dayChip(iso);
  return (
    <span className={cx("flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-xl leading-none", tone === "neg" ? "bg-[color-mix(in_srgb,var(--neg)_14%,transparent)] text-neg" : "bg-surface-2")}>
      <span className="num text-[17px] font-bold">{c.day}</span>
      <span className="mt-0.5 text-[10px] font-semibold uppercase text-muted">{c.dow}</span>
    </span>
  );
}

const MONTHS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
export const monthName = (key: string) => MONTHS[Number(key.slice(5, 7)) - 1];
export const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
