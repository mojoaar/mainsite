import type { Metadata } from 'next';
import { requireAdminOrRedirect } from '../../../../auth/require-admin';
import { DeleteButton } from '../../../../components/admin/DeleteButton';
import { MessageReadButton } from '../../../../components/admin/MessageReadButton';
import { listContactMessages } from '../../../../services/contact';
import { deleteMessageAction } from '../actions/messages';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: 'Messages' };

function formatDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toISOString().replace('T', ' ').slice(0, 16);
}

export default async function AdminMessagesPage() {
  await requireAdminOrRedirect();
  const messages = listContactMessages();
  const unread = messages.filter((message) => message.readAt === null).length;

  return (
    <div className="admin-page">
      <div className="admin-page__head">
        <div>
          <h1>Messages</h1>
          <p className="admin-muted">
            {messages.length} total, {unread} unread.
          </p>
        </div>
      </div>

      <section className="admin-card" aria-labelledby="messages-list-heading">
        <h2 id="messages-list-heading">Contact messages</h2>
        {messages.length === 0 ? (
          <p className="admin-muted">No messages yet.</p>
        ) : (
          <div className="admin-message-list">
            {messages.map((message) => {
              const read = message.readAt !== null;
              return (
                <article
                  key={message.id}
                  className={
                    read
                      ? 'admin-message'
                      : 'admin-message admin-message--unread'
                  }
                  data-testid="message-row"
                >
                  <header className="admin-message__head">
                    <div>
                      <strong>{message.name}</strong>{' '}
                      <a href={`mailto:${message.email}`}>{message.email}</a>
                    </div>
                    <div className="admin-message__meta">
                      <span className="admin-badge">
                        {message.locale.toUpperCase()}
                      </span>
                      <span className="admin-badge">
                        {read ? 'Read' : 'Unread'}
                      </span>
                      <time dateTime={message.createdAt}>
                        {formatDate(message.createdAt)}
                      </time>
                    </div>
                  </header>
                  <p className="admin-message__body">{message.message}</p>
                  <div className="admin-row-actions">
                    <MessageReadButton
                      id={message.id}
                      read={read}
                      name={message.name}
                    />
                    <DeleteButton
                      action={deleteMessageAction}
                      id={message.id}
                      name={message.name}
                    />
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
