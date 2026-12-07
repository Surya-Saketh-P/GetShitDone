import { useState } from 'react';
import { Check, Edit3, Send, X } from 'lucide-react';
import {
  ALL_CATEGORIES,
  type ChatMessage,
  type CoachParsedPayload,
  type ExtractedLeakDraft,
  type ExtractedTaskDraft,
  type TaskCategory,
} from '../types/domain';

interface CoachChatScreenProps {
  messages: ChatMessage[];
  isOnline: boolean;
  onSendMessage: (text: string) => Promise<void>;
  onConfirmCard: (
    messageId: string,
    tasks: ExtractedTaskDraft[],
    leaks: ExtractedLeakDraft[],
    edited: boolean,
  ) => Promise<void>;
  onRejectCard: (messageId: string) => Promise<void>;
  onOpenReview: () => void;
}

const QUICK_CHIPS = [
  { label: 'Log a task', text: 'Made my bed, gym 45 min, read 20 pages' },
  { label: 'How am I doing?', text: 'How am I doing?' },
  { label: 'Log with leak', text: 'Read 20 pages, but scrolled 60 min' },
];

export function CoachChatScreen({
  messages,
  isOnline,
  onSendMessage,
  onConfirmCard,
  onRejectCard,
  onOpenReview,
}: CoachChatScreenProps) {
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [draftTasks, setDraftTasks] = useState<ExtractedTaskDraft[]>([]);
  const [draftLeaks, setDraftLeaks] = useState<ExtractedLeakDraft[]>([]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || sending) return;
    setSending(true);
    setError(null);
    setInput('');
    try {
      await onSendMessage(trimmed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send message');
    } finally {
      setSending(false);
    }
  }

  function startEditing(msgId: string, parsed: CoachParsedPayload) {
    setEditingMsgId(msgId);
    setDraftTasks(parsed.tasks.map((t) => ({ ...t })));
    setDraftLeaks(parsed.leaks.map((l) => ({ ...l })));
  }

  return (
    <div>
      <div className="section-header">
        <h2 style={{ margin: 0, fontSize: '1.15rem' }}>AI Coach</h2>
        <button type="button" className="btn sm" onClick={onOpenReview}>
          Nightly Review →
        </button>
      </div>

      {!isOnline ? (
        <div className="card" style={{ borderColor: 'rgba(234, 179, 8, 0.5)' }}>
          <p className="small" style={{ margin: 0, color: 'var(--warning)' }}>
            Offline mode: AI extraction requires the API connection. You can still log tasks & leaks
            manually on Today, or send messages once back online.
          </p>
        </div>
      ) : null}

      <div className="chip-row" style={{ marginBottom: 12 }}>
        {QUICK_CHIPS.map((chip) => (
          <button
            key={chip.label}
            type="button"
            className="chip"
            onClick={() => setInput(chip.text)}
          >
            {chip.label}
          </button>
        ))}
      </div>

      <div className="chat-stream" data-testid="chat-stream">
        {messages.length === 0 ? (
          <div className="card">
            <p className="small muted" style={{ margin: 0 }}>
              Tell me what you completed or any time leaks in plain text — e.g.{' '}
              <em>“Made bed, gym 45 min, but scrolled 60 min”</em>. Nothing is saved until you
              confirm the card.
            </p>
          </div>
        ) : (
          messages.map((msg) => {
            const parsed = msg.parsedJson;
            const hasEntries =
              Boolean(parsed) &&
              ((parsed?.tasks.length ?? 0) > 0 || (parsed?.leaks.length ?? 0) > 0);
            const isEditing = editingMsgId === msg.id;

            return (
              <div
                key={msg.id}
                className={`bubble ${msg.role}`}
                style={{ width: msg.role === 'assistant' && hasEntries ? '100%' : undefined }}
              >
                <div>{msg.content}</div>

                {msg.role === 'assistant' && parsed && hasEntries ? (
                  <div className="confirm-card" data-testid={`confirm-card-${msg.id}`}>
                    <div className="section-header" style={{ marginBottom: 6 }}>
                      <span className="section-title">
                        Confirmation Card ·{' '}
                        {msg.cardStatus === 'accepted'
                          ? 'Saved ✓'
                          : msg.cardStatus === 'edited'
                            ? 'Edited & Saved ✓'
                            : msg.cardStatus === 'rejected'
                              ? 'Rejected'
                              : 'Review Before Saving'}
                      </span>
                    </div>

                    {isEditing ? (
                      <div>
                        {draftTasks.map((task, idx) => (
                          <div key={idx} className="card" style={{ padding: 10, marginBottom: 8 }}>
                            <div className="field">
                              <label className="field-label">Task title</label>
                              <input
                                className="input"
                                value={task.title}
                                onChange={(e) =>
                                  setDraftTasks((prev) =>
                                    prev.map((item, i) =>
                                      i === idx ? { ...item, title: e.target.value } : item,
                                    ),
                                  )
                                }
                              />
                            </div>
                            <div className="grid-3">
                              <div>
                                <label className="field-label">Category</label>
                                <select
                                  className="select"
                                  value={task.category}
                                  onChange={(e) =>
                                    setDraftTasks((prev) =>
                                      prev.map((item, i) =>
                                        i === idx
                                          ? { ...item, category: e.target.value as TaskCategory }
                                          : item,
                                      ),
                                    )
                                  }
                                >
                                  {ALL_CATEGORIES.map((c) => (
                                    <option key={c} value={c}>
                                      {c}
                                    </option>
                                  ))}
                                </select>
                              </div>
                              <div>
                                <label className="field-label">Diff (1-5)</label>
                                <input
                                  type="number"
                                  min={1}
                                  max={5}
                                  className="input"
                                  value={task.difficulty}
                                  onChange={(e) =>
                                    setDraftTasks((prev) =>
                                      prev.map((item, i) =>
                                        i === idx
                                          ? { ...item, difficulty: Number(e.target.value) }
                                          : item,
                                      ),
                                    )
                                  }
                                />
                              </div>
                              <div>
                                <label className="field-label">Min</label>
                                <input
                                  type="number"
                                  min={0}
                                  className="input"
                                  value={task.duration_min}
                                  onChange={(e) =>
                                    setDraftTasks((prev) =>
                                      prev.map((item, i) =>
                                        i === idx
                                          ? { ...item, duration_min: Number(e.target.value) }
                                          : item,
                                      ),
                                    )
                                  }
                                />
                              </div>
                            </div>
                            <div className="grid-2" style={{ marginTop: 6 }}>
                              <div>
                                <label className="field-label">Effort (0.5–1.2)</label>
                                <input
                                  type="number"
                                  step="0.1"
                                  min={0.5}
                                  max={1.2}
                                  className="input"
                                  value={task.effort_factor}
                                  onChange={(e) =>
                                    setDraftTasks((prev) =>
                                      prev.map((item, i) =>
                                        i === idx
                                          ? { ...item, effort_factor: Number(e.target.value) }
                                          : item,
                                      ),
                                    )
                                  }
                                />
                              </div>
                              <div>
                                <label className="field-label">Quality (0.5–1.0)</label>
                                <input
                                  type="number"
                                  step="0.1"
                                  min={0.5}
                                  max={1.0}
                                  className="input"
                                  value={task.quality_factor}
                                  onChange={(e) =>
                                    setDraftTasks((prev) =>
                                      prev.map((item, i) =>
                                        i === idx
                                          ? { ...item, quality_factor: Number(e.target.value) }
                                          : item,
                                      ),
                                    )
                                  }
                                />
                              </div>
                            </div>
                          </div>
                        ))}
                        {draftLeaks.map((leak, idx) => (
                          <div key={idx} className="grid-2" style={{ marginBottom: 8 }}>
                            <input
                              className="input"
                              value={leak.type}
                              onChange={(e) =>
                                setDraftLeaks((prev) =>
                                  prev.map((l, i) =>
                                    i === idx ? { ...l, type: e.target.value } : l,
                                  ),
                                )
                              }
                            />
                            <input
                              type="number"
                              min={0}
                              className="input"
                              value={leak.minutes}
                              onChange={(e) =>
                                setDraftLeaks((prev) =>
                                  prev.map((l, i) =>
                                    i === idx ? { ...l, minutes: Number(e.target.value) } : l,
                                  ),
                                )
                              }
                            />
                          </div>
                        ))}
                        <div className="btn-row">
                          <button
                            type="button"
                            className="btn sm"
                            onClick={() => setEditingMsgId(null)}
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            className="btn primary sm grow"
                            onClick={async () => {
                              await onConfirmCard(msg.id, draftTasks, draftLeaks, true);
                              setEditingMsgId(null);
                            }}
                          >
                            Save Edited Entries
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        {parsed.tasks.map((task, idx) => (
                          <div key={idx} className="task-row">
                            <div className="task-main">
                              <div className="task-title">{task.title}</div>
                              <div className="task-sub">
                                <span className="tag">{task.category}</span>
                                <span>D:{task.difficulty}</span>
                                <span>E:{task.effort_factor}</span>
                                <span>Q:{task.quality_factor}</span>
                                {task.duration_min > 0 ? <span>{task.duration_min}m</span> : null}
                              </div>
                              <div className="small muted" style={{ marginTop: 2 }}>
                                {task.reasoning}
                              </div>
                            </div>
                          </div>
                        ))}

                        {parsed.leaks.map((leak, idx) => (
                          <div key={idx} className="task-row">
                            <div className="task-main">
                              <div className="task-title" style={{ color: 'var(--warning)' }}>
                                Leak: {leak.type} ({leak.minutes} min)
                              </div>
                            </div>
                          </div>
                        ))}

                        {msg.cardStatus === 'pending' ? (
                          <div className="btn-row" style={{ marginTop: 8 }}>
                            <button
                              type="button"
                              className="btn primary sm grow"
                              onClick={() =>
                                onConfirmCard(msg.id, parsed.tasks, parsed.leaks, false)
                              }
                              data-testid="accept-card-btn"
                            >
                              <Check size={14} /> Accept
                            </button>
                            <button
                              type="button"
                              className="btn sm"
                              onClick={() => startEditing(msg.id, parsed)}
                              data-testid="edit-card-btn"
                            >
                              <Edit3 size={14} /> Edit
                            </button>
                            <button
                              type="button"
                              className="btn sm danger"
                              onClick={() => onRejectCard(msg.id)}
                              data-testid="reject-card-btn"
                            >
                              <X size={14} /> Reject
                            </button>
                          </div>
                        ) : null}
                      </>
                    )}
                  </div>
                ) : null}
              </div>
            );
          })
        )}
      </div>

      {error ? (
        <p className="small" style={{ color: 'var(--danger)' }}>
          {error}
        </p>
      ) : null}

      <form onSubmit={handleSubmit} className="btn-row" style={{ alignItems: 'center' }}>
        <input
          className="input"
          style={{ flex: 1 }}
          placeholder="Tell coach what you did..."
          value={input}
          onChange={(e) => setInput(e.target.value)}
          disabled={sending}
          data-testid="coach-input"
        />
        <button
          type="submit"
          className="btn primary"
          disabled={sending || !input.trim()}
          aria-label="Send message"
          data-testid="coach-send-btn"
        >
          <Send size={16} />
        </button>
      </form>
    </div>
  );
}
