import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Project } from '../model/types';
import { listProjects, loadProject } from '../store/db';
import {
  backupAllToDrive,
  backupSingleProjectToDrive,
  connectGoogleDrive,
  deleteDriveBackup,
  disconnectGoogleDrive,
  listDriveBackups,
  prefetchGisScript,
  restoreProjectFromDrive,
  restoreStandaloneOfficeFromDrive,
  setGoogleDriveAutoBackup,
  useGoogleDrive,
  type DriveBackupConflict,
  type DriveBackupItem,
  type DriveBackupListing,
} from '../io/googleDrive';
import { Modal, toast } from './common';
import { askConfirm } from './dialogs';

interface Props {
  onClose: () => void;
  onRestored?: () => void;
  onOpen?: (p: Project) => void;
  initialConflicts?: DriveBackupConflict[];
}

interface LocalRow {
  id: string;
  title: string;
  updatedAt: string;
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.max(0.1, bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatTime(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString();
}

function syncStatus(item: DriveBackupItem, local?: LocalRow): { label: string; tone: 'new' | 'ok' | 'warn' | 'local' } {
  if (!local) return { label: 'Not on this device', tone: 'new' };
  const driveIso = item.projectUpdatedAt || item.modifiedTime;
  if (driveIso === local.updatedAt) return { label: 'Up to date', tone: 'ok' };
  const driveMs = Date.parse(driveIso);
  const localMs = Date.parse(local.updatedAt);
  if (Number.isFinite(driveMs) && Number.isFinite(localMs)) {
    if (driveMs > localMs) return { label: 'Newer in Drive', tone: 'warn' };
    if (localMs > driveMs) return { label: 'Newer locally', tone: 'local' };
    return { label: 'Up to date', tone: 'ok' };
  }
  return driveIso > local.updatedAt ? { label: 'Newer in Drive', tone: 'warn' } : { label: 'Newer locally', tone: 'local' };
}

export function GoogleDriveModal({ onClose, onRestored, onOpen, initialConflicts = [] }: Props) {
  const drive = useGoogleDrive();
  const [listing, setListing] = useState<DriveBackupListing | null>(null);
  const [localRows, setLocalRows] = useState<LocalRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [conflicts, setConflicts] = useState<DriveBackupConflict[]>(initialConflicts);

  const localMap = useMemo(() => {
    const map: Record<string, LocalRow> = {};
    for (const r of localRows) map[r.id] = r;
    return map;
  }, [localRows]);

  const refresh = useCallback(async () => {
    setError(null);
    setLoading(true);
    try {
      const local = await listProjects();
      setLocalRows(local);
      if (useGoogleDrive.getState().connected) {
        const res = await listDriveBackups();
        setListing(res);
      } else {
        setListing(null);
      }
    } catch (e) {
      setError((e as Error).message || 'Could not load Google Drive backups.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    prefetchGisScript();
    void refresh();
  }, [refresh, drive.connected]);

  const handleConnect = async () => {
    setError(null);
    try {
      await connectGoogleDrive();
      await refresh();
    } catch (e) {
      const msg = (e as Error).message || 'Could not connect Google Drive.';
      setError(msg);
      toast(msg);
    }
  };

  const handleBackUpAll = async () => {
    setError(null);
    try {
      const res = await backupAllToDrive();
      setConflicts(res.conflicts);
      await refresh();
      const parts: string[] = [];
      if (res.uploaded) parts.push(`${res.uploaded} project${res.uploaded === 1 ? '' : 's'} uploaded`);
      if (res.officeUploaded) parts.push('standalone Office backed up');
      if (!res.uploaded && !res.officeUploaded && !res.conflicts.length) parts.push('Everything is already up to date');
      if (res.conflicts.length) parts.push(`${res.conflicts.length} skipped (Drive copy is newer)`);
      toast(parts.join(' · '));
    } catch (e) {
      const msg = (e as Error).message || 'Google Drive backup failed.';
      setError(msg);
      toast(msg);
    }
  };

  const handleRestore = async (item: DriveBackupItem, asCopy: boolean) => {
    setError(null);
    const local = item.projectId ? localMap[item.projectId] : undefined;
    if (!asCopy && local) {
      const ok = await askConfirm(`Replace “${local.title || item.title}” on this device?`, {
        message: `This device: ${formatTime(local.updatedAt)} · Google Drive: ${formatTime(item.projectUpdatedAt || item.modifiedTime)}. Replacing overwrites the copy stored in this browser.`,
        confirmLabel: 'Replace local',
        danger: true,
      });
      if (!ok) return;
    }
    try {
      const restored = await restoreProjectFromDrive(item, { asCopy });
      if (!asCopy && item.projectId) {
        setConflicts((prev) => prev.filter((c) => c.projectId !== item.projectId));
      }
      onRestored?.();
      await refresh();
      toast(
        `Restored “${restored.title || 'Untitled'}”`,
        onOpen ? { label: 'Open', run: () => { onClose(); onOpen(restored); } } : undefined,
      );
    } catch (e) {
      const msg = (e as Error).message || `Could not restore ${item.title}.`;
      setError(msg);
      toast(msg);
    }
  };

  const handleUploadConflict = async (c: DriveBackupConflict) => {
    setError(null);
    try {
      const p = await loadProject(c.projectId);
      if (!p) {
        setConflicts((prev) => prev.filter((x) => x.projectId !== c.projectId));
        return;
      }
      await backupSingleProjectToDrive(p, { force: true });
      setConflicts((prev) => prev.filter((x) => x.projectId !== c.projectId));
      await refresh();
      toast(`Uploaded local copy of “${c.title}” to Google Drive`);
    } catch (e) {
      const msg = (e as Error).message || 'Upload failed.';
      setError(msg);
      toast(msg);
    }
  };

  const handleRestoreConflict = async (c: DriveBackupConflict) => {
    const item = listing?.projects.find((p) => p.fileId === c.fileId) ?? {
      fileId: c.fileId,
      projectId: c.projectId,
      title: c.title,
      name: `${c.title}.opengate`,
      size: 0,
      modifiedTime: c.driveUpdatedAt,
      projectUpdatedAt: c.driveUpdatedAt,
    };
    await handleRestore(item, false);
  };

  const handleDelete = async (item: DriveBackupItem) => {
    const ok = await askConfirm(`Move “${item.title}” backup to Google Drive Trash?`, {
      message: 'This removes the file from your OpenGate Backups folder (you can recover it from Google Drive Trash). Your local project on this device stays untouched.',
      confirmLabel: 'Move to Trash',
      danger: true,
    });
    if (!ok) return;
    setError(null);
    try {
      await deleteDriveBackup(item.fileId);
      await refresh();
      toast('Moved backup to Google Drive Trash');
    } catch (e) {
      const msg = (e as Error).message || 'Could not remove backup.';
      setError(msg);
      toast(msg);
    }
  };

  const handleRestoreOffice = async () => {
    if (!listing?.office) return;
    setError(null);
    try {
      const added = await restoreStandaloneOfficeFromDrive(listing.office);
      toast(added ? `Restored ${added} standalone Office document${added === 1 ? '' : 's'}` : 'All standalone Office documents from Drive are already on this device.');
    } catch (e) {
      const msg = (e as Error).message || 'Could not restore Office documents.';
      setError(msg);
      toast(msg);
    }
  };

  const handleDeleteOffice = async () => {
    if (!listing?.office) return;
    const ok = await askConfirm('Move standalone Office backup to Google Drive Trash?', {
      message: 'Your local documents in this browser stay untouched.',
      confirmLabel: 'Move to Trash',
      danger: true,
    });
    if (!ok) return;
    setError(null);
    try {
      await deleteDriveBackup(listing.office.fileId);
      await refresh();
      toast('Moved Office backup to Google Drive Trash');
    } catch (e) {
      const msg = (e as Error).message || 'Could not remove backup.';
      setError(msg);
      toast(msg);
    }
  };

  const disabled = drive.busy || loading;

  return (
    <Modal title="Google Drive backups" wide onClose={onClose} footer={<button onClick={onClose}>Close</button>}>
      {!drive.connected ? (
        <div className="gd-bar">
          <div>
            <b>Not connected</b>
            <p className="muted small" style={{ margin: '4px 0 0' }}>
              {drive.email
                ? `Previously signed in as ${drive.email}. Google Drive sign-in sessions last about an hour in the browser — reconnect to back up or restore.`
                : 'Sign in with Google to back up and restore projects directly in your My Drive / OpenGate Backups folder.'}
            </p>
          </div>
          <button className="primary" disabled={disabled} onClick={() => void handleConnect()}>
            {drive.busy ? 'Connecting…' : 'Connect Google Drive'}
          </button>
        </div>
      ) : (
        <div className="gd-bar">
          <div>
            <b>{drive.displayName ? `${drive.displayName} (${drive.email || 'Google Drive'})` : (drive.email || 'Connected to Google Drive')}</b>
            <div className="muted small">
              Folder: <code>My Drive / OpenGate Backups</code>
              {drive.lastSyncAt ? ` · Last synced ${formatTime(drive.lastSyncAt)}` : ''}
            </div>
            <label className="row small" style={{ marginTop: 8, gap: 8, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={drive.autoBackup}
                onChange={(e) => setGoogleDriveAutoBackup(e.target.checked)}
              />
              Auto-backup open project while signed in (15s after saving)
            </label>
          </div>
          <div className="ps-actions">
            <button className="primary" disabled={disabled} onClick={() => void handleBackUpAll()}>
              {drive.busy ? 'Working…' : 'Back up all now'}
            </button>
            <button disabled={disabled} onClick={() => void refresh()}>Refresh</button>
            <button disabled={disabled} onClick={() => { disconnectGoogleDrive(); setListing(null); setConflicts([]); }}>Sign out</button>
          </div>
        </div>
      )}

      {(drive.progress || loading) && (
        <div className="gd-banner">{drive.progress || 'Loading Google Drive backups…'}</div>
      )}

      {(error || drive.lastError) && (
        <div className="gd-banner error">{error || drive.lastError}</div>
      )}

      {conflicts.length > 0 && (
        <div className="gd-banner warn">
          <b>Newer copies found in Google Drive</b>
          <p className="small" style={{ margin: '4px 0 8px' }}>
            These projects were skipped so your newer Google Drive backups are not overwritten automatically:
          </p>
          <div className="gd-list">
            {conflicts.map((c) => (
              <div key={c.projectId} className="gd-row">
                <div className="gd-meta">
                  <b>{c.title}</b>
                  <span className="muted small">
                    Device: {formatTime(c.localUpdatedAt)} · Drive: {formatTime(c.driveUpdatedAt)}
                  </span>
                </div>
                <div className="ps-actions">
                  <button className="small" disabled={disabled} onClick={() => void handleUploadConflict(c)}>Upload local anyway</button>
                  <button className="small primary" disabled={disabled} onClick={() => void handleRestoreConflict(c)}>Restore Drive copy</button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {drive.connected && listing && (
        <>
          <div className="gd-section-head">
            <h3>Projects in Google Drive ({listing.projects.length})</h3>
          </div>
          {listing.projects.length === 0 ? (
            <p className="muted small">No project backups in <code>OpenGate Backups</code> yet. Click <b>Back up all now</b> to upload your projects.</p>
          ) : (
            <div className="gd-list">
              {listing.projects.map((item) => {
                const local = item.projectId ? localMap[item.projectId] : undefined;
                const status = syncStatus(item, local);
                return (
                  <div key={item.fileId} className="gd-row">
                    <div className="gd-meta">
                      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                        <b>{item.title}</b>
                        <span className={`gd-pill ${status.tone}`}>{status.label}</span>
                      </div>
                      <span className="muted small">
                        {formatBytes(item.size)} · Drive updated {formatTime(item.projectUpdatedAt || item.modifiedTime)}
                        {local ? ` · Device updated ${formatTime(local.updatedAt)}` : ''}
                      </span>
                    </div>
                    <div className="ps-actions">
                      {!local ? (
                        <button className="small primary" disabled={disabled} onClick={() => void handleRestore(item, false)}>Restore</button>
                      ) : (
                        <>
                          <button className="small" disabled={disabled} onClick={() => void handleRestore(item, true)}>Restore as copy</button>
                          <button className="small" disabled={disabled} onClick={() => void handleRestore(item, false)}>Replace local</button>
                        </>
                      )}
                      <button className="icon-btn" title="Move backup to Trash" aria-label={`Move ${item.title} backup to Trash`} disabled={disabled} onClick={() => void handleDelete(item)}>🗑</button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {listing.office && (
            <div className="gd-office">
              <h3>Standalone Office documents</h3>
              <div className="gd-row">
                <div className="gd-meta">
                  <b>{listing.office.name}</b>
                  <span className="muted small">
                    {listing.office.count ? `${listing.office.count} document${listing.office.count === 1 ? '' : 's'} · ` : ''}
                    {formatBytes(listing.office.size)} · Updated {formatTime(listing.office.updatedAt || listing.office.modifiedTime)}
                  </span>
                </div>
                <div className="ps-actions">
                  <button className="small" disabled={disabled} onClick={() => void handleRestoreOffice()}>Restore documents</button>
                  <button className="icon-btn" title="Move Office backup to Trash" aria-label="Move standalone Office backup to Trash" disabled={disabled} onClick={() => void handleDeleteOffice()}>🗑</button>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </Modal>
  );
}
