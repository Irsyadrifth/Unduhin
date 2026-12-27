"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { AlertTriangle, CheckCircle2, Info, X } from "lucide-react";
import type { HistoryItem } from "@/lib/types";
import { cn } from "@/lib/format";

/* -------------------------------------------------------------------------- toasts */
type ToastVariant = "success" | "error" | "info";

interface ToastInput {
  title: string;
  description?: string;
  variant?: ToastVariant;
}

interface ToastItem extends Required<Omit<ToastInput, "description">> {
  id: string;
  description?: string;
}

interface ToastContextValue {
  toast: (input: ToastInput) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function useToast(): ToastContextValue {
  const context = useContext(ToastContext);
  if (!context) throw new Error("useToast must be used inside ToastProvider");
  return context;
}

let toastSequence = 0;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const timers = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  const dismiss = useCallback((id: string) => {
    setToasts((previous) => previous.filter((item) => item.id !== id));
    const timer = timers.current.get(id);
    if (timer) {
      clearTimeout(timer);
      timers.current.delete(id);
    }
  }, []);

  const toast = useCallback(
    (input: ToastInput) => {
      toastSequence += 1;
      const id = `toast-${Date.now()}-${toastSequence}`;
      const item: ToastItem = {
        id,
        title: input.title,
        description: input.description,
        variant: input.variant ?? "info",
      };
      setToasts((previous) => [...previous.slice(-3), item]);
      const timer = setTimeout(
        () => dismiss(id),
        item.variant === "error" ? 6500 : 4200,
      );
      timers.current.set(id, timer);
    },
    [dismiss],
  );

  useEffect(() => {
    const map = timers.current;
    return () => {
      map.forEach((timer) => clearTimeout(timer));
      map.clear();
    };
  }, []);

  const value = useMemo(() => ({ toast }), [toast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        aria-live="polite"
        aria-atomic="false"
        className="pointer-events-none fixed bottom-4 right-4 z-[160] flex w-[min(390px,calc(100vw-2rem))] flex-col gap-3 sm:bottom-6 sm:right-6"
      >
        {toasts.map((item) => {
          const isError = item.variant === "error";
          const isSuccess = item.variant === "success";
          const Icon = isError ? AlertTriangle : isSuccess ? CheckCircle2 : Info;
          return (
            <div
              key={item.id}
              role={isError ? "alert" : "status"}
              className="toast-enter pointer-events-auto flex items-start gap-3 rounded-xl border-[3px] border-ink bg-paper p-3.5 shadow-brutal-md"
            >
              <span
                className={cn(
                  "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border-2 border-ink",
                  isError && "bg-orange",
                  isSuccess && "bg-lime",
                  !isError && !isSuccess && "bg-violet text-white",
                )}
              >
                <Icon className="h-[18px] w-[18px]" strokeWidth={2.5} aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1 pt-0.5">
                <p className="text-sm font-bold leading-snug">{item.title}</p>
                {item.description ? (
                  <p className="mt-0.5 break-words text-xs font-medium leading-relaxed text-ink/70">
                    {item.description}
                  </p>
                ) : null}
              </div>
              <button
                type="button"
                onClick={() => dismiss(item.id)}
                aria-label="Tutup notifikasi"
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border-2 border-ink bg-white transition-colors hover:bg-cream"
              >
                <X className="h-3.5 w-3.5" strokeWidth={3} aria-hidden="true" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

/* -------------------------------------------------------------------------- history */
const HISTORY_KEY = "unduhin:history:v1";
const HISTORY_LIMIT = 100;

interface HistoryContextValue {
  items: HistoryItem[];
  loaded: boolean;
  addHistory: (item: HistoryItem) => void;
  removeHistory: (id: string) => void;
  clearHistory: () => void;
}

const HistoryContext = createContext<HistoryContextValue | null>(null);

export function useHistory(): HistoryContextValue {
  const context = useContext(HistoryContext);
  if (!context) throw new Error("useHistory must be used inside HistoryProvider");
  return context;
}

function isHistoryItem(value: unknown): value is HistoryItem {
  if (!value || typeof value !== "object") return false;
  const item = value as Partial<HistoryItem>;
  return (
    typeof item.id === "string" &&
    typeof item.jobId === "string" &&
    typeof item.title === "string" &&
    typeof item.format === "string" &&
    typeof item.kind === "string" &&
    typeof item.createdAt === "string"
  );
}

function readHistory(): HistoryItem[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(isHistoryItem)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, HISTORY_LIMIT);
  } catch {
    return [];
  }
}

function writeHistory(items: HistoryItem[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(HISTORY_KEY, JSON.stringify(items));
  } catch {
    // Storage might be full or blocked (private mode). The in-memory state still works.
  }
}

export function HistoryProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<HistoryItem[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    setItems(readHistory());
    setLoaded(true);
    const onStorage = (event: StorageEvent) => {
      if (event.key === HISTORY_KEY) setItems(readHistory());
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const addHistory = useCallback((item: HistoryItem) => {
    setItems((previous) => {
      const next = [item, ...previous.filter((existing) => existing.id !== item.id)].slice(
        0,
        HISTORY_LIMIT,
      );
      writeHistory(next);
      return next;
    });
  }, []);

  const removeHistory = useCallback((id: string) => {
    setItems((previous) => {
      const next = previous.filter((item) => item.id !== id);
      writeHistory(next);
      return next;
    });
  }, []);

  const clearHistory = useCallback(() => {
    setItems([]);
    writeHistory([]);
  }, []);

  const value = useMemo(
    () => ({ items, loaded, addHistory, removeHistory, clearHistory }),
    [items, loaded, addHistory, removeHistory, clearHistory],
  );

  return <HistoryContext.Provider value={value}>{children}</HistoryContext.Provider>;
}
