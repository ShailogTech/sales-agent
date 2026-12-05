import { useState } from 'react';
import { EmptyState, LoadError, Skeleton, toast } from '../components/feedback';
import { Chip, PageHeader } from '../components/ui';
import {
  getNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '../lib/api';
import { fmtDateTime, fmtNumber } from '../lib/format';
import { useAsync } from '../lib/hooks';
import { navigate } from '../lib/router';
import type { PageKey, WorkspaceNotificationItem } from '../lib/types';

export function NotificationsPage() {
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [version, setVersion] = useState(0);

  const loaded = useAsync(() => getNotifications(unreadOnly), [unreadOnly, version]);

  const handleMarkAll = async () => {
    const res = await markAllNotificationsRead();
    if (!res.ok) return toast.error(res.error);
    toast.success(`Marked ${fmtNumber(res.data.updated)} notifications read.`);
    setVersion((v) => v + 1);
  };

  const openItem = async (item: WorkspaceNotificationItem) => {
    if (!item.isRead) {
      await markNotificationRead(item.id);
      setVersion((v) => v + 1);
    }
    if (item.linkPage) {
      navigate(item.linkPage as PageKey, item.linkSub || '');
    }
  };

  return (
    <div className="page">
      <PageHeader
        title="Notifications Center"
        subtitle={`Real-time alerts from prospect replies, inbound OpenWA WhatsApp messages, booked calendar meetings, and Process Automation triggers (${fmtNumber(loaded.data?.unreadCount ?? 0)} unread).`}
        actions={
          <button
            type="button"
            className="btn"
            disabled={!loaded.data?.unreadCount}
            onClick={() => void handleMarkAll()}
          >
            Mark all read
          </button>
        }
      />

      <section className="panel">
        <div className="crm-toolbar-row">
          <div className="crm-filter-pills">
            <button
              type="button"
              className={`btn btn-sm${!unreadOnly ? ' btn-primary' : ' btn-ghost'}`}
              onClick={() => setUnreadOnly(false)}
            >
              All notifications
            </button>
            <button
              type="button"
              className={`btn btn-sm${unreadOnly ? ' btn-primary' : ' btn-ghost'}`}
              onClick={() => setUnreadOnly(true)}
            >
              Unread only ({fmtNumber(loaded.data?.unreadCount ?? 0)})
            </button>
          </div>
        </div>

        {loaded.loading && !loaded.data ? (
          <Skeleton rows={4} height={58} />
        ) : loaded.error ? (
          <LoadError message={loaded.error} onRetry={loaded.reload} />
        ) : !loaded.data?.items.length ? (
          <EmptyState title={unreadOnly ? 'Zero unread alerts' : 'No notifications yet'}>
            Incoming replies, WhatsApp messages, booked meetings, and trigger alerts show up here as your campaigns run.
          </EmptyState>
        ) : (
          <div className="crm-list-stack">
            {loaded.data.items.map((item) => (
              <article
                key={item.id}
                className={`task-card crm-notif-card${item.isRead ? ' is-read' : ' is-unread'}`}
              >
                <div className="crm-card-row">
                  <strong>{item.title}</strong>
                  <Chip
                    tone={
                      item.kind === 'meeting' || item.kind === 'reply'
                        ? 'success'
                        : item.kind === 'whatsapp' || item.kind === 'trigger'
                          ? 'accent'
                          : 'neutral'
                    }
                  >
                    {item.kind}
                  </Chip>
                  <small className="muted" style={{ marginLeft: 'auto' }}>
                    {fmtDateTime(item.createdAt)}
                  </small>
                </div>
                {item.body && <p style={{ margin: '6px 0 10px' }}>{item.body}</p>}
                <div className="task-actions">
                  {item.linkPage && (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => void openItem(item)}
                    >
                      Open
                    </button>
                  )}
                  {!item.isRead && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={async () => {
                        await markNotificationRead(item.id);
                        setVersion((v) => v + 1);
                      }}
                    >
                      Mark read
                    </button>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
