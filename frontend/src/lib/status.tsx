import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { toast } from '../components/feedback';
import { errorMessage, getOutreachStatus, getPipelineStatus, runPipeline } from './api';
import { warmupAlerts } from './warmupApi';
import type { OutreachStatus, PipelineStatus } from './types';

/**
 * One live picture of the workspace for the whole shell (sidebar, top bar,
 * Home, Activity): autopilot on/off, whether a cycle is running right now,
 * worker heartbeat and the approval queue size. Polls every 15 s, every 3 s
 * while a cycle runs, and pauses while the tab is hidden.
 */

export interface FinishedSearchSummary {
  count: number;
  leadsCreated: number;
  draftsCreated: number;
}

interface WorkspaceStatus {
  pipeline: PipelineStatus | null;
  outreach: OutreachStatus | null;
  error: string | null;
  /** increments whenever a cycle finishes — pages put it in their reload deps */
  cycleVersion: number;
  finishedSearch: FinishedSearchSummary | null;
  warmupUnread: number;
  clearFinishedSearch: () => void;
  refresh: () => Promise<void>;
  /** Start a cycle in the background; resolves once the server accepted it. */
  startCycle: () => Promise<boolean>;
}

const Ctx = createContext<WorkspaceStatus | null>(null);

const IDLE_MS = 15_000;
const RUNNING_MS = 3_000;

export function WorkspaceStatusProvider({ children }: { children: ReactNode }) {
  const [pipeline, setPipeline] = useState<PipelineStatus | null>(null);
  const [outreach, setOutreach] = useState<OutreachStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cycleVersion, setCycleVersion] = useState(0);
  const [finishedSearch, setFinishedSearch] = useState<FinishedSearchSummary | null>(null);
  const [warmupUnread, setWarmupUnread] = useState(0);
  const wasRunning = useRef(false);
  const startedByMe = useRef(false);
  /** newest run id seen while idle — a finish only counts if a NEWER run shows up */
  const baseRunId = useRef(0);
  /** when we first saw "not running" while still waiting for the new run's record */
  const idleSince = useRef<number | null>(null);
  const kick = useRef<() => void>(() => undefined);

  const clearFinishedSearch = useCallback(() => setFinishedSearch(null), []);

  const refresh = useCallback(async () => {
    try {
      const [p, o, wu] = await Promise.all([
        getPipelineStatus(),
        getOutreachStatus(),
        warmupAlerts().then((a) => a.unread).catch(() => 0),
      ]);
      setPipeline(p);
      setOutreach(o);
      setWarmupUnread(wu);
      setError(null);
      const r = p.lastRun;
      if (!wasRunning.current) baseRunId.current = r?.id ?? 0;
      if (wasRunning.current && !p.cycleRunning) {
        if (r && r.id > baseRunId.current) {
          // a cycle just finished — tell the user what it produced
          setCycleVersion((v) => v + 1);
          if (startedByMe.current) {
            setFinishedSearch((prev) => ({
              count: (prev?.count ?? 0) + 1,
              leadsCreated: (prev?.leadsCreated ?? 0) + r.leadsCreated,
              draftsCreated: (prev?.draftsCreated ?? 0) + r.draftsCreated,
            }));
            startedByMe.current = false;
          }
          toast.success(
            `Search finished: ${r.leadsCreated} new compan${r.leadsCreated === 1 ? 'y' : 'ies'}, ${r.draftsCreated} email${r.draftsCreated === 1 ? '' : 's'} written.`,
          );
          wasRunning.current = false;
          idleSince.current = null;
        } else {
          // "not running" with no new run record is a stale poll (or the run failed
          // before saving one): keep waiting briefly, never report the previous run's numbers
          idleSince.current ??= Date.now();
          if (Date.now() - idleSince.current > 60_000) {
            wasRunning.current = false;
            idleSince.current = null;
          }
        }
      } else {
        if (p.cycleRunning) idleSince.current = null;
        wasRunning.current = p.cycleRunning;
      }
    } catch (e) {
      setError(errorMessage(e));
    }
  }, []);

  useEffect(() => {
    let timer = 0;
    let stopped = false;
    // ONE scheduler: every schedule() bumps the generation, so a tick that was
    // already awaiting a poll can't add a second timer after kick() replaced it
    let generation = 0;
    const schedule = (ms: number) => {
      window.clearTimeout(timer);
      const mine = ++generation;
      timer = window.setTimeout(() => void tick(mine), ms);
    };
    const tick = async (mine: number) => {
      if (mine !== generation || stopped) return;
      if (!document.hidden) await refresh();
      if (mine !== generation || stopped) return;
      schedule(wasRunning.current ? RUNNING_MS : IDLE_MS);
    };
    // restart the timer now (e.g. right after a cycle starts → fast polling)
    kick.current = () => {
      if (!stopped) schedule(RUNNING_MS);
    };
    schedule(0);
    const onVisible = () => {
      if (!document.hidden) void refresh();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      stopped = true;
      generation += 1;
      window.clearTimeout(timer);
      kick.current = () => undefined;
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [refresh]);

  const startCycle = useCallback(async () => {
    const res = await runPipeline();
    if (!res.ok) {
      toast.error(res.error);
      await refresh();
      return false;
    }
    wasRunning.current = true;
    startedByMe.current = true;
    toast.info('Searching for new companies. This usually takes 2 to 5 minutes.');
    await refresh();
    kick.current();
    return true;
  }, [refresh]);

  return (
    <Ctx.Provider
      value={{
        pipeline,
        outreach,
        error,
        cycleVersion,
        finishedSearch,
        warmupUnread,
        clearFinishedSearch,
        refresh,
        startCycle,
      }}
    >
      {children}
    </Ctx.Provider>
  );
}

export function useWorkspaceStatus(): WorkspaceStatus {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useWorkspaceStatus must be used inside WorkspaceStatusProvider');
  return ctx;
}
