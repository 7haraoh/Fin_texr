import { Calculator, ChartLine, ChartPie, CreditCard, FileText, HandCoins, Landmark, PiggyBank, Receipt, Settings, Shapes, Sparkles, UserRound, Wallet } from "lucide-react";
import { AssetSection, CardSection, DebtSection, IncomeSection } from "@/components/entities";
import { CategoriesSection } from "@/components/transactions";
import { buttonClass, cx } from "@/components/ui";
import { panel } from "../panel";
import { navigate, type View } from "../router";
import { useStore } from "../store";
import { inspect } from "../ui-state";
import { BackHeader, Panel, Row } from "./common";

const GROUPS: { title: string; items: { href: string; label: string; sub: string; icon: typeof Wallet }[] }[] = [
  { title: "Seu dinheiro", items: [
    { href: "/renda", label: "Salário e rendas", sub: "Valor líquido e dia do pagamento", icon: HandCoins },
    { href: "/saldos", label: "Contas e saldos", sub: "Conta corrente, reserva e bens", icon: Wallet },
    { href: "/cartoes-cad", label: "Cartões", sub: "Limite, dia que fecha e vence", icon: CreditCard },
    { href: "/parcelas", label: "Parcelas e consórcios", sub: "Compromissos mensais fora do cartão", icon: Landmark },
    { href: "/metas", label: "Metas e reserva", sub: "Quanto guardar em cada salário", icon: PiggyBank },
    { href: "/categorias", label: "Categorias", sub: "Organize seus gastos", icon: Shapes },
  ] },
  { title: "Ajuda para decidir", items: [
    { href: "/consultor", label: "Consultor", sub: "Pergunte: posso comprar…?", icon: Sparkles },
    { href: "/simulador", label: "Simulador de compras", sub: "À vista ou parcelado", icon: Calculator },
  ] },
  { title: "Análises", items: [
    { href: "/analise", label: "Saúde financeira", sub: "Indicadores e alertas", icon: ChartPie },
    { href: "/projecoes", label: "Projeções", sub: "Patrimônio em 1, 3 e 5 anos", icon: ChartLine },
    { href: "/relatorio", label: "Relatório do mês", sub: "O que foi bem e o que melhorar", icon: FileText },
    { href: "/despesas", label: "Gastos por categoria", sub: "Médias e tendências", icon: Receipt },
  ] },
  { title: "Conta", items: [
    { href: "/perfil", label: "Perfil", sub: "Estilo de vida e objetivos", icon: UserRound },
    { href: "/dados", label: "Dados e privacidade", sub: "Exportar ou apagar", icon: Settings },
  ] },
];

export function Ajustes() {
  return (
    <div className="mx-auto max-w-2xl space-y-6 pt-1">
      <h1 className="text-[34px] font-bold leading-tight tracking-tight">Ajustes</h1>
      {GROUPS.map((g) => (
        <section key={g.title} className="space-y-2">
          <h2 className="px-1 text-[15px] font-bold">{g.title}</h2>
          <Panel className="divide-y divide-line overflow-hidden">
            {g.items.map(({ href, label, sub, icon: Icon }) => (
              <Row key={href} onClick={() => navigate(href)} chevron
                left={<span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-surface-2"><Icon size={18} /></span>}
                title={label} subtitle={sub} />
            ))}
          </Panel>
        </section>
      ))}
    </div>
  );
}

export const CADASTROS: Partial<Record<View, string>> = {
  renda: "Salário e rendas", saldos: "Contas e saldos", "cartoes-cad": "Cartões", parcelas: "Parcelas e consórcios", categorias: "Categorias",
};

export function Cadastro({ view }: { view: View }) {
  useStore();
  const { data, wallet } = panel();
  return (
    <div className="mx-auto max-w-3xl">
      <BackHeader title={CADASTROS[view] ?? ""} />
      {view === "saldos" && (
        <Panel className="mb-4 flex flex-wrap items-center justify-between gap-3 p-4">
          <div>
            <div className="text-[14px] font-semibold text-muted">Saldo da carteira</div>
            <div className="text-[13px] text-muted">Confira com o app do banco de vez em quando.</div>
          </div>
          <button onClick={() => inspect({ t: wallet.hasAccount ? "wallet" : "balance" })} className={cx(buttonClass("primary"), "rounded-full px-4 py-2")}>Atualizar saldo</button>
        </Panel>
      )}
      <Panel className="p-5">
        {view === "renda" && <IncomeSection rows={data.incomes} />}
        {view === "saldos" && <AssetSection rows={data.assets} />}
        {view === "cartoes-cad" && <CardSection rows={data.cards} />}
        {view === "parcelas" && <DebtSection rows={data.debts} />}
        {view === "categorias" && <CategoriesSection rows={data.categories} />}
      </Panel>
      {view === "parcelas" && <p className="mt-3 px-1 text-[13px] text-muted">Cada parcela aparece sozinha nas Contas do mês. Ao marcar como paga, o app desconta uma parcela e o saldo devedor.</p>}
      {view === "renda" && <p className="mt-3 px-1 text-[13px] text-muted">Use o valor líquido (o que cai na conta). Benefícios como vale alimentação ficam fora do livre para gastar.</p>}
    </div>
  );
}
