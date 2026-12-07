import { useState } from 'react';
import { Bell, Download, ShieldAlert, Trash2, Upload } from 'lucide-react';
import { deleteAllLocalData } from '../db/dexie';
import {
  createExportBundle,
  decryptAndRestoreBundle,
  encryptBundleWithPassphrase,
  exportAsCsv,
  triggerFileDownload,
} from '../services/backup';
import { requestAndSubscribeNotifications, triggerTestReminder } from '../services/notifications';
import { ALL_CATEGORIES, type TaskCategory, type UserProfile } from '../types/domain';

interface SettingsScreenProps {
  user: UserProfile;
  onUpdateUser: (updated: UserProfile) => Promise<void>;
  onResetApp: () => Promise<void>;
}

export function SettingsScreen({ user, onUpdateUser, onResetApp }: SettingsScreenProps) {
  const [name, setName] = useState(user.name);
  const [wakeTime, setWakeTime] = useState(user.wakeTime);
  const [dayBoundary, setDayBoundary] = useState(user.dayBoundary);
  const [focusAreas, setFocusAreas] = useState<TaskCategory[]>(user.focusAreas);
  const [toneIntensity, setToneIntensity] = useState(user.toneIntensity);
  const [hardMode, setHardMode] = useState(user.hardMode);
  const [reminders, setReminders] = useState(user.reminderSettings);
  const [passphrase, setPassphrase] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  function toggleFocus(cat: TaskCategory) {
    setFocusAreas((prev) =>
      prev.includes(cat)
        ? prev.length > 1
          ? prev.filter((c) => c !== cat)
          : prev
        : [...prev, cat],
    );
  }

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    await onUpdateUser({
      ...user,
      name: name.trim() || 'Builder',
      wakeTime,
      dayBoundary,
      focusAreas,
      toneIntensity,
      hardMode,
      reminderSettings: reminders,
    });
    setStatusMsg('Settings saved locally and synced.');
  }

  async function handleEnableNotifications() {
    const res = await requestAndSubscribeNotifications(user.id);
    setStatusMsg(
      res.permission === 'granted'
        ? res.webPushSubscribed
          ? 'Web Push enabled and subscribed.'
          : 'Browser notifications enabled (local fallback).'
        : 'Notification permission not granted.',
    );
  }

  async function handleExportJson() {
    const bundle = await createExportBundle();
    triggerFileDownload(
      `1percent-better-backup-${new Date().toISOString().slice(0, 10)}.json`,
      JSON.stringify(bundle, null, 2),
      'application/json',
    );
    setStatusMsg('Exported full JSON backup.');
  }

  async function handleExportCsv() {
    const csv = await exportAsCsv();
    triggerFileDownload(
      `1percent-better-scores-${new Date().toISOString().slice(0, 10)}.csv`,
      csv,
      'text/csv',
    );
    setStatusMsg('Exported daily scores CSV.');
  }

  async function handleExportEncrypted() {
    if (passphrase.length < 4) {
      setStatusMsg('Enter a passphrase (4+ chars) to encrypt backup.');
      return;
    }
    const bundle = await createExportBundle();
    const encrypted = await encryptBundleWithPassphrase(bundle, passphrase);
    triggerFileDownload(
      `1percent-better-encrypted-${new Date().toISOString().slice(0, 10)}.json`,
      encrypted,
      'application/json',
    );
    setStatusMsg('Exported AES-GCM encrypted backup.');
  }

  async function handleImportFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      await decryptAndRestoreBundle(text, passphrase || undefined);
      setStatusMsg('Backup imported successfully. Reloading state...');
      await onResetApp();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Import failed.');
    }
  }

  async function handleDeleteAll() {
    await deleteAllLocalData();
    try {
      await fetch(`/api/data/${encodeURIComponent(user.id)}`, { method: 'DELETE' });
    } catch {
      // Offline ok
    }
    await onResetApp();
  }

  const toneLabel =
    toneIntensity <= 33
      ? 'Clear (Calm, systems-focused)'
      : toneIntensity >= 67
        ? 'Goggins (Blunt, hard accountability)'
        : 'Balanced (Default middle)';

  return (
    <div>
      <h2 style={{ margin: '0 0 12px', fontSize: '1.15rem' }}>Settings</h2>

      <form onSubmit={handleSaveSettings} className="card">
        <p className="section-title" style={{ marginBottom: 10 }}>
          Calibration & Tone
        </p>

        <div className="field">
          <label className="field-label" htmlFor="set-name">
            Name
          </label>
          <input
            id="set-name"
            className="input"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>

        <div className="grid-2">
          <div className="field">
            <label className="field-label" htmlFor="set-wake">
              Wake time
            </label>
            <input
              id="set-wake"
              type="time"
              className="input"
              value={wakeTime}
              onChange={(e) => setWakeTime(e.target.value)}
            />
          </div>
          <div className="field">
            <label className="field-label" htmlFor="set-boundary">
              Day boundary
            </label>
            <select
              id="set-boundary"
              className="select"
              value={dayBoundary}
              onChange={(e) => setDayBoundary(Number(e.target.value))}
            >
              <option value={0}>0:00 AM</option>
              <option value={3}>3:00 AM</option>
              <option value={4}>4:00 AM (default)</option>
              <option value={5}>5:00 AM</option>
            </select>
          </div>
        </div>

        <div className="field">
          <span className="field-label">Focus areas</span>
          <div className="chip-row">
            {ALL_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                className={`chip ${focusAreas.includes(cat) ? 'selected' : ''}`}
                onClick={() => toggleFocus(cat)}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        <div className="field">
          <label className="field-label" htmlFor="set-tone">
            Tone intensity (wording only, never scoring): {toneLabel}
          </label>
          <input
            id="set-tone"
            type="range"
            min={0}
            max={100}
            value={toneIntensity}
            onChange={(e) => setToneIntensity(Number(e.target.value))}
            style={{ width: '100%', accentColor: 'var(--accent)' }}
          />
        </div>

        <div className="field">
          <label className="small" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <input
              type="checkbox"
              checked={hardMode}
              onChange={(e) => setHardMode(e.target.checked)}
            />
            <span>
              <strong>Hard Mode</strong> (stricter ideal-day target, higher leak penalty, challenge
              + 60% required for streak)
            </span>
          </label>
        </div>

        <button type="submit" className="btn primary" style={{ width: '100%' }}>
          Save Preferences
        </button>
      </form>

      {/* Reminders & Notifications */}
      <div className="card">
        <p className="section-title" style={{ marginBottom: 8 }}>
          Reminders & Quiet Hours
        </p>
        <div className="grid-2">
          <div className="field">
            <label className="field-label" htmlFor="rem-morning">
              Morning challenge
            </label>
            <input
              id="rem-morning"
              type="time"
              className="input"
              value={reminders.morningTime}
              onChange={(e) => setReminders({ ...reminders, morningTime: e.target.value })}
            />
          </div>
          <div className="field">
            <label className="field-label" htmlFor="rem-evening">
              Evening review
            </label>
            <input
              id="rem-evening"
              type="time"
              className="input"
              value={reminders.eveningTime}
              onChange={(e) => setReminders({ ...reminders, eveningTime: e.target.value })}
            />
          </div>
        </div>
        <div className="grid-2">
          <div className="field">
            <label className="field-label" htmlFor="rem-qs">
              Quiet start
            </label>
            <input
              id="rem-qs"
              type="time"
              className="input"
              value={reminders.quietStart}
              onChange={(e) => setReminders({ ...reminders, quietStart: e.target.value })}
            />
          </div>
          <div className="field">
            <label className="field-label" htmlFor="rem-qe">
              Quiet end
            </label>
            <input
              id="rem-qe"
              type="time"
              className="input"
              value={reminders.quietEnd}
              onChange={(e) => setReminders({ ...reminders, quietEnd: e.target.value })}
            />
          </div>
        </div>
        <div className="btn-row">
          <button type="button" className="btn sm grow" onClick={handleEnableNotifications}>
            <Bell size={14} /> Enable Push
          </button>
          <button
            type="button"
            className="btn sm grow"
            onClick={async () => setStatusMsg(await triggerTestReminder(reminders))}
          >
            Test Reminder
          </button>
        </div>
      </div>

      {/* Backup & Export */}
      <div className="card">
        <p className="section-title" style={{ marginBottom: 8 }}>
          Backup & Export (Private, Local-First)
        </p>
        <div className="btn-row" style={{ marginBottom: 10 }}>
          <button type="button" className="btn sm grow" onClick={handleExportJson}>
            <Download size={14} /> JSON
          </button>
          <button type="button" className="btn sm grow" onClick={handleExportCsv}>
            <Download size={14} /> CSV
          </button>
        </div>

        <div className="field">
          <label className="field-label" htmlFor="backup-pass">
            Encryption passphrase (for encrypted export/import)
          </label>
          <input
            id="backup-pass"
            type="password"
            className="input"
            placeholder="Optional passphrase"
            value={passphrase}
            onChange={(e) => setPassphrase(e.target.value)}
          />
        </div>
        <div className="btn-row">
          <button type="button" className="btn sm grow" onClick={handleExportEncrypted}>
            <Download size={14} /> Encrypted JSON
          </button>
          <label className="btn sm grow" style={{ cursor: 'pointer' }}>
            <Upload size={14} /> Restore File
            <input
              type="file"
              accept=".json"
              onChange={handleImportFile}
              style={{ display: 'none' }}
            />
          </label>
        </div>
      </div>

      {/* Delete All */}
      <div className="card" style={{ borderColor: 'rgba(239, 68, 68, 0.4)' }}>
        <p className="section-title" style={{ color: 'var(--danger)', marginBottom: 6 }}>
          Privacy Danger Zone
        </p>
        {!confirmDelete ? (
          <button type="button" className="btn danger sm" onClick={() => setConfirmDelete(true)}>
            <Trash2 size={14} /> Delete All Data
          </button>
        ) : (
          <div>
            <p className="small" style={{ color: 'var(--danger)', margin: '0 0 8px' }}>
              <ShieldAlert size={14} style={{ verticalAlign: 'middle' }} /> Permanently wipe all
              local IndexedDB and MySQL data?
            </p>
            <div className="btn-row">
              <button type="button" className="btn sm grow" onClick={() => setConfirmDelete(false)}>
                Cancel
              </button>
              <button type="button" className="btn danger sm grow" onClick={handleDeleteAll}>
                Confirm Delete All
              </button>
            </div>
          </div>
        )}
      </div>

      {statusMsg ? (
        <p className="small" style={{ color: 'var(--accent)', marginTop: 8 }}>
          {statusMsg}
        </p>
      ) : null}
    </div>
  );
}
