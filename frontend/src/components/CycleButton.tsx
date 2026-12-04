import { isDemo } from '../lib/api';
import { elapsedClock } from '../lib/format';
import { useNow } from '../lib/hooks';
import { useWorkspaceStatus } from '../lib/status';

/** "Find new customers" — becomes a live "Searching… 1:42" while a search runs. */
export function CycleButton({ size = 'md' }: { size?: 'sm' | 'md' }) {
  const { pipeline, startCycle } = useWorkspaceStatus();
  const running = !!pipeline?.cycleRunning;
  const now = useNow(running);
  return (
    <button
      className={`btn btn-primary${size === 'sm' ? ' btn-sm' : ''}${running ? ' is-running' : ''}`}
      onClick={() => void startCycle()}
      disabled={running || !pipeline || isDemo()}
      aria-live="polite"
    >
      {running ? `Searching… ${elapsedClock(pipeline?.cycleStartedAt, now)}` : 'Find new customers'}
    </button>
  );
}
