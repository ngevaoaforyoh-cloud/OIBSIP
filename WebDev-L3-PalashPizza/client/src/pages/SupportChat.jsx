import { useCallback, useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { SOCKET_URL } from '../api';
import {
  MessageCircle,
  Search,
  RefreshCw,
  UserRound,
  Users,
  Clock3,
  Inbox
} from 'lucide-react';
import { api, toApiError } from '../api';
import '../support.css';

export default function SupportChat() {
    const selectedConversationIdRef = useRef(null);
    const [liveConnected, setLiveConnected] = useState(false);
  const [conversations, setConversations] = useState([]);
  const [selectedConversation, setSelectedConversation] = useState(null);

  const [messages, setMessages] = useState([]);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [reply, setReply] = useState('');
  const [sending, setSending] = useState(false);
  const [messageError, setMessageError] = useState('');
  const loadMessages = useCallback(async (conversationId) => {
  if (!conversationId) return;

  try {
    setMessagesLoading(true);
    setMessageError('');

    const data = await api(
      `/support/admin/conversations/${conversationId}/messages`
    );

    setMessages(data.messages || []);
  } catch (err) {
    setMessageError(toApiError(err));
  } finally {
    setMessagesLoading(false);
  }
}, []);

const sendReply = async (event) => {
  event.preventDefault();

  const message = reply.trim();

  if (!message || !selectedConversation?._id || sending) return;

  try {
    setSending(true);
    setMessageError('');

    const data = await api(
      `/support/admin/conversations/${selectedConversation._id}/messages`,
      {
        method: 'POST',
        body: JSON.stringify({ message })
      }
    );

    setMessages(current => [...current, data.data]);
    setReply('');

    await loadConversations();
  } catch (err) {
    setMessageError(toApiError(err));
  } finally {
    setSending(false);
  }
};
const updateStatus = async () => {
  if (!selectedConversation?._id) return;

  const newStatus =
    selectedConversation.status === 'open' ? 'closed' : 'open';

  try {
    setMessageError('');

    await api(
      `/support/admin/conversations/${selectedConversation._id}/status`,
      {
        method: 'PATCH',
        body: JSON.stringify({ status: newStatus })
      }
    );

    await loadConversations();
  } catch (err) {
    setMessageError(toApiError(err));
  }
};
  const [statusFilter, setStatusFilter] = useState('open');
  const [customerFilter, setCustomerFilter] = useState('');
  const [search, setSearch] = useState('');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [pagination, setPagination] = useState({
    page: 1,
    limit: 20,
    total: 0,
    totalPages: 0
  });

  const loadConversations = useCallback(async () => {
    try {
      setError('');
      setLoading(true);

      const params = new URLSearchParams({
        page: '1',
        limit: '20'
      });

      if (statusFilter) params.set('status', statusFilter);
      if (customerFilter) params.set('customerType', customerFilter);

      const data = await api(
        `/support/admin/conversations?${params.toString()}`
      );

      setConversations(data.conversations || []);
      setPagination(data.pagination || {
        page: 1,
        limit: 20,
        total: 0,
        totalPages: 0
      });

      setSelectedConversation(current => {
        if (!current) return null;

        return (data.conversations || []).find(
          item => item._id === current._id
        ) || null;
      });
    } catch (err) {
      setError(toApiError(err));
    } finally {
      setLoading(false);
    }
  }, [statusFilter, customerFilter]);
  // Keep track of the currently selected conversation.
useEffect(() => {
  selectedConversationIdRef.current =
    selectedConversation?._id || null;
}, [selectedConversation?._id]);

// Establish the administrator's live support connection.
useEffect(() => {
  const socket = io(SOCKET_URL, {
    withCredentials: true,
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 5000,
  });

  socket.on('connect', () => {
    setLiveConnected(true);
    console.log('[Support] Live connection established.');
  });

  socket.on('disconnect', () => {
    setLiveConnected(false);
    console.log('[Support] Live connection disconnected.');
  });

  socket.on('connect_error', (error) => {
    setLiveConnected(false);
    console.error('[Support] Connection failed:', error.message);
  });

  socket.on('support:conversation-updated', (event) => {
    loadConversations();

    if (
      event?.conversationId &&
      event.conversationId === selectedConversationIdRef.current
    ) {
      loadMessages(event.conversationId);
    }
  });

  return () => {
    socket.disconnect();
  };
}, [loadConversations, loadMessages]);

  useEffect(() => {
    loadConversations();
  }, [loadConversations]);
  useEffect(() => {
  if (selectedConversation?._id) {
    setMessages([]);
    setReply('');
    loadMessages(selectedConversation._id);
  } else {
    setMessages([]);
  }
}, [selectedConversation?._id, loadMessages]);

  const filteredConversations = conversations.filter(conversation => {
    const customerName =
      conversation.customer?.name ||
      conversation.guest?.name ||
      'Unknown customer';

    const customerEmail =
      conversation.customer?.email ||
      conversation.guest?.email ||
      '';

    const query = search.trim().toLowerCase();

    return (
      customerName.toLowerCase().includes(query) ||
      customerEmail.toLowerCase().includes(query) ||
      (conversation.lastMessage || '').toLowerCase().includes(query)
    );
  });

  const getCustomerName = conversation =>
    conversation.customer?.name ||
    conversation.guest?.name ||
    'Unknown customer';

  const getCustomerEmail = conversation =>
    conversation.customer?.email ||
    conversation.guest?.email ||
    'No email available';

  const formatDate = date => {
    if (!date) return '';

    return new Date(date).toLocaleString(undefined, {
      dateStyle: 'short',
      timeStyle: 'short'
    });
  };

  return (
    <section className="support-dashboard">
      <div className="support-heading">
        <div>
          <span className="support-eyebrow">CUSTOMER SERVICE</span>
          <h2>Support inbox</h2>
          <p>Manage customer questions and support conversations.</p>
        </div>

        <button
          type="button"
          className="support-refresh"
          onClick={loadConversations}
          disabled={loading}
        >
          <RefreshCw size={17} />
          Refresh
        </button>
      </div>

      <div className="support-summary">
        <div className="support-summary-card">
          <MessageCircle size={21} />
          <div>
            <strong>{pagination.total}</strong>
            <span>Conversations</span>
          </div>
        </div>

        <div className="support-summary-card">
          <Inbox size={21} />
          <div>
            <strong>
              {conversations.filter(item => item.unreadByAdmin > 0).length}
            </strong>
            <span>Unread conversations</span>
          </div>
        </div>
      </div>

      <div className="support-workspace">
        <aside className="support-list-panel">
          <div className="support-list-heading">
            <h3>Conversations</h3>
            <span>{filteredConversations.length}</span>
          </div>

          <div className="support-search">
            <Search size={17} />
            <input
              type="search"
              placeholder="Search customers or messages..."
              value={search}
              onChange={event => setSearch(event.target.value)}
            />
          </div>

          <div className="support-filters">
            <select
              value={statusFilter}
              onChange={event => setStatusFilter(event.target.value)}
              aria-label="Filter by conversation status"
            >
              <option value="open">Open conversations</option>
              <option value="closed">Closed conversations</option>
              <option value="">All conversations</option>
            </select>

            <select
              value={customerFilter}
              onChange={event => setCustomerFilter(event.target.value)}
              aria-label="Filter by customer type"
            >
              <option value="">All customers</option>
              <option value="guest">Guest customers</option>
              <option value="registered">Registered customers</option>
            </select>
          </div>

          {error && (
            <div className="support-error" role="alert">
              {error}
            </div>
          )}

          <div className="support-conversation-list">
            {loading ? (
              <div className="support-empty">
                <RefreshCw className="support-spinner" size={24} />
                <p>Loading conversations...</p>
              </div>
            ) : filteredConversations.length === 0 ? (
              <div className="support-empty">
                <Inbox size={30} />
                <p>No conversations found.</p>
              </div>
            ) : (
              filteredConversations.map(conversation => {
                const active =
                  selectedConversation?._id === conversation._id;

                return (
                  <button
                    type="button"
                    key={conversation._id}
                    className={`support-conversation ${
                      active ? 'active' : ''
                    }`}
                    onClick={() => setSelectedConversation(conversation)}
                  >
                    <span className="support-avatar">
                      <UserRound size={20} />
                    </span>

                    <span className="support-conversation-details">
                      <span className="support-customer-name">
                        {getCustomerName(conversation)}
                      </span>

                      <span className="support-last-message">
                        {conversation.lastMessage || 'No messages yet'}
                      </span>

                      <span className="support-conversation-meta">
                        <span>
                          <Clock3 size={12} />
                          {formatDate(conversation.lastMessageAt)}
                        </span>

                        <span>
                          {conversation.customerType === 'guest'
                            ? 'Guest'
                            : 'Registered'}
                        </span>
                      </span>
                    </span>

                    {conversation.unreadByAdmin > 0 && (
                      <span className="support-unread">
                        {conversation.unreadByAdmin}
                      </span>
                    )}
                  </button>
                );
              })
            )}
          </div>

          <div className="support-list-footer">
            <span>
              {pagination.total} total conversations
            </span>
          </div>
        </aside>

        <main className="support-chat-panel">
  {selectedConversation ? (
    <>
      <div className="support-chat-header">
        <div>
          <h3>{getCustomerName(selectedConversation)}</h3>
          <p>{getCustomerEmail(selectedConversation)}</p>
        </div>

        <div className="support-header-actions">
  <span className={`support-status ${selectedConversation.status}`}>
    {selectedConversation.status}
  </span>

  <button
    type="button"
    className="support-status-button"
    onClick={updateStatus}
  >
    {selectedConversation.status === 'open'
      ? 'Close conversation'
      : 'Reopen conversation'}
  </button>
</div>
      </div>

      <div className="support-messages">
        {messagesLoading ? (
          <p className="support-message-state">
            Loading messages...
          </p>
        ) : messageError ? (
          <p className="support-error">{messageError}</p>
        ) : messages.length === 0 ? (
          <p className="support-message-state">
            No messages in this conversation yet.
          </p>
        ) : (
          messages.map(message => (
            <div
              key={message._id}
              className={`support-message ${
                message.senderType === 'admin' ? 'admin' : 'customer'
              }`}
            >
              <div className="support-message-bubble">
                <p>{message.message}</p>
                <small>
                  {new Date(message.createdAt).toLocaleString()}
                </small>
              </div>
            </div>
          ))
        )}
      </div>

      {selectedConversation.status === 'open' ? (
        <form className="support-reply-form" onSubmit={sendReply}>
          <textarea
            value={reply}
            onChange={event => setReply(event.target.value)}
            placeholder="Write your reply..."
            maxLength={2000}
            rows={3}
          />

          <button
            type="submit"
            disabled={!reply.trim() || sending}
          >
            {sending ? 'Sending...' : 'Send Reply'}
          </button>
        </form>
      ) : (
        <div className="support-closed-notice">
          This conversation is closed.
        </div>
      )}
    </>
  ) : (
    <div className="support-chat-empty">
      <Users size={45} />
      <h3>Select a conversation</h3>
      <p>Choose a customer from the left to view their messages.</p>
    </div>
  )}
</main>
      </div>
    </section>
  );
}