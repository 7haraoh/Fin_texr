import { createRoot } from "react-dom/client";
import { useEffect, useState, type ReactNode } from "react";
import { CalendarDays, CreditCard, House, List, LoaderCircle, Plus, Settings } from "lucide-react";
import { Notice, cx } from "@/components/ui";
import { navigate, useRoute, type View } from "./router";
import { initStore, useStore } from "./store";
import { ChatPanel } from "./chat";
import Dados from "./dados";
import { Home } from "./screens/home";
import { Contas } from "./screens/contas";
import { Cartao } from "./screens/cartao";
import { Lancamentos } from "./screens/lancamentos";
import { Ajustes, CADASTROS, Cadastro } from "./screens/ajustes";
import { QuickAddMount } from "./screens/quick-add";
import { Inspector } from "./screens/inspector";
import { BackHeader } from "./screens/common";
import { openAdd, useUi } from "./ui-state";

import Dashboard from "@/app/(app)/page";
import Despesas from "@/app/(app)/despesas/page";
import Orcamento from "@/app/(app)/orcamento/page";
import Metas from "@/app/(app)/metas/page";
import Simulador from "@/app/(app)/simulador/page";
import Reserva from "@/app/(app)/reserva/page";
import Cartoes from "@/app/(app)/cartoes/page";
import Projecoes from "@/app/(app)/projecoes/page";
import Relatorio from "@/app/(app)/relatorio/page";
import Perfil from "@/app/(app)/perfil/page";

const FULL_APP_URL = "https://claude.ai/artifact/SZXzadhCw5tmfU8sGFG3Dh";

type PageFn = (props: { searchParams: Promise<Record<string, string>> }) => ReactNode | Promise<ReactNode>;

/** Executa uma tela antiga do app (função assíncrona) e renderiza o resultado; refaz a cada mudança nos dados. */
function AsyncPage({ page, params, version }: { page: PageFn; params: Record<string, string>; version: number }) {
  const [el, setEl] = useState<ReactNode>(null);
  useEffect(() => {
    let alive = true;
    Promise.resolve(page({ searchParams: Promise.resolve(params) }))
      .then((e) => alive && setEl(e))
      .catch((err) => alive && setEl(<Notice tone="neg">Não foi possível exibir esta tela: {String(err?.message ?? err)}</Notice>));
    return () => { alive = false; };
  }, [page, params, version]);
  return <>{el}</>;
}

const TABS: { href: string; label: string; icon: typeof House; match: View[] }[] = [
  { href: "/", label: "Início", icon: House, match: [""] },
  { href: "/contas", label: "Contas", icon: CalendarDays, match: ["contas"] },
  { href: "/cartao", label: "Cartão", icon: CreditCard, match: ["cartao"] },
  { href: "/extrato", label: "Extrato", icon: List, match: ["extrato", "lancamentos"] },
];
const SETTINGS_TAB = { href: "/ajustes", label: "Ajustes", icon: Settings, match: ["ajustes", "renda", "saldos", "cartoes-cad", "parcelas", "categorias", "consultor", "analise", "despesas", "orcamento", "metas", "simulador", "reserva", "cartoes", "projecoes", "relatorio", "perfil", "dados", "plano", "mais"] as View[] };

const OLD_PAGES: Partial<Record<View, { page?: PageFn; title: string }>> = {
  analise: { page: Dashboard as PageFn, title: "Saúde financeira" },
  despesas: { page: Despesas as PageFn, title: "Gastos por categoria" },
  simulador: { page: Simulador as PageFn, title: "Simulador de compras" },
  cartoes: { page: Cartoes as PageFn, title: "Cartões e dívidas" },
  projecoes: { page: Projecoes as PageFn, title: "Projeções" },
  relatorio: { page: Relatorio as PageFn, title: "Relatório do mês" },
  perfil: { page: Perfil as PageFn, title: "Perfil" },
  orcamento: { page: Orcamento as PageFn, title: "Orçamento" },
  metas: { page: Metas as PageFn, title: "Metas e reserva" },
  reserva: { page: Reserva as PageFn, title: "Reserva de emergência" },
  dados: { title: "Dados e privacidade" },
};

function Toast() {
  const { toast } = useUi();
  if (!toast) return null;
  return (
    <div role="status" className="toast pointer-events-none fixed inset-x-0 z-[60] flex justify-center px-4">
      <div className="max-w-md rounded-full bg-fg px-5 py-3 text-[14px] font-semibold text-bg shadow-lg">{toast}</div>
    </div>
  );
}

function App() {
  const store = useStore();
  const route = useRoute();
  useEffect(() => { initStore(); }, []);

  const v = route.view;
  const allTabs = [...TABS, SETTINGS_TAB];
  const active = allTabs.find((t) => t.match.includes(v)) ?? TABS[0];
  const old = OLD_PAGES[v];
  const ready = store.status === "ready";

  let body: ReactNode;
  if (store.status === "loading") {
    body = <div className="flex items-center justify-center gap-2 py-24 text-[15px] text-muted"><LoaderCircle size={18} className="animate-spin" /> Carregando seus dados…</div>;
  } else if (store.status === "error") {
    body = <Notice tone="neg">{store.error}</Notice>;
  } else if (v === "") body = <Home />;
  else if (v === "contas") body = <Contas key={route.params.mes ?? "now"} />;
  else if (v === "cartao") body = <Cartao key={`${route.params.c ?? ""}-${route.params.f ?? ""}`} />;
  else if (v === "extrato" || v === "lancamentos") body = <Lancamentos />;
  else if (v === "ajustes" || v === "plano" || v === "mais") body = <Ajustes />;
  else if (CADASTROS[v]) body = <Cadastro view={v} />;
  else if (v === "consultor") {
    body = (
      <div className="mx-auto max-w-3xl">
        <BackHeader title="Consultor" />
        <div className="chat-screen panel flex min-h-0 flex-col p-3"><ChatPanel /></div>
      </div>
    );
  } else if (old) {
    body = (
      <div className="embedded mx-auto max-w-4xl">
        <BackHeader title={old.title} />
        {v === "dados" ? <Dados /> : <AsyncPage page={old.page!} params={route.params} version={store.version} />}
      </div>
    );
  }

  return (
    <div className="shell min-h-full lg:pl-64">
      {/* Trilho lateral (computador) */}
      <aside className="rail fixed inset-y-0 left-0 hidden w-64 flex-col border-r border-line bg-bg px-4 lg:flex">
        <div className="px-3 pb-7 text-[19px] font-bold tracking-tight">Finance OS</div>
        {ready && (
          <button onClick={() => openAdd()} className="mb-6 flex items-center justify-center gap-2 rounded-full bg-fg py-3 text-[15px] font-bold text-bg">
            <Plus size={19} strokeWidth={2.6} /> Lançar gasto
          </button>
        )}
        <nav className="flex flex-col gap-1">
          {allTabs.map((t) => (
            <button key={t.href} onClick={() => navigate(t.href)} aria-current={active === t ? "page" : undefined}
              className={cx("flex items-center gap-3 rounded-xl px-3 py-2.5 text-[15px] transition", active === t ? "bg-surface-2 font-bold text-fg" : "font-medium text-muted hover:text-fg", t === SETTINGS_TAB && "mt-4")}>
              <t.icon size={20} strokeWidth={active === t ? 2.3 : 1.8} /> {t.label}
            </button>
          ))}
        </nav>
        {store.backend === "local" && <p className="mt-auto px-3 pb-2 text-[12px] text-warn">Dados salvos só neste navegador.</p>}
      </aside>

      <main className="gutter mx-auto max-w-6xl pb-32 pt-[max(16px,env(safe-area-inset-top,0px))] lg:pb-12 lg:pt-10">
        {store.backend === "local" && (
          <div className="mb-5 rounded-2xl border border-line bg-surface-2 p-4 text-[13px] leading-relaxed">
            <strong className="block text-[14px]">Você está na versão do navegador.</strong>
            Aqui os dados ficam só neste aparelho e o consultor não funciona. Seus dados estão no app da sua conta:{" "}
            <a href={FULL_APP_URL} target="_blank" rel="noopener" className="font-bold underline">abrir o Finance OS completo</a>.
          </div>
        )}
        {body}
      </main>

      {/* Abas (celular): 4 telas e o + no meio */}
      <nav className="tabbar fixed inset-x-0 bottom-0 z-40 border-t border-line bg-bg/95 backdrop-blur lg:hidden">
        <div className="mx-auto grid max-w-lg grid-cols-5 items-end">
          {[TABS[0], TABS[1], null, TABS[2], TABS[3]].map((t, i) => t ? (
            <button key={t.href} onClick={() => navigate(t.href)} aria-current={active === t ? "page" : undefined}
              className={cx("flex flex-col items-center gap-1 pb-2 pt-2.5 text-[11px] font-semibold", active === t ? "text-fg" : "text-faint")}>
              <span className={cx("flex h-7 w-12 items-center justify-center rounded-full", active === t && "bg-mark-soft")}>
                <t.icon size={21} strokeWidth={active === t ? 2.4 : 1.8} />
              </span>
              {t.label}
            </button>
          ) : (
            <div key={`add-${i}`} className="flex justify-center pb-2 pt-1.5">
              <button onClick={() => ready && openAdd()} aria-label="Lançar gasto" className="flex h-[52px] w-[52px] items-center justify-center rounded-full bg-fg text-bg shadow-lg active:scale-95">
                <Plus size={26} strokeWidth={2.6} />
              </button>
            </div>
          ))}
        </div>
      </nav>

      {ready && <QuickAddMount />}
      {ready && <Inspector />}
      <Toast />
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
