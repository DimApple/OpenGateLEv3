import { useState } from 'react';
import { Modal, toast } from '../components/common';
import { getDerived, useStore } from '../store/project';
import { download, safeName } from '../io/files';
import { session } from '../script/session';
import { DEFAULT_SHOT_PDF_COLUMNS, SHOT_PDF_COLUMNS, type ShotPdfColumn } from '../pdf/shotListPdf';

// Shot list → PDF: choose the columns, then download. The choice is remembered on this device.

const KEY = 'opengate.shotPdfColumns';

export function savedShotPdfColumns(): ShotPdfColumn[] {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as unknown;
    if (Array.isArray(saved)) {
      const known = new Set(SHOT_PDF_COLUMNS.map((c) => c.key));
      const cols = saved.filter((k): k is ShotPdfColumn => typeof k === 'string' && known.has(k as ShotPdfColumn));
      if (cols.length) return cols;
    }
  } catch { /* storage unavailable or corrupt: use the defaults */ }
  return DEFAULT_SHOT_PDF_COLUMNS;
}

/** Builds and downloads the shot list PDF with the given (or remembered) columns. */
export async function downloadShotListPdf(columns: ShotPdfColumn[] = savedShotPdfColumns()) {
  session.flush();
  const project = useStore.getState().project;
  if (!project) return;
  const { shotListPdf } = await import('../pdf/shotListPdf');
  download(`${safeName(project.title)} - shot list.pdf`, shotListPdf(project, getDerived(), columns).output('blob'));
}

export function ShotPdfDialog({ onClose }: { onClose: () => void }) {
  const [cols, setCols] = useState<ShotPdfColumn[]>(savedShotPdfColumns);
  const [busy, setBusy] = useState(false);
  const toggle = (k: ShotPdfColumn) => setCols((c) => (c.includes(k) ? c.filter((x) => x !== k) : SHOT_PDF_COLUMNS.map((x) => x.key).filter((x) => x === k || c.includes(x))));
  const go = async () => {
    setBusy(true);
    try {
      try { localStorage.setItem(KEY, JSON.stringify(cols)); } catch { /* not remembered; still export */ }
      await downloadShotListPdf(cols);
      onClose();
    } catch (e) { toast(`Could not make the PDF: ${(e as Error).message}`); } finally { setBusy(false); }
  };
  return (
    <Modal title="Shot list PDF" onClose={onClose} footer={<>
      <button onClick={() => setCols(DEFAULT_SHOT_PDF_COLUMNS)}>Reset columns</button>
      <span className="spacer" />
      <button onClick={onClose}>Cancel</button>
      <button className="primary" disabled={busy} onClick={() => void go()}>{busy ? 'Making PDF…' : 'Download PDF'}</button>
    </>}>
      <p className="muted small">Landscape, grouped by scene with stripboard colours. Shot number is always included. Wide columns (description, notes, script text) take more room.</p>
      <div className="shot-pdf-cols">
        {SHOT_PDF_COLUMNS.map((c) => (
          <label key={c.key} className="check">
            <input type="checkbox" checked={c.key === 'shotNumber' || cols.includes(c.key)} disabled={c.key === 'shotNumber'} onChange={() => toggle(c.key)} /> {c.label}
          </label>
        ))}
      </div>
    </Modal>
  );
}
