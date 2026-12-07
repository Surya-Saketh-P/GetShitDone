import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Circle,
  MessageSquare,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import {
  ALL_CATEGORIES,
  type CompletionEntry,
  type DayScoreRecord,
  type LeakEntry,
  type PlanItem,
  type TaskCategory,
} from '../types/domain';
import { PotentialRing } from './PotentialRing';

interface TodayScreenProps {
  date: string;
  planItems: PlanItem[];
  completions: CompletionEntry[];
  leaks: LeakEntry[];
  deletedCompletions: CompletionEntry[];
  score: DayScoreRecord | null;
  onInspectScore: () => void;
  onTogglePlanItem: (item: PlanItem, mode: 'done' | 'partial' | 'undo') => Promise<void>;
  onAddPlannedTask: (task: {
    title: string;
    category: TaskCategory;
    difficulty: number;
    why?: string;
    isHeadline?: boolean;
  }) => Promise<void>;
  onAddUnplannedCompletion: (entry: {
    title: string;
    category: TaskCategory;
    durationMin: number;
    difficulty: number;
    effortFactor: number;
    qualityFactor: number;
    note?: string;
  }) => Promise<void>;
  onAddLeak: (leak: { type: string; minutes: number; note?: string }) => Promise<void>;
  onSoftDeleteCompletion: (completion: CompletionEntry) => Promise<void>;
  onRestoreCompletion: (completion: CompletionEntry) => Promise<void>;
  onSoftDeletePlanItem: (item: PlanItem) => Promise<void>;
  onEditCompletion: (
    completion: CompletionEntry,
    updates: Partial<
      Pick<CompletionEntry, 'title' | 'durationMin' | 'note' | 'effortFactor' | 'qualityFactor'>
    >,
  ) => Promise<void>;
  onNavigateCoach: () => void;
  onNavigateReview: () => void;
}

export function TodayScreen({
  date,
  planItems,
  completions,
  leaks,
  deletedCompletions,
  score,
  onInspectScore,
  onTogglePlanItem,
  onAddPlannedTask,
  onAddUnplannedCompletion,
  onAddLeak,
  onSoftDeleteCompletion,
  onRestoreCompletion,
  onSoftDeletePlanItem,
  onEditCompletion,
  onNavigateCoach,
  onNavigateReview,
}: TodayScreenProps) {
  const [modalMode, setModalMode] = useState<'none' | 'plan' | 'unplanned' | 'leak'>('none');
  const [showDeleted, setShowDeleted] = useState(false);
  const [inspectedCompletion, setInspectedCompletion] = useState<CompletionEntry | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDuration, setEditDuration] = useState('15');
  const [editNote, setEditNote] = useState('');

  // Form states
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<TaskCategory>('Discipline');
  const [difficulty, setDifficulty] = useState(2);
  const [why, setWhy] = useState('');
  const [durationMin, setDurationMin] = useState(20);
  const [leakType, setLeakType] = useState('scrolling');
  const [leakMinutes, setLeakMinutes] = useState(30);

  const headlineItem = planItems.find((i) => i.isHeadline) ?? null;
  const otherPlanItems = planItems.filter((i) => !i.isHeadline);

  // PRD §7 F3: Done log separates: today's 1% Challenge, planned & done, unplanned & done
  const headlineDoneLogs = completions.filter((c) => c.isHeadline);
  const plannedDoneLogs = completions.filter((c) => !c.isHeadline && Boolean(c.taskId));
  const unplannedDoneLogs = completions.filter((c) => !c.isHeadline && !c.taskId);

  function openInspector(c: CompletionEntry) {
    setInspectedCompletion(c);
    setEditTitle(c.title);
    setEditDuration(String(c.durationMin));
    setEditNote(c.note ?? '');
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!inspectedCompletion) return;
    await onEditCompletion(inspectedCompletion, {
      title: editTitle.trim() || inspectedCompletion.title,
      durationMin: Math.max(0, Number(editDuration) || 0),
      note: editNote.trim() || undefined,
    });
    setInspectedCompletion(null);
  }

  async function handleModalSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (modalMode === 'plan' && title.trim()) {
      await onAddPlannedTask({
        title: title.trim(),
        category,
        difficulty,
        why: why.trim() || undefined,
      });
    } else if (modalMode === 'unplanned' && title.trim()) {
      await onAddUnplannedCompletion({
        title: title.trim(),
        category,
        durationMin,
        difficulty,
        effortFactor: 1.0,
        qualityFactor: 1.0,
        note: why.trim() || undefined,
      });
    } else if (modalMode === 'leak' && leakMinutes > 0) {
      await onAddLeak({
        type: leakType.trim() || 'scrolling',
        minutes: leakMinutes,
        note: why.trim() || undefined,
      });
    }
    setTitle('');
    setWhy('');
    setModalMode('none');
  }

  return (
    <div>
      <PotentialRing score={score} onInspect={onInspectScore} />

      <div className="btn-row" style={{ marginBottom: 12 }}>
        <button
          type="button"
          className="btn primary grow"
          onClick={onNavigateCoach}
          data-testid="talk-to-coach-btn"
        >
          <MessageSquare size={16} /> Talk to Coach
        </button>
        <button
          type="button"
          className="btn grow"
          onClick={onNavigateReview}
          data-testid="end-day-review-btn"
        >
          Review & Pick Tomorrow
        </button>
      </div>

      {/* 1% Challenge Card */}
      <div className="card highlight">
        <div className="section-header">
          <p className="section-title" style={{ color: 'var(--accent)' }}>
            ★ Today’s 1% Challenge · 1.5× · {date}
          </p>
          {headlineItem ? <span className="tag accent">Diff {headlineItem.difficulty}</span> : null}
        </div>
        {headlineItem ? (
          <div>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
              }}
            >
              <div>
                <div
                  className={`task-title ${headlineItem.status === 'done' ? 'done' : ''}`}
                  style={{ fontSize: '1.05rem' }}
                >
                  {headlineItem.title}
                </div>
                {headlineItem.why ? (
                  <p className="small muted" style={{ margin: '2px 0 0' }}>
                    {headlineItem.why}
                  </p>
                ) : null}
              </div>
            </div>
            <div className="btn-row" style={{ marginTop: 10 }}>
              {headlineItem.status === 'done' ? (
                <button
                  type="button"
                  className="btn sm"
                  onClick={() => onTogglePlanItem(headlineItem, 'undo')}
                  data-testid="undo-headline-btn"
                >
                  <RotateCcw size={14} /> Undo
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    className="btn primary sm grow"
                    onClick={() => onTogglePlanItem(headlineItem, 'done')}
                    data-testid="complete-headline-btn"
                  >
                    <CheckCircle2 size={15} /> Complete Challenge
                  </button>
                  <button
                    type="button"
                    className="btn sm"
                    onClick={() => onTogglePlanItem(headlineItem, 'partial')}
                  >
                    Half-done
                  </button>
                </>
              )}
            </div>
          </div>
        ) : (
          <p className="small muted" style={{ margin: 0 }}>
            No headline challenge set yet — add a task or run Pick Tomorrow.
          </p>
        )}
      </div>

      {/* Today's Committed Plan */}
      <div className="card">
        <div className="section-header">
          <p className="section-title">Committed Plan ({otherPlanItems.length})</p>
          <div className="btn-row">
            <button
              type="button"
              className="btn sm"
              onClick={() => setModalMode('plan')}
              data-testid="quick-add-plan-btn"
            >
              <Plus size={14} /> Task
            </button>
            <button
              type="button"
              className="btn sm"
              onClick={() => setModalMode('unplanned')}
              data-testid="quick-add-unplanned-btn"
            >
              + Done
            </button>
            <button
              type="button"
              className="btn sm"
              onClick={() => setModalMode('leak')}
              data-testid="quick-add-leak-btn"
            >
              <AlertTriangle size={13} /> Leak
            </button>
          </div>
        </div>

        {otherPlanItems.length === 0 ? (
          <p className="small muted" style={{ margin: 0 }}>
            No extra planned items yet. Add one or talk to the coach.
          </p>
        ) : (
          otherPlanItems.map((item) => {
            const isDone = item.status === 'done';
            const isPartial = item.status === 'partial';
            return (
              <div key={item.id} className="task-row">
                <button
                  type="button"
                  className="icon-btn"
                  style={{ width: 32, height: 32 }}
                  onClick={() => onTogglePlanItem(item, isDone || isPartial ? 'undo' : 'done')}
                  aria-label={isDone ? `Undo ${item.title}` : `Complete ${item.title}`}
                  data-testid={`toggle-plan-${item.id}`}
                >
                  {isDone ? (
                    <CheckCircle2 size={18} color="#22c55e" />
                  ) : isPartial ? (
                    <CheckCircle2 size={18} color="#eab308" />
                  ) : (
                    <Circle size={18} color="#9ca3af" />
                  )}
                </button>
                <div className="task-main">
                  <div className={`task-title ${isDone ? 'done' : ''}`}>{item.title}</div>
                  <div className="task-sub">
                    <span className="tag">{item.category}</span>
                    <span>D:{item.difficulty}</span>
                    {isPartial ? <span className="tag">Half-done</span> : null}
                  </div>
                </div>
                {!isDone ? (
                  <div className="btn-row">
                    <button
                      type="button"
                      className="btn sm"
                      onClick={() => onTogglePlanItem(item, 'partial')}
                    >
                      Half
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      style={{ width: 32, height: 32 }}
                      onClick={() => onSoftDeletePlanItem(item)}
                      aria-label={`Remove ${item.title}`}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ) : null}
              </div>
            );
          })
        )}
      </div>

      {/* Done Log with 3 explicit groupings (PRD §7 F3) */}
      <div className="card" data-testid="done-log-card">
        <div className="section-header">
          <p className="section-title">Done Log ({completions.length})</p>
          {deletedCompletions.length > 0 ? (
            <button
              type="button"
              className="btn sm ghost"
              onClick={() => setShowDeleted((v) => !v)}
            >
              {showDeleted ? 'Hide trash' : `Recover (${deletedCompletions.length})`}
            </button>
          ) : null}
        </div>

        <DoneGroup
          label="1. Today’s 1% Challenge"
          items={headlineDoneLogs}
          emptyText="Not completed yet."
          onInspect={openInspector}
          onDelete={onSoftDeleteCompletion}
        />
        <DoneGroup
          label="2. Planned & Done"
          items={plannedDoneLogs}
          emptyText="No committed tasks ticked yet."
          onInspect={openInspector}
          onDelete={onSoftDeleteCompletion}
        />
        <DoneGroup
          label="3. Unplanned & Done"
          items={unplannedDoneLogs}
          emptyText="Log extra wins directly or via AI Coach."
          onInspect={openInspector}
          onDelete={onSoftDeleteCompletion}
        />

        {leaks.length > 0 ? (
          <div style={{ marginTop: 12, paddingTop: 10, borderTop: '1px solid var(--border)' }}>
            <p className="section-title" style={{ marginBottom: 6, color: 'var(--warning)' }}>
              Leaks Logged ({leaks.length})
            </p>
            {leaks.map((leak) => (
              <div key={leak.id} className="task-row">
                <div className="task-main">
                  <div className="task-title">{leak.type}</div>
                  <div className="task-sub">{leak.minutes} min</div>
                </div>
                <span className="tag" style={{ color: 'var(--warning)' }}>
                  −{Math.min(20, Math.round((leak.minutes / 6) * 10) / 10)} pts
                </span>
              </div>
            ))}
          </div>
        ) : null}

        {showDeleted && deletedCompletions.length > 0 ? (
          <div style={{ marginTop: 12, paddingTop: 10, borderTop: '1px solid var(--border)' }}>
            <p className="section-title" style={{ marginBottom: 6 }}>
              Soft-Deleted (Recoverable)
            </p>
            {deletedCompletions.map((item) => (
              <div key={item.id} className="task-row">
                <div className="task-main">
                  <div className="task-title muted">{item.title}</div>
                  <div className="task-sub">{item.category}</div>
                </div>
                <button type="button" className="btn sm" onClick={() => onRestoreCompletion(item)}>
                  <RotateCcw size={13} /> Restore
                </button>
              </div>
            ))}
          </div>
        ) : null}
      </div>

      {/* Add Task / Unplanned / Leak Modal */}
      {modalMode !== 'none' ? (
        <div className="modal-backdrop" onClick={() => setModalMode('none')}>
          <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>
              {modalMode === 'plan'
                ? 'Add Planned Task'
                : modalMode === 'unplanned'
                  ? 'Log Unplanned Win'
                  : 'Log Time Leak'}
            </h3>
            <form onSubmit={handleModalSubmit}>
              {modalMode === 'leak' ? (
                <>
                  <div className="field">
                    <label className="field-label" htmlFor="leak-type">
                      Leak type
                    </label>
                    <input
                      id="leak-type"
                      className="input"
                      value={leakType}
                      onChange={(e) => setLeakType(e.target.value)}
                      placeholder="scrolling, junk food, procrastination"
                    />
                  </div>
                  <div className="field">
                    <label className="field-label" htmlFor="leak-mins">
                      Minutes
                    </label>
                    <input
                      id="leak-mins"
                      type="number"
                      min={1}
                      max={720}
                      className="input"
                      value={leakMinutes}
                      onChange={(e) => setLeakMinutes(Number(e.target.value))}
                    />
                  </div>
                </>
              ) : (
                <>
                  <div className="field">
                    <label className="field-label" htmlFor="task-title">
                      Title
                    </label>
                    <input
                      id="task-title"
                      className="input"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="e.g., 30 min deep work"
                      required
                    />
                  </div>
                  <div className="grid-2">
                    <div className="field">
                      <label className="field-label" htmlFor="task-cat">
                        Category
                      </label>
                      <select
                        id="task-cat"
                        className="select"
                        value={category}
                        onChange={(e) => setCategory(e.target.value as TaskCategory)}
                      >
                        {ALL_CATEGORIES.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="field">
                      <label className="field-label" htmlFor="task-diff">
                        Difficulty (1–5)
                      </label>
                      <input
                        id="task-diff"
                        type="number"
                        min={1}
                        max={5}
                        className="input"
                        value={difficulty}
                        onChange={(e) => setDifficulty(Number(e.target.value))}
                      />
                    </div>
                  </div>
                  {modalMode === 'unplanned' ? (
                    <div className="field">
                      <label className="field-label" htmlFor="task-dur">
                        Minutes spent
                      </label>
                      <input
                        id="task-dur"
                        type="number"
                        min={0}
                        className="input"
                        value={durationMin}
                        onChange={(e) => setDurationMin(Number(e.target.value))}
                      />
                    </div>
                  ) : null}
                  <div className="field">
                    <label className="field-label" htmlFor="task-why">
                      Optional why / note
                    </label>
                    <input
                      id="task-why"
                      className="input"
                      value={why}
                      onChange={(e) => setWhy(e.target.value)}
                    />
                  </div>
                </>
              )}
              <div className="btn-row">
                <button type="button" className="btn grow" onClick={() => setModalMode('none')}>
                  Cancel
                </button>
                <button type="submit" className="btn primary grow">
                  Save
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Completion Inspector & Editor Modal */}
      {inspectedCompletion ? (
        <div className="modal-backdrop" onClick={() => setInspectedCompletion(null)}>
          <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>Edit Completion & Rationale</h3>
            <p className="small muted">
              Source: <strong>{inspectedCompletion.source.toUpperCase()}</strong> · Points:{' '}
              <strong style={{ color: 'var(--accent)' }}>{inspectedCompletion.points}</strong>
            </p>
            {inspectedCompletion.aiReasoning ? (
              <div className="card">
                <p className="section-title" style={{ marginBottom: 4 }}>
                  AI Reasoning
                </p>
                <p className="small" style={{ margin: 0 }}>
                  {inspectedCompletion.aiReasoning}
                </p>
              </div>
            ) : null}
            <form onSubmit={handleSaveEdit}>
              <div className="field">
                <label className="field-label" htmlFor="edit-c-title">
                  Title
                </label>
                <input
                  id="edit-c-title"
                  className="input"
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                />
              </div>
              <div className="field">
                <label className="field-label" htmlFor="edit-c-dur">
                  Duration (min)
                </label>
                <input
                  id="edit-c-dur"
                  type="number"
                  min={0}
                  className="input"
                  value={editDuration}
                  onChange={(e) => setEditDuration(e.target.value)}
                />
              </div>
              <div className="field">
                <label className="field-label" htmlFor="edit-c-note">
                  Note
                </label>
                <input
                  id="edit-c-note"
                  className="input"
                  value={editNote}
                  onChange={(e) => setEditNote(e.target.value)}
                />
              </div>
              <div className="btn-row">
                <button
                  type="button"
                  className="btn danger"
                  onClick={async () => {
                    await onSoftDeleteCompletion(inspectedCompletion);
                    setInspectedCompletion(null);
                  }}
                >
                  Undo / Soft-Delete
                </button>
                <button type="submit" className="btn primary grow">
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function DoneGroup({
  label,
  items,
  emptyText,
  onInspect,
  onDelete,
}: {
  label: string;
  items: CompletionEntry[];
  emptyText: string;
  onInspect: (c: CompletionEntry) => void;
  onDelete: (c: CompletionEntry) => Promise<void>;
}) {
  return (
    <div style={{ marginTop: 10 }}>
      <p
        className="small"
        style={{ fontWeight: 700, margin: '0 0 4px', color: 'var(--text-muted)' }}
      >
        {label} ({items.length})
      </p>
      {items.length === 0 ? (
        <p className="small muted" style={{ margin: '0 0 6px' }}>
          {emptyText}
        </p>
      ) : (
        items.map((item) => (
          <div key={item.id} className="task-row">
            <div
              className="task-main"
              style={{ cursor: 'pointer' }}
              onClick={() => onInspect(item)}
            >
              <div className="task-title">{item.title}</div>
              <div className="task-sub">
                <span className="tag">{item.category}</span>
                <span>D:{item.difficulty}</span>
                <span>E:{item.effortFactor}</span>
                <span>Q:{item.qualityFactor}</span>
                {item.source === 'ai' ? <span className="tag accent">AI</span> : null}
              </div>
              {item.aiReasoning ? (
                <div className="small muted" style={{ marginTop: 2 }}>
                  {item.aiReasoning}
                </div>
              ) : null}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <strong style={{ fontSize: '0.82rem', color: 'var(--accent)' }}>
                +{item.points}
              </strong>
              <button
                type="button"
                className="icon-btn"
                style={{ width: 30, height: 30 }}
                onClick={() => onDelete(item)}
                aria-label={`Soft delete ${item.title}`}
              >
                <Trash2 size={13} />
              </button>
            </div>
          </div>
        ))
      )}
    </div>
  );
}
