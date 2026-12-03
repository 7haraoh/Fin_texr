// Estado de interface compartilhado: a pilha de "de onde vem esse valor?" (cada
// toque num valor abre um painel por cima do anterior), o lançamento rápido e o aviso.
import { useSyncExternalStore } from "react";

export type Target =
  | { t: "bill"; id: string; cycleKey: string }
  | { t: "statement"; cardId: string; closeKey: string }
  | { t: "tx"; id: string; edit?: boolean }
  | { t: "wallet" }
  | { t: "balance" }
  | { t: "free"; cycleKey: string }
  | { t: "bills"; cycleKey: string }
  | { t: "spent"; cycleKey: string }
  | { t: "reserve"; cycleKey: string }
  | { t: "income"; cycleKey: string }
  | { t: "card-room"; cardId: string }
  | { t: "group"; month: string; group: string };

export interface AddPreset { kind?: "expense" | "income"; method?: string }

interface UiState { stack: Target[]; adding: AddPreset | null; toast: string | null }
let state: UiState = { stack: [], adding: null, toast: null };
const listeners = new Set<() => void>();
const set = (patch: Partial<UiState>) => { state = { ...state, ...patch }; listeners.forEach((l) => l()); };

export const useUi = () => useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => state, () => state);

export const inspect = (t: Target) => set({ stack: [...state.stack, t] });
export const replaceTop = (t: Target) => set({ stack: [...state.stack.slice(0, -1), t] });
export const back = () => set({ stack: state.stack.slice(0, -1) });
export const closeAll = () => set({ stack: [] });

export const openAdd = (preset: AddPreset = {}) => set({ adding: preset });
export const closeAdd = () => set({ adding: null });

let toastTimer: ReturnType<typeof setTimeout> | undefined;
export function toast(msg: string) {
  clearTimeout(toastTimer);
  set({ toast: msg });
  toastTimer = setTimeout(() => set({ toast: null }), 4200);
}
