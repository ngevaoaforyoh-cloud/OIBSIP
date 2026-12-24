import { useCallback, useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import {
  MessageCircle,
  X,
  Send,
  Headphones,
  LoaderCircle,
  ArrowLeft,
  Minus
} from 'lucide-react';

import { api, toApiError, SOCKET_URL } from '../api';

const GUEST_STORAGE_KEY = 'palashGuestSupport';
const REGISTERED_STORAGE_KEY = 'palashCustomerSupport';

export default function CustomerSupportChat({ user }) {
  const [isOpen, setIsOpen] = useState(false);
  const [identity, setIdentity] = useState(null);
  const [conversation, setConversation] = useState(null);
  const [messages, setMessages] = useState([]);
  const [name, setName] = useState(user?.name || '');
  const [email, setEmail] = useState(user?.email || '');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [liveConnected, setLiveConnected] = useState(false);

  const socketRef = useRef(null);
  const messagesEndRef = useRef(null);
  const conversationRef = useRef(null);

  const isRegistered = Boolean(user);

  const saveMessages = useCallback((incoming) => {
    setMessages(current => {
      const combined = [...current];

      incoming.forEach(item => {
        if (!combined.some(existing => existing._id === item._id)) {
          combined.push(item);
        }
      });

      return combined.sort(
        (a, b) => new Date(a.createdAt) - new Date(b.createdAt)
      );
    });
  }, []);

  const loadMessages = useCallback(async (activeIdentity) => {
    if (!activeIdentity?.conversationId) return;

    try {
      let result;

      if (activeIdentity.type === 'guest') {
        result = await api(
          `/support/guest/${activeIdentity.conversationId}/messages`,
          {
            headers: {
              'x-guest-access-token': activeIdentity.accessToken
            }
          }
        );
      } else {
        result = await api(
          `/support/conversations/${activeIdentity.conversationId}/messages`
        );
      }

      saveMessages(result.messages || []);
      if (result.conversation) {
  setConversation(result.conversation);
}
    } catch (err) {
      setError(toApiError(err));
    }
  }, [saveMessages]);

  const connectSocket = useCallback((activeIdentity) => {
    if (!activeIdentity) return;

    socketRef.current?.disconnect();

    const socket = io(SOCKET_URL, {
      withCredentials: true,
      reconnection: true,
      reconnectionAttempts: Infinity,
      auth: activeIdentity.type === 'guest'
        ? {
            type: 'guest',
            conversationId: activeIdentity.conversationId,
            accessToken: activeIdentity.accessToken
          }
        : {}
    });

    socketRef.current = socket;

    socket.on('connect', () => {
  setLiveConnected(true);

  if (activeIdentity.type === 'registered') {
    socket.emit(
      'support:join',
      activeIdentity.conversationId,
      (response) => {
        if (!response?.success) {
          console.error('[Customer Support] Could not join conversation.');
        }
      }
    );
  }
});

    socket.on('disconnect', () => {
      setLiveConnected(false);
    });

    socket.on('connect_error', (err) => {
      setLiveConnected(false);
      console.error('[Customer Support] Socket error:', err.message);
    });

    socket.on('support:message', (event) => {
      if (
        event?.conversationId === activeIdentity.conversationId &&
        event.message
      ) {
        saveMessages([event.message]);
      }
    });

    socket.on('support:status-updated', (event) => {
      if (event?.conversationId === activeIdentity.conversationId) {
        setConversation(current =>
          current ? { ...current, status: event.status } : current
        );
      }
    });

    return socket;
  }, [saveMessages]);

  const initializeChat = useCallback(async () => {
    setLoading(true);
    setError('');

    try {
      let activeIdentity = null;

      if (isRegistered) {
        const result = await api('/support/conversations');

        let activeConversation = result.conversations?.find(
          item => item.status === 'open'
        );

        if (!activeConversation) {
          const created = await api('/support/conversations', {
            method: 'POST'
          });

          activeConversation = created.conversation;
        }

        activeIdentity = {
          type: 'registered',
          conversationId: activeConversation._id
        };

        localStorage.setItem(
          REGISTERED_STORAGE_KEY,
          JSON.stringify(activeIdentity)
        );
      } else {
        const saved = localStorage.getItem(GUEST_STORAGE_KEY);

        if (saved) {
          try {
            const parsed = JSON.parse(saved);

            if (
              parsed?.conversationId &&
              parsed?.accessToken
            ) {
              activeIdentity = {
                type: 'guest',
                conversationId: parsed.conversationId,
                accessToken: parsed.accessToken
              };
            }
          } catch {
            localStorage.removeItem(GUEST_STORAGE_KEY);
          }
        }
      }

      if (!activeIdentity) {
        setIdentity(null);
        return;
      }

      setIdentity(activeIdentity);

      if (activeIdentity.type === 'registered') {
        const conversations = await api('/support/conversations');

        const activeConversation = conversations.conversations?.find(
          item => item._id === activeIdentity.conversationId
        );

        setConversation(activeConversation || null);
      }

      if (activeIdentity.type === 'guest') {
        await loadMessages(activeIdentity);
      } else {
        await loadMessages(activeIdentity);
      }

      connectSocket(activeIdentity);

    } catch (err) {
      setError(toApiError(err));
    } finally {
      setLoading(false);
    }
  }, [isRegistered, connectSocket, loadMessages]);

  useEffect(() => {
    if (isOpen) initializeChat();
  }, [isOpen, initializeChat]);

  useEffect(() => {
    conversationRef.current = conversation;
  }, [conversation]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({
      behavior: 'smooth'
    });
  }, [messages]);

  useEffect(() => {
    return () => {
      socketRef.current?.disconnect();
    };
  }, []);

  async function startGuestChat(event) {
    event.preventDefault();

    setLoading(true);
    setError('');

    try {
      const result = await api('/support/guest', {
        method: 'POST',
        body: JSON.stringify({
          name,
          email
        })
      });

      const activeIdentity = {
        type: 'guest',
        conversationId: result.conversation.id,
        accessToken: result.accessToken
      };

      localStorage.setItem(
        GUEST_STORAGE_KEY,
        JSON.stringify(activeIdentity)
      );

      setIdentity(activeIdentity);
      setConversation(result.conversation);
      setMessages([]);

      connectSocket(activeIdentity);

    } catch (err) {
      setError(toApiError(err));
    } finally {
      setLoading(false);
    }
  }

  async function sendMessage(event) {
    event.preventDefault();

    const cleanMessage = message.trim();

    if (!cleanMessage || !identity || sending) return;

    setSending(true);
    setError('');

    try {
      let result;

      const path = identity.type === 'guest'
        ? `/support/guest/${identity.conversationId}/messages`
        : `/support/conversations/${identity.conversationId}/messages`;

      const options = {
        method: 'POST',
        body: JSON.stringify({
          message: cleanMessage
        })
      };

      if (identity.type === 'guest') {
        options.headers = {
          'x-guest-access-token': identity.accessToken
        };
      }

      result = await api(path, options);

      if (result.message && result.data) {
        saveMessages([result.data]);
      }

      setMessage('');

    } catch (err) {
      setError(toApiError(err));
    } finally {
      setSending(false);
    }
  }

  const chatClosed = conversation?.status === 'closed';

  return (
    <>
      {!isOpen && (
        <button
          type="button"
          className="customer-chat-launcher"
          onClick={() => setIsOpen(true)}
          aria-label="Open customer support chat"
        >
          <MessageCircle size={25} />
          <span className="customer-chat-launcher-label">
            Need help?
          </span>
        </button>
      )}

      {isOpen && (
        <section
          className="customer-chat-window"
          aria-label="Palash Pizza customer support"
        >
          <header className="customer-chat-header">
            <div className="customer-chat-brand">
              <span className="customer-chat-icon">
                <Headphones size={21} />
              </span>

              <div>
                <strong>Palash Pizza Support</strong>
                <small>
                  <span className={liveConnected ? 'online-dot' : ''} />
                  {liveConnected ? 'Online now' : 'Connecting...'}
                </small>
              </div>
            </div>

            <div className="customer-chat-controls">
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                aria-label="Minimize chat"
              >
                <Minus size={19} />
              </button>

              <button
                type="button"
                onClick={() => setIsOpen(false)}
                aria-label="Close chat"
              >
                <X size={19} />
              </button>
            </div>
          </header>

          <div className="customer-chat-body">
            {loading ? (
              <div className="customer-chat-loading">
                <LoaderCircle className="support-spinner" size={25} />
                <p>Connecting to support...</p>
              </div>
            ) : !identity ? (
              <div className="customer-chat-welcome">
                <span className="customer-chat-welcome-icon">
                  <Headphones size={28} />
                </span>

                <h3>How can we help?</h3>

                <p>
                  Have a question about your pizza, delivery,
                  or order? Our support team is ready to help.
                </p>

                {!isRegistered && (
                  <form
                    className="customer-chat-form"
                    onSubmit={startGuestChat}
                  >
                    <label>
                      Your name
                      <input
                        required
                        minLength={1}
                        maxLength={80}
                        value={name}
                        onChange={event => setName(event.target.value)}
                        placeholder="Enter your name"
                      />
                    </label>

                    <label>
                      Email address
                      <input
                        required
                        type="email"
                        value={email}
                        onChange={event => setEmail(event.target.value)}
                        placeholder="Enter your email"
                      />
                    </label>

                    <button
                      type="submit"
                      disabled={loading}
                      className="customer-chat-start"
                    >
                      Start conversation
                    </button>
                  </form>
                )}

                {isRegistered && (
                  <button
                    type="button"
                    className="customer-chat-start"
                    onClick={initializeChat}
                  >
                    Start conversation
                  </button>
                )}
              </div>
            ) : (
              <>
                <div className="customer-chat-intro">
                  <strong>Welcome to Palash Pizza!</strong>
                  <p>Send us a message. We'll get back to you shortly.</p>
                </div>

                <div className="customer-chat-messages">
                  {messages.length === 0 ? (
                    <div className="customer-chat-empty">
                      Your conversation starts here.
                    </div>
                  ) : (
                    messages.map(item => (
                      <div
                        key={item._id}
                        className={`customer-chat-message ${
                          item.senderType === 'customer'
                            ? 'mine'
                            : 'theirs'
                        }`}
                      >
                        <div>
                          <p>{item.message}</p>
                          <small>
                            {new Date(item.createdAt).toLocaleTimeString(
                              [],
                              {
                                hour: '2-digit',
                                minute: '2-digit'
                              }
                            )}
                          </small>
                        </div>
                      </div>
                    ))
                  )}

                  <div ref={messagesEndRef} />
                </div>

                {chatClosed ? (
                  <div className="customer-chat-closed">
                    This conversation has been closed by our support team.
                  </div>
                ) : (
                  <form
                    className="customer-chat-send-form"
                    onSubmit={sendMessage}
                  >
                    <textarea
                      value={message}
                      onChange={event => setMessage(event.target.value)}
                      placeholder="Type your message..."
                      rows={2}
                      maxLength={2000}
                    />

                    <button
                      type="submit"
                      disabled={!message.trim() || sending}
                      aria-label="Send message"
                    >
                      {sending ? (
                        <LoaderCircle className="support-spinner" />
                      ) : (
                        <Send size={18} />
                      )}
                    </button>
                  </form>
                )}
              </>
            )}

            {error && (
              <p className="customer-chat-error" role="alert">
                {error}
              </p>
            )}
          </div>
        </section>
      )}
    </>
  );
}