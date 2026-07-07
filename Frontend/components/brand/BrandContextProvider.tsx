"use client";

/**
 * MAA OS — Brand context provider (Day 3, step 3.2 | WS3).
 * Same fetch-once-per-session pattern as EntitlementsProvider (Day 1, 1.5):
 * brand DNA + brand memory are fetched ONCE at dashboard mount and shared via
 * context, instead of every page (chat, market-opportunity, strategy, ...)
 * independently re-fetching brand_profiles/brand_dna/brand memory on its own
 * mount. Also owns the chat session id, persisted in localStorage, so a page
 * refresh restores the same conversation via GET /api/chat/history instead of
 * starting a new thread.
 */
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { getBrandContext, type BrandContext } from "@/lib/api";
import { MAA_CONSTANTS } from "@/lib/supabase";

const BACKEND = MAA_CONSTANTS.BACKEND_URL;
const SESSION_ID_KEY = "maa_chat_session_id";

function getOrCreateSessionId(): string {
  if (typeof window === "undefined") return "";
  try {
    let id = localStorage.getItem(SESSION_ID_KEY);
    if (!id) {
      id =
        (typeof crypto !== "undefined" && "randomUUID" in crypto
          ? crypto.randomUUID()
          : `sess-${Date.now()}-${Math.random().toString(36).slice(2)}`);
      localStorage.setItem(SESSION_ID_KEY, id);
    }
    return id;
  } catch {
    return `sess-${Date.now()}`;
  }
}

interface BrandMemory {
  [key: string]: unknown;
}

interface BrandContextState {
  loading: boolean;
  brand: BrandContext | null;
  /** Freeform brand memory blob from /api/brand/memory, used by chat's system prompt. */
  memory: BrandMemory;
  /** Stable per-browser chat session id — same across page refreshes. */
  sessionId: string;
  refresh: () => Promise<void>;
}

const Ctx = createContext<BrandContextState>({
  loading: true,
  brand: null,
  memory: {},
  sessionId: "",
  refresh: async () => {},
});

export function useBrandContext() {
  return useContext(Ctx);
}

export default function BrandContextProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [loading, setLoading] = useState(true);
  const [brand, setBrand] = useState<BrandContext | null>(null);
  const [memory, setMemory] = useState<BrandMemory>({});
  const [sessionId, setSessionId] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [brandCtx, memRes] = await Promise.all([
        getBrandContext(),
        fetch(`${BACKEND}/api/brand/memory`).then((r) => (r.ok ? r.json() : {})).catch(() => ({})),
      ]);
      setBrand(brandCtx);
      setMemory(memRes || {});
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setSessionId(getOrCreateSessionId());
    load();
    // Fetch-once per session: no per-page re-fetch. Pages that need brand
    // context call useBrandContext() instead of getBrandContext() directly.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const value = useMemo(
    () => ({ loading, brand, memory, sessionId, refresh: load }),
    [loading, brand, memory, sessionId, load]
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
