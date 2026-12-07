import { useState } from 'react';

interface BackupProps {
  onRestored: () => void;
}

export default function Backup({ onRestored }: BackupProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function backup() {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await window.moneyGarden.data.backup();
      if (res.done) setNotice(`Backup saved to ${res.path}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not create the backup.');
    } finally {
      setBusy(false);
    }
  }

  async function restore() {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await window.moneyGarden.data.restore();
      if (res.done) {
        setNotice(`Backup restored. Your previous data was saved to ${res.safetyCopy}`);
        onRestored();
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not restore the backup.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h2>Backup</h2>
          <p>Keep your data safe, or move it to another computer</p>
        </div>
      </div>

      {error && (
        <p style={{ color: 'var(--terracotta)', fontWeight: 600, marginBottom: 14 }}>{error}</p>
      )}
      {notice && (
        <p style={{ color: 'var(--teal-deep)', fontWeight: 600, marginBottom: 14 }}>{notice}</p>
      )}

      <div className="two-col">
        <div className="card">
          <h3>Save a backup</h3>
          <p style={{ color: 'var(--wood-soft)', marginBottom: 16 }}>
            Saves all your accounts and transactions as one file. Keep it on a pen drive or a
            cloud folder.
          </p>
          <button type="button" className="btn btn-teal" onClick={backup} disabled={busy}>
            Save backup
          </button>
        </div>

        <div className="card">
          <h3>Restore a backup</h3>
          <p style={{ color: 'var(--wood-soft)', marginBottom: 16 }}>
            Replaces the data in the app with a backup file. Your current data is saved first, so
            you can undo this.
          </p>
          <button type="button" className="btn btn-primary" onClick={restore} disabled={busy}>
            Restore backup
          </button>
        </div>
      </div>
    </div>
  );
}