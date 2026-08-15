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
 */
import React, { useState, useEffect, useCallback } from 'react';
import { Cpu, Zap, Pause, Play, Settings2, Shield, RefreshCcw, Menu, Plus, AlertCircle, CheckCircle, Loader } from 'lucide-react';
import { MAA_CONSTANTS } from '@/lib/supabase';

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
  outcome: 'success' | 'failed' | 'skipped';
  detail: string;
  executed_at: string;
}

// ── Static fallback rules (displayed while backend loads) ─────────────────────
const FALLBACK_RULES: AutomationRule[] = [
  { id: 'r1', name: 'Ad-Spend Optimization', description: 'Real-time bid adjustment across all active platforms.', rule_type: 'budget_optimization', status: 'active', trigger_condition: 'CTR drops below 1.2% for 30 min', action_logic: '{"fn":"adjust_bid","params":{"direction":"decrease","pct":15}}', run_count_today: 1242 },
  { id: 'r2', name: 'Creative A/B Testing',  description: 'AI-driven variant testing and creative selection.',    rule_type: 'ab_testing',          status: 'active', trigger_condition: 'Campaign age > 48h AND impressions > 1000', action_logic: '{"fn":"rotate_creative","params":{"strategy":"nemotron_ranked"}}', run_count_today: 84 },
  { id: 'r3', name: 'Funnel Healing',        description: 'Automatic email triggers for identified checkout leaks.', rule_type: 'funnel_healing',    status: 'paused', trigger_condition: 'Cart abandon rate > 35%', action_logic: '{"fn":"send_nurture","params":{"sequence":"cart_recovery","channel":"email"}}', run_count_today: 0 },
  { id: 'r4', name: 'Competitor Monitor',    description: '24/7 monitoring of competitor pricing and ads.',        rule_type: 'competitor_monitor',  status: 'active', trigger_condition: 'Every 4 hours', action_logic: '{"fn":"scrape_competitors","params":{"sources":["meta","google","tiktok"]}}', run_count_today: 6 },
  { id: 'r5', name: 'Content Distribution',  description: 'Autonomous posting based on peak engagement windows.',  rule_type: 'content_distribution',status: 'active', trigger_condition: 'Scheduled: 09:00, 12:00, 18:00', action_logic: '{"fn":"publish_content","params":{"model":"meta/llama-3.1-70b-instruct"}}', run_count_today: 3 },
  { id: 'r6', name: 'Sentiment Shield',      description: 'Auto-moderation and alert system for brand health.',    rule_type: 'sentiment_shield',    status: 'active', trigger_condition: 'Sentiment score drops below 0.4', action_logic: '{"fn":"trigger_alert","params":{"channel":"whatsapp","severity":"high"}}', run_count_today: 0 },
];

const STATUS_STYLE: Record<RuleStatus, string> = {
  active: 'text-[#7ce0a0] bg-[#7ce0a0]/15 border-[#7ce0a0]/30',
  paused: 'text-white/40 bg-white/5 border-white/15',
  error:  'text-red-400 bg-red-500/10 border-red-500/30',
};

const OUTCOME_ICON = {
  success: <CheckCircle size={12} className="text-emerald-400" />,
  failed:  <AlertCircle size={12} className="text-red-400" />,
  skipped: <Zap size={12} className="text-yellow-400" />,
};

// ── Component ─────────────────────────────────────────────────────────────────
export default function AutomationEngine() {
  const [rules, setRules]       = useState<AutomationRule[]>(FALLBACK_RULES);
  const [logs, setLogs]         = useState<ExecLog[]>([]);
  const [loading, setLoading]   = useState(true);
  const [running, setRunning]   = useState<string | null>(null);
  const [newRulePrompt, setNewRulePrompt] = useState('');
  const [generating, setGenerating]       = useState(false);
  const [genError, setGenError]           = useState<string | null>(null);

  // ── Fetch rules from backend ───────────────────────────────────────────────
  const fetchRules = useCallback(async () => {
    try {
      const res = await fetch(`${BACKEND}/api/automation/rules`, { headers: { 'Content-Type': 'application/json', 'x-maa-access-key': MAA_CONSTANTS.MAA_ACCESS_KEY } });
      if (res.ok) { const d = await res.json(); if (d.rules?.length) setRules(d.rules); }
    } catch { /* backend unavailable — keep fallback */ }
    setLoading(false);
  }, []);

  const fetchLogs = useCallback(async () => {
    try {
      const res = await fetch(`${BACKEND}/api/automation/logs`, { headers: { 'x-maa-access-key': MAA_ACCESS_KEY } });
      if (res.ok) { const d = await res.json(); setLogs(d.logs || []); }
    } catch { /* silent */ }
  }, []);

  useEffect(() => { fetchRules(); fetchLogs(); }, [fetchRules, fetchLogs]);

  // ── Toggle rule on/off ─────────────────────────────────────────────────────
  const toggleRule = async (rule: AutomationRule) => {
    const next: RuleStatus = rule.status === 'active' ? 'paused' : 'active';
    setRules(prev => prev.map(r => r.id === rule.id ? { ...r, status: next } : r));
    try {
      await fetch(`${BACKEND}/api/automation/rules/${rule.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: next }),
      });
    } catch { /* optimistic update kept */ }
  };

  // ── Manual trigger ─────────────────────────────────────────────────────────
  const runNow = async (ruleId: string) => {
    setRunning(ruleId);
    try {
      await fetch(`${BACKEND}/api/automation/run`, {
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
      const res = await fetch(`${BACKEND}/api/automation/rules`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          description: newRulePrompt,
          model: 'meta/llama-3.1-70b-instruct',  // spec: llama-3.1 → automation logic
        }),
      });
      if (!res.ok) throw new Error(`Error ${res.status}`);
      const d = await res.json();
      if (d.rule) setRules(prev => [d.rule, ...prev]);
      setNewRulePrompt('');
    } catch (e) {
      setGenError(e instanceof Error ? e.message : 'Generation failed — try again.');
    }
    setGenerating(false);
  };

  return (
    <div
      className="fixed inset-0 h-screen w-full overflow-hidden bg-transparent"
      style={{ fontFamily: "'Electric-Blue', sans-serif", transform: 'scale(0.78)', transformOrigin: 'top left', width: 'calc(100% / 0.78)', height: 'calc(100% / 0.78)' }}
    >
      {/* Background */}
      <div className="absolute inset-0 z-0 bg-cover bg-center bg-no-repeat"
        style={{ backgroundImage: "url('https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/22.jpg')", backgroundSize: 'cover' }} />

      {/* Sidebar Placeholder */}
      <div className="absolute left-0 top-0 bottom-0 w-20 z-20 flex flex-col items-center justify-center gap-8">
        <div className="w-12 h-12 rounded-xl bg-white/10 backdrop-blur-[2px] border border-white/20 flex items-center justify-center">
          <Menu size={20} className="text-[#7ce0a0]" />
        </div>
      </div>

      {/* Content */}
      <div className="absolute inset-0 z-10 overflow-y-auto">
        <div className="flex justify-center min-h-full">
          <div className="flex flex-col w-full max-w-[1600px] mx-auto gap-8 px-8 pt-20 pb-8 pl-28">

            {/* Header */}
            <div className="flex flex-col items-center border-b border-white/20 pb-6">
              <h1 className="text-4xl font-black tracking-widest uppercase italic text-[#F8FAFC] flex items-center gap-4">
                <Cpu className="text-[#7ce0a0]" size={36} /> Autonomous Layer
              </h1>
              <div className="flex gap-4 mt-3">
                <div className="flex items-center gap-2 bg-[#7ce0a0]/20 border border-[#7ce0a0]/30 px-4 py-2 rounded-full">
                  <div className="w-2 h-2 rounded-full bg-[#7ce0a0] animate-pulse" />
                  <span className="text-[10px] font-black text-[#7ce0a0] uppercase tracking-widest">Master Engine Online · llama-3.1 Automation Core</span>
                </div>
              </div>
            </div>

            {/* AI Rule Generator */}
            <div className="bg-white/5 border border-[#7ce0a0]/20 rounded-2xl p-5">
              <p className="text-[10px] font-black text-[#7ce0a0] uppercase tracking-widest mb-3 flex items-center gap-2">
                <Zap size={12} /> Generate New Automation Rule · llama-3.1-70b
              </p>
              <div className="flex gap-3">
                <input
                  value={newRulePrompt}
                  onChange={e => setNewRulePrompt(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && generateRule()}
                  placeholder="Describe a rule... e.g. 'Pause any ad with CTR below 0.8% after 500 impressions'"
                  className="flex-1 bg-white/8 border border-white/15 rounded-xl px-4 py-2.5 text-sm text-white placeholder:text-white/25 outline-none focus:border-[#7ce0a0]/40 transition-colors"
                />
                <button
                  onClick={generateRule}
                  disabled={generating || !newRulePrompt.trim()}
                  className="px-5 py-2.5 bg-[#7ce0a0]/15 border border-[#7ce0a0]/30 rounded-xl text-[#7ce0a0] text-xs font-black uppercase tracking-wider hover:bg-[#7ce0a0]/25 transition-all disabled:opacity-40 flex items-center gap-2"
                >
                  {generating ? <Loader size={14} className="animate-spin" /> : <Plus size={14} />}
                  Generate
                </button>
              </div>
              {genError && <p className="text-red-400 text-[10px] mt-2">{genError}</p>}
            </div>

            {/* Rules Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {rules.map(rule => (
                <div key={rule.id} className="bg-white/10 backdrop-blur-[2px] border border-white/20 rounded-2xl p-6 hover:bg-white/15 transition-all group">
                  <div className="flex justify-between items-start mb-5">
                    <div className={`p-2.5 rounded-xl ${rule.status === 'active' ? 'bg-[#7ce0a0]/20 text-[#7ce0a0]' : 'bg-white/10 text-white/30'}`}>
                      <Zap size={18} />
                    </div>
                    <div className="flex gap-2">
                      <button
                        onClick={() => toggleRule(rule)}
                        className="p-1.5 bg-white/10 rounded-lg hover:bg-white/20"
                        title={rule.status === 'active' ? 'Pause' : 'Activate'}
                      >
                        {rule.status === 'active' ? <Pause size={12} /> : <Play size={12} />}
                      </button>
                      <button
                        onClick={() => runNow(rule.id)}
                        disabled={running === rule.id}
                        className="p-1.5 bg-white/10 rounded-lg hover:bg-white/20 disabled:opacity-40"
                        title="Run now"
                      >
                        {running === rule.id ? <Loader size={12} className="animate-spin" /> : <RefreshCcw size={12} />}
                      </button>
                    </div>
                  </div>
                  <h3 className="text-sm font-black uppercase text-[#F8FAFC] mb-1 tracking-wide">{rule.name}</h3>
                  <p className="text-xs text-[#E0F7FA]/70 leading-relaxed mb-2">{rule.description}</p>
                  <p className="text-[9px] font-mono text-white/30 mb-4 truncate" title={rule.trigger_condition}>
                    ⚡ {rule.trigger_condition}
                  </p>
                  <div className="flex justify-between items-center border-t border-white/15 pt-4">
                    <span className={`text-[9px] font-black uppercase px-2 py-1 rounded-full border ${STATUS_STYLE[rule.status]}`}>
                      {rule.status}
                    </span>
                    <span className="text-[10px] font-mono text-[#E0F7FA]/50 uppercase">
                      {rule.run_count_today.toLocaleString()} runs today
                    </span>
                  </div>
                </div>
              ))}
            </div>

            {/* Execution Log */}
            {logs.length > 0 && (
              <div className="bg-white/5 border border-white/10 rounded-2xl p-5">
                <p className="text-[10px] font-black text-white/40 uppercase tracking-widest mb-3 flex items-center gap-2">
                  <Shield size={12} /> Execution Log
                </p>
                <div className="space-y-2 max-h-48 overflow-y-auto">
                  {logs.map(log => (
                    <div key={log.id} className="flex items-center gap-3 text-[10px] font-mono">
                      {OUTCOME_ICON[log.outcome]}
                      <span className="text-white/50">{new Date(log.executed_at).toLocaleTimeString()}</span>
                      <span className="text-white/70">{log.rule_name}</span>
                      <span className="text-white/40 truncate">{log.detail}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

          </div>
        </div>
      </div>
    </div>
  );
}
