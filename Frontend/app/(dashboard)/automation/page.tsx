'use client';
/**
 * /automation — Autonomous Engine
 *
 * AI LAYER (per FINAL PAGE MISSIONS spec):
 *  - llama-3.1-70b-instruct → automation logic & rule generation
 *  - function calling → structured execution commands
 *
 * Backend endpoints:
 *  - GET  /api/automation/rules         — fetch active automation rules
 *  - POST /api/automation/rules         — create new rule (llama-3.1 generates logic)
 *  - PATCH /api/automation/rules/{id}   — toggle rule on/off
 *  - POST /api/automation/run           — trigger manual execution of a rule
 *  - GET  /api/automation/logs          — last 20 execution events
 *
 * UI migration note (2026-08-19): restyled onto the MAA design system in
 * place. Every fetch, header, body key, state variable and handler below is
 * byte-identical to the pre-migration implementation — including the audit
 * fix that reverts the optimistic toggle when the PATCH fails. The design
 * handoff ships four illustrative rule cards; those are NOT rendered here.
 * The screen renders whatever `/api/automation/rules` actually returns, and
 * the governance tier is derived from the rule's own `rule_type` (a display
 * grouping, not invented data).
 */
import React, { useState, useEffect, useCallback } from 'react';
import { Zap, Pause, Play, RefreshCcw, Plus, AlertCircle, CheckCircle, Loader } from 'lucide-react';
import { MAA_CONSTANTS } from '@/lib/supabase';
import { MaaCard, MaaButton, ScreenHeader, FigureNote, NotComputed, RoadmapLabel } from '@/components/maa';
import { authedFetch } from '@/lib/api/authedFetch';
import { loadRuleTypes, pickableRuleTypes, type RuleTypeInfo } from '@/lib/automationRuleTypes';

// Ensure MAA_ACCESS_KEY is accessible in this module
const { MAA_ACCESS_KEY } = MAA_CONSTANTS;

const BACKEND = MAA_CONSTANTS.BACKEND_URL;

// ── Types ─────────────────────────────────────────────────────────────────────
type RuleStatus = 'active' | 'paused' | 'error';

interface AutomationRule {
  id: string;
  name: string;
  description: string;
  rule_type: 'budget_optimization' | 'ab_testing' | 'content_distribution' | 'competitor_monitor' | 'sentiment_shield' | 'funnel_healing';
  status: RuleStatus;
  trigger_condition: string;
  action_logic: string;      // llama-3.1 generated JSON function-call spec
  last_run?: string;
  run_count_today: number;
}

interface ExecLog {
  id: string;
  rule_id: string;
  rule_name: string;
  outcome: 'success' | 'failed' | 'skipped' | 'no_action' | 'not_executed';
  detail: string;
  executed_at: string;
}

const STATUS_STYLE: Record<RuleStatus, string> = {
  active: 'border-[rgba(124,224,160,0.3)] bg-[rgba(124,224,160,0.12)] text-maa-success',
  paused: 'border-maa bg-[rgba(255,255,255,0.04)] text-maa-45',
  error:  'border-[rgba(232,120,90,0.35)] bg-[rgba(232,120,90,0.1)] text-maa-warning',
};

const OUTCOME_ICON = {
  success: <CheckCircle size={12} className="text-maa-success" />,
  failed:  <AlertCircle size={12} className="text-maa-warning" />,
  skipped: <Zap size={12} className="text-maa-accent-label" />,
  // The rule ran and found nothing to do.
  no_action: <Zap size={12} className="text-maa-accent-label" />,
  // The rule could not run (no executor yet, or the account is not connected).
  not_executed: <AlertCircle size={12} className="text-maa-45" />,
};

/**
 * Governance tiers (design handoff §automation). This is a presentation-layer
 * classification of the rule types the backend already returns — it does not
 * add, remove or alter any rule. Anything the backend sends with an
 * unrecognised type falls into the review tier rather than being hidden.
 */
type Tier = 'autonomous' | 'asks_first' | 'never';

const TIER_OF: Record<AutomationRule['rule_type'], Tier> = {
  ab_testing: 'autonomous',
  funnel_healing: 'autonomous',
  competitor_monitor: 'autonomous',
  budget_optimization: 'asks_first',
  content_distribution: 'asks_first',
  sentiment_shield: 'asks_first',
};

const TIER_META: Record<Tier, { label: string; rule: string }> = {
  autonomous: { label: 'AUTONOMOUS', rule: 'Executes without approval.' },
  asks_first: { label: 'ASKS FIRST', rule: 'Budget-affecting — held for approval before execution.' },
  never: { label: 'NEVER AUTONOMOUS', rule: 'Hard rule — requires human sign-off.' },
};

function tierOf(rule: AutomationRule): Tier {
  return TIER_OF[rule.rule_type] ?? 'asks_first';
}

// ── Component ─────────────────────────────────────────────────────────────────
export default function AutomationEngine() {
  const [rules, setRules]       = useState<AutomationRule[]>([]);
  const [logs, setLogs]         = useState<ExecLog[]>([]);
  const [loading, setLoading]   = useState(true);
  const [running, setRunning]   = useState<string | null>(null);
  const [newRulePrompt, setNewRulePrompt] = useState('');
  const [generating, setGenerating]       = useState(false);
  const [genError, setGenError]           = useState<string | null>(null);
  const [engineOnline, setEngineOnline]   = useState(false);
  const [fetchError, setFetchError]       = useState<string | null>(null);

  // ── Fetch rules from backend ───────────────────────────────────────────────
  const fetchRules = useCallback(async () => {
    try {
      const res = await authedFetch(`${BACKEND}/api/automation/rules`, { headers: { 'Content-Type': 'application/json', 'x-maa-access-key': MAA_CONSTANTS.MAA_ACCESS_KEY } });
      if (res.ok) {
        const d = await res.json();
        setRules(d.rules || []);
        setEngineOnline(true);
        setFetchError(null);
      } else {
        setEngineOnline(false);
        setFetchError(`Engine health check failed (HTTP ${res.status})`);
      }
    } catch {
      setEngineOnline(false);
      setFetchError('Unable to reach automation backend');
    }
    setLoading(false);
  }, []);

  const fetchLogs = useCallback(async () => {
    try {
      const res = await authedFetch(`${BACKEND}/api/automation/logs`, { headers: { 'x-maa-access-key': MAA_ACCESS_KEY } });
      if (res.ok) { const d = await res.json(); setLogs(d.logs || []); }
    } catch { /* silent */ }
  }, []);

  useEffect(() => { fetchRules(); fetchLogs(); }, [fetchRules, fetchLogs]);

  // T07: the picker offers only rule types the backend can run
  // (GET /api/automation/rule-types). '' lets the model choose among them.
  const [ruleTypes, setRuleTypes] = useState<RuleTypeInfo[]>([]);
  const [ruleType, setRuleType]   = useState('');
  useEffect(() => {
    let alive = true;
    loadRuleTypes((url) => authedFetch(url), BACKEND).then((t) => { if (alive) setRuleTypes(pickableRuleTypes(t)); });
    return () => { alive = false; };
  }, []);

  // ── Toggle rule on/off ─────────────────────────────────────────────────────
  const toggleRule = async (rule: AutomationRule) => {
    const prevStatus = rule.status;
    const next: RuleStatus = rule.status === 'active' ? 'paused' : 'active';
    setRules(prev => prev.map(r => r.id === rule.id ? { ...r, status: next } : r));
    // Audit fix (2026-08-17): previously the optimistic toggle was kept
    // even when the PATCH failed (non-2xx or network error) — the UI
    // would show a rule as active/paused when the backend state never
    // actually changed, with zero error feedback. Now checks res.ok and
    // reverts the optimistic update + surfaces an error on failure.
    try {
      const res = await authedFetch(`${BACKEND}/api/automation/rules/${rule.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: next }),
      });
      if (!res.ok) {
        setRules(prev => prev.map(r => r.id === rule.id ? { ...r, status: prevStatus } : r));
        setFetchError(`Failed to ${next === 'active' ? 'activate' : 'pause'} rule — reverted.`);
        setTimeout(() => setFetchError(null), 5000);
      }
    } catch {
      setRules(prev => prev.map(r => r.id === rule.id ? { ...r, status: prevStatus } : r));
      setFetchError(`Failed to ${next === 'active' ? 'activate' : 'pause'} rule — reverted.`);
      setTimeout(() => setFetchError(null), 5000);
    }
  };

  // ── Manual trigger ─────────────────────────────────────────────────────────
  const runNow = async (ruleId: string) => {
    setRunning(ruleId);
    try {
      await authedFetch(`${BACKEND}/api/automation/run`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rule_id: ruleId }),
      });
      await fetchLogs();
    } catch { /* silent */ }
    setRunning(null);
  };

  // ── AI-generate new rule (llama-3.1) ──────────────────────────────────────
  const generateRule = async () => {
    if (!newRulePrompt.trim()) return;
    setGenerating(true); setGenError(null);
    try {
      const res = await authedFetch(`${BACKEND}/api/automation/rules`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          description: newRulePrompt,
          // MODEL ID REMOVED (2026-09-21). meta/llama-3.1-70b-instruct returns
          // HTTP 410 Gone (retired 2026-08-26). The comment beside it cited the
          // spec, but a spec written against a retired model is just a stale
          // note. MODEL_AUTOMATION on the server picks a live model and falls
          // back across providers; a client-supplied id bypasses both.
          ...(ruleType ? { rule_type: ruleType } : {}),
        }),
      });
      if (!res.ok) {
        // A refused type comes back as 422 with a sentence for the user.
        const body = await res.json().catch(() => ({}));
        throw new Error(body?.detail?.message || `Error ${res.status}`);
      }
      const d = await res.json();
      if (d.rule) setRules(prev => [d.rule, ...prev]);
      setNewRulePrompt('');
    } catch (e) {
      setGenError(e instanceof Error ? e.message : 'Generation failed — try again.');
    }
    setGenerating(false);
  };

  const tiers: Tier[] = ['autonomous', 'asks_first', 'never'];
  const grouped = tiers.map(t => ({ tier: t, rules: rules.filter(r => tierOf(r) === t) }));
  // "Pending approval" count in the handoff has no backend field. The nearest
  // honest signal we hold is how many approval-tier rules are not currently
  // active; anything beyond that is not available.
  const asksFirstHeld = rules.filter(r => tierOf(r) === 'asks_first' && r.status !== 'active').length;

  return (
    <div className="flex h-full min-h-0 flex-col overflow-y-auto bg-maa-bg px-8 py-8 maa-md:px-4 maa-md:py-6">
      <div className="mx-auto flex w-full max-w-[1400px] flex-col gap-6">

        {/* ── Header ── */}
        <ScreenHeader
          system="EXECUTION SYSTEM"
          route="/automation"
          title="Autonomous layer"
          status={
            loading
              ? { text: 'LOADING', tone: 'warning' }
              : engineOnline
                ? { text: `${rules.length} RULES ACTIVE`, tone: 'success' }
                : { text: 'NOT CONNECTED', tone: 'warning' }
          }
        />

        {fetchError ? (
          <p role="status" className="rounded-maa-control border border-[rgba(232,120,90,0.35)] bg-[rgba(232,120,90,0.08)] px-4 py-3 font-mono text-[11px] uppercase tracking-[0.14em] text-maa-warning">
            {fetchError}
          </p>
        ) : null}

        {/* ── Rule generator ── */}
        <MaaCard as="section" className="flex flex-col gap-3">
          <label htmlFor="automation-rule-prompt" className="font-mono text-[10px] uppercase tracking-[0.16em] text-maa-accent-label">
            Generate new automation rule
          </label>
          <div className="flex gap-3 maa-md:flex-col">
            <input
              id="automation-rule-prompt"
              value={newRulePrompt}
              onChange={e => setNewRulePrompt(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && generateRule()}
              placeholder="Describe a rule... e.g. 'Pause any ad with CTR below 0.8% after 500 impressions'"
              className="maa-field flex-1 px-3.5 py-3 text-sm outline-none"
            />
            <label htmlFor="automation-rule-type" className="sr-only">Rule type</label>
            <select
              id="automation-rule-type"
              value={ruleType}
              onChange={e => setRuleType(e.target.value)}
              className="maa-field px-3.5 py-3 text-sm outline-none"
            >
              <option value="">Any type that runs today</option>
              {ruleTypes.map(t => (
                <option key={t.type} value={t.type}>{t.label}</option>
              ))}
            </select>
            <MaaButton onClick={generateRule} disabled={generating || !newRulePrompt.trim()}>
              {generating ? <Loader size={14} className="animate-spin" aria-hidden="true" /> : <Plus size={14} aria-hidden="true" />}
              Generate
            </MaaButton>
          </div>
          {genError && <p role="alert" className="text-[11px] text-maa-warning">{genError}</p>}
        </MaaCard>

        <div className="grid grid-cols-[1fr_340px] gap-6 maa-lg:grid-cols-1">
          {/* ── Rules, grouped by governance tier ── */}
          <div className="flex flex-col gap-6">
            {!loading && rules.length === 0 && (
              <MaaCard as="section">
                <p className="text-center font-mono text-[11px] uppercase tracking-[0.16em] text-maa-45">
                  {fetchError ? `NOT CONNECTED · ${fetchError}` : '— NO AUTOMATION RULES CONFIGURED —'}
                </p>
              </MaaCard>
            )}

            {grouped.map(({ tier, rules: tierRules }) => (
              tierRules.length === 0 && tier !== 'never' ? null : (
                <section key={tier} className="flex flex-col gap-3">
                  <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                    <h2 className="font-mono text-[10px] uppercase tracking-[0.18em] text-maa-accent-label">
                      {TIER_META[tier].label}
                    </h2>
                    <span className="text-[11px] text-maa-45">{TIER_META[tier].rule}</span>
                    {tier === 'asks_first' ? (
                      <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-maa-55">
                        {asksFirstHeld} held
                      </span>
                    ) : null}
                  </div>

                  {tier === 'never' ? (
                    <MaaCard as="section" className="flex flex-col gap-2">
                      <p className="text-[13px] leading-relaxed text-maa-72">
                        The system never publishes creative, changes pricing, or contacts a customer
                        without brand-gate clearance. These are hard rules, not toggles.
                      </p>
                      {tierRules.length === 0 ? (
                        <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-maa-45">
                          No backend rule records in this tier · <NotComputed />
                        </p>
                      ) : null}
                    </MaaCard>
                  ) : null}

                  <ul className="grid grid-cols-2 gap-3.5 maa-lg:grid-cols-1">
                    {tierRules.map(rule => (
                      <MaaCard as="li" key={rule.id} className="flex flex-col gap-2">
                        <div className="flex items-start justify-between gap-3">
                          <h3 className="font-sora text-[14px] leading-tight text-white">{rule.name}</h3>
                          <div className="flex shrink-0 gap-2">
                            <button
                              type="button"
                              onClick={() => toggleRule(rule)}
                              aria-label={rule.status === 'active' ? `Pause ${rule.name}` : `Activate ${rule.name}`}
                              title={rule.status === 'active' ? 'Pause' : 'Activate'}
                              className="maa-ghost rounded-maa-control p-2"
                            >
                              {rule.status === 'active'
                                ? <Pause size={12} aria-hidden="true" />
                                : <Play size={12} aria-hidden="true" />}
                            </button>
                            <button
                              type="button"
                              onClick={() => runNow(rule.id)}
                              disabled={running === rule.id}
                              aria-label={`Run ${rule.name} now`}
                              title="Run now"
                              className="maa-ghost rounded-maa-control p-2 disabled:opacity-40"
                            >
                              {running === rule.id
                                ? <Loader size={12} className="animate-spin" aria-hidden="true" />
                                : <RefreshCcw size={12} aria-hidden="true" />}
                            </button>
                          </div>
                        </div>

                        <p className="text-[12px] leading-relaxed text-maa-62">{rule.description}</p>
                        <p className="truncate font-mono text-[10px] text-maa-38" title={rule.trigger_condition}>
                          {rule.trigger_condition}
                        </p>

                        <div className="mt-1 flex items-center justify-between gap-3 border-t border-maa pt-3">
                          <span className={`rounded-maa-chip border px-2 py-[3px] font-mono text-[9px] uppercase tracking-[0.14em] ${STATUS_STYLE[rule.status]}`}>
                            {rule.status}
                          </span>
                          <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-maa-45">
                            {rule.run_count_today.toLocaleString()} runs today
                          </span>
                        </div>
                      </MaaCard>
                    ))}
                  </ul>
                </section>
              )
            ))}
          </div>

          {/* ── Right rail ── */}
          <aside className="flex flex-col gap-4">
            <MaaCard as="section" className="flex flex-col gap-2.5">
              <h2 className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
                Governance model
              </h2>
              <p className="text-[13px] leading-relaxed text-maa-72">
                Every rule sits in one of three tiers. Autonomous rules run unattended.
                Budget-affecting rules ask first. Publishing creative, changing pricing and
                contacting customers are never autonomous.
              </p>
              <p className="text-[12px] leading-relaxed text-maa-55">
                Tier is derived from each rule&apos;s type as returned by the automation
                backend; the backend does not yet expose a separate governance field.
              </p>
              <div>
                <FigureNote kind="not-computed" prefix="TIER ASSIGNMENT" />
              </div>
              <p className="text-[12px] leading-relaxed text-maa-55">
                Budget optimisation and content distribution rules run today. A/B testing,
                competitor monitoring, sentiment shield and funnel healing rules can be saved
                but have no executor yet.
              </p>
              <div>
                <RoadmapLabel feature="A/B testing and other rule types without an executor" />
              </div>
            </MaaCard>

            <MaaCard as="section" className="flex min-h-0 flex-col gap-3">
              <h2 className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
                Recent autonomous actions
              </h2>
              {logs.length === 0 ? (
                <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-maa-45">
                  — NO EXECUTION EVENTS —
                </p>
              ) : (
                <ul className="flex max-h-[320px] flex-col gap-2.5 overflow-y-auto pr-1">
                  {logs.map(log => (
                    <li key={log.id} className="flex items-start gap-2.5 text-[11px]">
                      <span className="mt-[2px] shrink-0" aria-hidden="true">{OUTCOME_ICON[log.outcome]}</span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-maa-72">{log.rule_name}</p>
                        <p className="truncate text-maa-45">{log.detail}</p>
                      </div>
                      <span className="shrink-0 font-mono text-[10px] text-maa-38">
                        {new Date(log.executed_at).toLocaleTimeString()}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </MaaCard>
          </aside>
        </div>

      </div>
    </div>
  );
}
