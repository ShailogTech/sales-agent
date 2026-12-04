import { PageHeader } from '../components/ui';
import { navigate } from '../lib/router';
import { useWorkspaceStatus } from '../lib/status';
import type { TodoTab } from '../lib/types';
import { ApprovalsPage } from './ApprovalsPage';
import { RepliesPage } from './RepliesPage';
import { TasksPage } from './TasksPage';

const TABS: { key: TodoTab; label: string }[] = [
  { key: 'approvals', label: 'Approvals' },
  { key: 'replies', label: 'Replies' },
  { key: 'tasks', label: 'Tasks' },
];

/** TO DO — unified action center combining Approvals, Replies, and Tasks. */
export function TodoPage({ tab: rawTab }: { tab: string }) {
  const tab: TodoTab = TABS.some((t) => t.key === rawTab) ? (rawTab as TodoTab) : 'approvals';
  const { outreach } = useWorkspaceStatus();
  const counts: Partial<Record<TodoTab, number>> = {
    approvals: outreach?.drafts ?? 0,
    replies: outreach?.repliesNeedingAttention ?? 0,
  };

  return (
    <div className="page">
      <PageHeader
        title="To Do"
        subtitle="Approvals, prospect replies, and manual follow-up tasks — everything waiting on you."
      />

      <nav className="subtabs" aria-label="To Do sections">
        {TABS.map((t) => {
          const count = counts[t.key] ?? 0;
          return (
            <button
              key={t.key}
              className={`subtab${tab === t.key ? ' active' : ''}`}
              aria-current={tab === t.key ? 'page' : undefined}
              onClick={() => navigate('todo', t.key === 'approvals' ? '' : t.key)}
            >
              {t.label}
              {count > 0 && (
                <span className="nav-badge" style={{ marginLeft: 6 }}>
                  {count > 99 ? '99+' : count}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {tab === 'approvals' && <ApprovalsPage embedded />}
      {tab === 'replies' && <RepliesPage embedded />}
      {tab === 'tasks' && <TasksPage embedded />}
    </div>
  );
}
