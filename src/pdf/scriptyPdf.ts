import { jsPDF } from 'jspdf';
import type { DerivedScene, Id, Project, TakeEntry } from '../model/types';
import { formatDate, formatEighths } from '../model/dates';
import type { Derived } from '../script/derive';
import { sceneEighths } from '../script/derive';
import { stripColor } from '../schedule/engine';
import { shootDays } from '../schedule/dood';
import { reportProgress } from '../schedule/dailyReport';
import {
  TAKE_STATUS_MAP,
  dayTakeSummary,
  filterTakes,
  formatDurationSec,
  scriptSupervisorName,
  takeFlagsText,
} from '../schedule/scripty';
import { blobToImage, getMedia } from '../store/media';
import { clip, hexToRgb, textColorFor } from './schedulePdf';

// Script Supervisor paperwork PDFs:
// 1. scriptyLogPdf     — Landscape Editor's Daily Continuity & Take Log
// 2. dailyProgressPdf  — Portrait Daily Production & Progress Report (DPR)
// 3. facingPagePdf     — Portrait Scene Continuity & Facing Page Sheet

function drawScriptySceneBar(doc: jsPDF, p: Project, sc: DerivedScene | null, x: number, y: number, w: number, rightText: string) {
  const bg = sc ? stripColor(p, sc) : '#e5e7eb';
  const [r, g, b] = hexToRgb(bg);
  doc.setFillColor(r, g, b);
  doc.rect(x, y, w, 17, 'F');
  doc.setDrawColor(170);
  doc.rect(x, y, w, 17, 'S');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(textColorFor(bg));
  const title = sc ? `SCENE ${sc.number}  —  ${sc.heading}` : 'UNASSIGNED / WILD TAKES';
  doc.text(clip(doc, title, w - 130), x + 6, y + 11.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.text(rightText, x + w - 6, y + 11.5, { align: 'right' });
  doc.setTextColor(0);
}

export function scriptyLogPdf(
  p: Project,
  d: Derived,
  opts: { dayId?: Id | null; circledOnly?: boolean; includeContinuity?: boolean } = {},
): jsPDF {
  const PW = 792, PH = 612, M = 32, CW = PW - 2 * M;
  const BOTTOM = PH - 34;
  const doc = new jsPDF({ unit: 'pt', format: 'letter', orientation: 'landscape' });
  doc.setLineWidth(0.5);

  const days = shootDays(p);
  const selectedDay = opts.dayId ? days.find((x) => x.day.id === opts.dayId) : undefined;
  const takes = filterTakes(p.takes ?? [], { dayId: opts.dayId, circledOnly: opts.circledOnly });
  const sum = dayTakeSummary(p.takes ?? [], opts.dayId);
  const scripty = scriptSupervisorName(p);

  const hasTechDetails = takes.some((t) =>
    Boolean(t.camRoll || t.camClip || (!t.mos && (t.soundRoll || t.soundFile)) || t.durationSec || t.lens || t.tStop || t.screenDirection),
  );

  const cols: { key: string; label: string; w: number; align?: 'center' | 'right' }[] = hasTechDetails
    ? [
        { key: 'slate', label: 'SHOT', w: 50 },
        { key: 'take', label: 'TAKE', w: 32, align: 'center' },
        { key: 'audio', label: 'AUDIO', w: 46, align: 'center' },
        { key: 'status', label: 'RATING', w: 60, align: 'center' },
        { key: 'cam', label: 'CAM / CLIP', w: 82 },
        { key: 'sound', label: 'SOUND / FILE', w: 80 },
        { key: 'dur', label: 'DUR', w: 36, align: 'right' },
        { key: 'optics', label: 'LENS / T / FPS', w: 78 },
        { key: 'notes', label: 'NOTES', w: CW - (50 + 32 + 46 + 60 + 82 + 80 + 36 + 78) },
      ]
    : [
        { key: 'slate', label: 'SHOT', w: 72 },
        { key: 'take', label: 'TAKE', w: 46, align: 'center' },
        { key: 'audio', label: 'AUDIO', w: 62, align: 'center' },
        { key: 'status', label: 'RATING', w: 84, align: 'center' },
        { key: 'notes', label: 'NOTES', w: CW - (72 + 46 + 62 + 84) },
      ];
  let cx = M;
  const layout = cols.map((c) => { const out = { ...c, x: cx }; cx += c.w; return out; });
  const colByKey = Object.fromEntries(layout.map((c) => [c.key, c]));

  const titleRight = opts.circledOnly ? 'TAKE LOG — CIRCLED TAKES' : 'DAILY TAKE LOG';
  const subLine = [
    selectedDay ? `Day ${selectedDay.number} of ${days.length} · ${formatDate(selectedDay.day.date)}` : 'All Shoot Days',
    scripty ? `Script Sup: ${scripty}` : '',
    `${sum.totalTakes} ${sum.totalTakes === 1 ? 'take' : 'takes'} · ${sum.circledTakes} circled`,
    sum.circledDurationSec ? `${formatDurationSec(sum.circledDurationSec)} circled runtime` : '',
  ].filter(Boolean).join('   |   ');

  let y = 74;
  const drawHead = () => {
    doc.setFont('helvetica', 'bold'); doc.setFontSize(13); doc.setTextColor(0);
    doc.text(p.title || 'Untitled', M, 34);
    doc.setFontSize(9.5); doc.text(titleRight, PW - M, 34, { align: 'right' });
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(80);
    doc.text(subLine, M, 48);
    doc.setDrawColor(160); doc.line(M, 54, PW - M, 54);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(7); doc.setTextColor(70);
    for (const c of layout) {
      const tx = c.align === 'center' ? c.x + c.w / 2 : c.align === 'right' ? c.x + c.w - 4 : c.x + 4;
      doc.text(c.label, tx, 66, c.align ? { align: c.align } : undefined);
    }
    doc.setDrawColor(190); doc.line(M, 70, PW - M, 70);
    y = 74;
  };
  const newPage = () => { doc.addPage(); drawHead(); };
  drawHead();

  if (!takes.length) {
    doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor(60);
    doc.text(opts.circledOnly ? 'No circled takes logged for this selection.' : 'No takes logged yet.', M, y + 18);
    return doc;
  }

  // Group by day, then scene.
  const dayOrder = new Map(days.map((x) => [x.day.id, x]));
  const groupedDays: { key: string; label: string; takes: TakeEntry[] }[] = [];
  for (const t of takes) {
    const key = t.dayId ?? '_unassigned';
    const dInfo = t.dayId ? dayOrder.get(t.dayId) : undefined;
    const label = dInfo ? `DAY ${dInfo.number}  —  ${formatDate(dInfo.day.date)}` : 'UNASSIGNED DAY';
    let g = groupedDays.find((x) => x.key === key);
    if (!g) { g = { key, label, takes: [] }; groupedDays.push(g); }
    g.takes.push(t);
  }

  for (const dg of groupedDays) {
    if (!selectedDay) {
      if (y + 38 > BOTTOM) newPage();
      doc.setFont('helvetica', 'bold'); doc.setFontSize(8.5); doc.setTextColor(40);
      doc.text(dg.label, M, y + 11);
      doc.setDrawColor(120); doc.line(M, y + 14, PW - M, y + 14);
      y += 18;
    }

    const sceneGroups: { scene: DerivedScene | null; takes: TakeEntry[] }[] = [];
    for (const t of dg.takes) {
      const sc = t.sceneId ? d.sceneById.get(t.sceneId) ?? null : null;
      const last = sceneGroups[sceneGroups.length - 1];
      if (last && last.scene?.id === sc?.id) last.takes.push(t);
      else sceneGroups.push({ scene: sc, takes: [t] });
    }

    for (const sg of sceneGroups) {
      if (y + 42 > BOTTOM) newPage();
      const circledCnt = sg.takes.filter((x) => x.circled).length;
      drawScriptySceneBar(doc, p, sg.scene, M, y, CW, `${sg.takes.length} ${sg.takes.length === 1 ? 'take' : 'takes'} · ${circledCnt} circled`);
      y += 17;

      const cont = opts.includeContinuity !== false && sg.scene ? p.sceneContinuity?.[sg.scene.id] : undefined;
      if (cont && (cont.storyDay || cont.eyeline || cont.wardrobe || cont.props)) {
        const parts = [
          cont.storyDay ? `Story Day: ${cont.storyDay}` : '',
          cont.eyeline ? `Eyeline: ${cont.eyeline}` : '',
          cont.wardrobe ? `Wardrobe: ${cont.wardrobe}` : '',
          cont.props ? `Props: ${cont.props}` : '',
        ].filter(Boolean).join('   •   ');
        doc.setFont('helvetica', 'italic'); doc.setFontSize(7);
        const lines = doc.splitTextToSize(parts, CW - 12) as string[];
        const ch = lines.length * 9 + 5;
        if (y + ch > BOTTOM) newPage();
        doc.setFillColor(248, 249, 250);
        doc.rect(M, y, CW, ch, 'F');
        doc.setDrawColor(215); doc.rect(M, y, CW, ch, 'S');
        doc.setTextColor(70);
        doc.text(lines, M + 6, y + 9.5);
        y += ch;
      }

      for (const t of sg.takes) {
        const flags = takeFlagsText({ ...t, mos: false });
        const noteText = [flags ? `[${flags}]` : '', t.notes].filter(Boolean).join(' ');
        const camText = [
          t.camRoll || t.camClip ? `${t.camRoll || '—'} / ${t.camClip || '—'}` : '—',
          t.bCamRoll || t.bCamClip ? `B: ${t.bCamRoll || '—'} / ${t.bCamClip || '—'}` : '',
        ].filter(Boolean).join('\n');
        const soundText = t.mos ? 'MOS' : (t.soundRoll || t.soundFile ? `${t.soundRoll || '—'} / ${t.soundFile || '—'}` : '—');
        const opticsText = [t.lens, t.tStop ? `T${t.tStop.replace(/^T/i, '')}` : '', t.fps ? `${t.fps}fps` : '', t.filter].filter(Boolean).join(' · ');
        const statusLabel = t.circled ? '★ CIRCLE' : (TAKE_STATUS_MAP[t.status]?.label?.toUpperCase() ?? t.status.toUpperCase());

        doc.setFont('helvetica', 'normal'); doc.setFontSize(7.8);
        const noteLines = doc.splitTextToSize(noteText || '', colByKey.notes.w - 8) as string[];
        const camLines = hasTechDetails ? camText.split('\n') : [''];
        const rh = Math.max(16, Math.max(noteLines.length, camLines.length) * 9.5 + 6);

        if (y + rh > BOTTOM) {
          newPage();
          drawScriptySceneBar(doc, p, sg.scene, M, y, CW, '(cont.)');
          y += 17;
        }

        if (t.circled) {
          doc.setFillColor(254, 243, 199); // soft amber highlight for circled takes
          doc.rect(M, y, CW, rh, 'F');
        }
        doc.setDrawColor(220); doc.line(M, y + rh, PW - M, y + rh);

        doc.setTextColor(0);
        doc.setFont('helvetica', t.circled ? 'bold' : 'normal');
        doc.setFontSize(8);
        doc.text(clip(doc, t.slate || '—', colByKey.slate.w - 6), colByKey.slate.x + 4, y + 10.5);
        doc.text(`T${t.takeNumber}`, colByKey.take.x + colByKey.take.w / 2, y + 10.5, { align: 'center' });

        doc.setFont('helvetica', 'bold'); doc.setFontSize(7.2);
        if (t.mos) doc.setTextColor(194, 65, 12);
        else doc.setTextColor(21, 128, 61);
        doc.text(t.mos ? 'MOS' : 'Sync', colByKey.audio.x + colByKey.audio.w / 2, y + 10.5, { align: 'center' });

        doc.setFont('helvetica', 'bold'); doc.setFontSize(7);
        if (t.circled) doc.setTextColor(180, 83, 9);
        else if (t.status === 'ng') doc.setTextColor(185, 28, 28);
        else if (t.status === 'good') doc.setTextColor(21, 128, 61);
        else doc.setTextColor(70);
        doc.text(statusLabel, colByKey.status.x + colByKey.status.w / 2, y + 10.5, { align: 'center' });

        doc.setTextColor(20); doc.setFont('helvetica', 'normal'); doc.setFontSize(7.4);
        if (hasTechDetails) {
          doc.text(camLines, colByKey.cam.x + 4, y + 10.5);
          doc.text(clip(doc, soundText, colByKey.sound.w - 6), colByKey.sound.x + 4, y + 10.5);
          doc.text(formatDurationSec(t.durationSec) || '—', colByKey.dur.x + colByKey.dur.w - 4, y + 10.5, { align: 'right' });
          doc.text(clip(doc, opticsText || '—', colByKey.optics.w - 6), colByKey.optics.x + 4, y + 10.5);
        }
        if (noteLines.length) doc.text(noteLines, colByKey.notes.x + 4, y + 10.5);

        y += rh;
      }
      y += 8;
    }
  }

  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7); doc.setTextColor(120);
    doc.text(`${p.title || 'Untitled'} — Generated by OpenGate`, M, PH - 16);
    doc.text(`Page ${i} of ${totalPages}`, PW - M, PH - 16, { align: 'right' });
  }
  return doc;
}

export function dailyProgressPdf(p: Project, d: Derived, dayId: Id): jsPDF {
  const PW = 612, PH = 792, M = 36, CW = PW - 2 * M;
  const doc = new jsPDF({ unit: 'pt', format: 'letter', orientation: 'portrait' });
  doc.setLineWidth(0.5);

  const dayInfo = shootDays(p).find((x) => x.day.id === dayId);
  const report = p.dailyReports?.[dayId];
  const prog = reportProgress(p, d, dayId);
  const tSum = dayTakeSummary(p.takes ?? [], dayId);
  const scripty = scriptSupervisorName(p);

  let y = 38;
  doc.setFont('helvetica', 'bold'); doc.setFontSize(15); doc.setTextColor(0);
  doc.text(p.title || 'Untitled', M, y);
  doc.setFontSize(10); doc.text('DAILY PROGRESS REPORT', PW - M, y, { align: 'right' });
  y += 14;
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(70);
  const meta = [
    prog.dayNumber ? `Day ${prog.dayNumber} of ${prog.dayCount}` : 'Shoot Day',
    dayInfo ? formatDate(dayInfo.day.date) : '',
    p.production?.director ? `Director: ${p.production.director}` : '',
    scripty ? `Script Sup: ${scripty}` : '',
  ].filter(Boolean).join('   |   ');
  doc.text(meta, M, y);
  y += 8;
  doc.setDrawColor(100); doc.line(M, y, PW - M, y);
  y += 14;

  // Actual Times grid
  doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.setTextColor(0);
  doc.text('ACTUAL TIMES', M, y);
  y += 5;
  const timeFields: [string, string | undefined][] = [
    ['Crew Call', report?.times?.crewCall],
    ['Shooting Call', report?.times?.shootingCall],
    ['1st Shot', report?.times?.firstShot],
    ['Lunch Out', report?.times?.lunchStart],
    ['Lunch In', report?.times?.lunchEnd],
    ['1st Shot Post', report?.times?.firstShotAfterLunch],
    ['Camera Wrap', report?.times?.cameraWrap],
    ['Crew Wrap', report?.times?.crewWrap],
    ['Last Out', report?.times?.lastOut],
  ];
  const cellW = CW / 3;
  timeFields.forEach(([label, val], idx) => {
    const col = idx % 3;
    const row = Math.floor(idx / 3);
    const tx = M + col * cellW;
    const ty = y + row * 22;
    doc.setDrawColor(210); doc.rect(tx, ty, cellW, 22, 'S');
    doc.setFont('helvetica', 'bold'); doc.setFontSize(6.5); doc.setTextColor(100);
    doc.text(label.toUpperCase(), tx + 5, ty + 8);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(0);
    doc.text(val || '—', tx + 5, ty + 18);
  });
  y += 66 + 16;

  // Progress Grid
  doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.setTextColor(0);
  doc.text(`SCRIPT & SHOOT PROGRESS  (${prog.percentPages.toDate}% pages shot to date)`, M, y);
  y += 6;
  const pCols = [130, 82, 82, 82, 82, CW - 458];
  const headers = ['METRIC', 'IN SCRIPT', 'PREVIOUS', 'TODAY', 'TO DATE', 'REMAINING'];
  doc.setFillColor(241, 245, 249); doc.rect(M, y, CW, 17, 'F');
  doc.setDrawColor(190); doc.rect(M, y, CW, 17, 'S');
  let px = M;
  doc.setFont('helvetica', 'bold'); doc.setFontSize(7); doc.setTextColor(60);
  headers.forEach((h, i) => {
    doc.text(h, i === 0 ? px + 6 : px + pCols[i] - 6, y + 11.5, i === 0 ? undefined : { align: 'right' });
    px += pCols[i];
  });
  y += 17;
  const pRows: [string, string, string, string, string, string][] = [
    ['Scenes', String(prog.scenes.inScript), String(prog.scenes.previous), String(prog.scenes.today), String(prog.scenes.toDate), String(prog.scenes.remaining)],
    ['Pages (eighths)', formatEighths(prog.eighths.inScript), formatEighths(prog.eighths.previous), formatEighths(prog.eighths.today), formatEighths(prog.eighths.toDate), formatEighths(prog.eighths.remaining)],
    ['Est. Screen Time (min)', String(prog.minutes.inScript), String(prog.minutes.previous), String(prog.minutes.today), String(prog.minutes.toDate), String(prog.minutes.remaining)],
    ['Setups', String(prog.setups.inScript), String(prog.setups.previous), String(prog.setups.today), String(prog.setups.toDate), String(prog.setups.remaining)],
  ];
  for (const r of pRows) {
    px = M;
    doc.setDrawColor(220); doc.rect(M, y, CW, 18, 'S');
    r.forEach((val, i) => {
      doc.setFont('helvetica', i === 0 || i === 3 ? 'bold' : 'normal');
      doc.setFontSize(8.5); doc.setTextColor(0);
      doc.text(val, i === 0 ? px + 6 : px + pCols[i] - 6, y + 12, i === 0 ? undefined : { align: 'right' });
      px += pCols[i];
    });
    y += 18;
  }
  y += 8;
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(50);
  doc.text(
    `Take Log Today:  ${tSum.totalTakes} takes  ·  ${tSum.circledTakes} circled  ·  ${tSum.uniqueSetups} slates  ·  Total runtime ${formatDurationSec(tSum.totalDurationSec) || '0:00'}  ·  Circled runtime ${formatDurationSec(tSum.circledDurationSec) || '0:00'}`,
    M, y + 6,
  );
  y += 22;

  // Scenes worked today
  doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.setTextColor(0);
  doc.text('SCENES WORKED TODAY', M, y);
  y += 6;
  const entries = report?.scenes ?? [];
  if (!entries.length) {
    doc.setFont('helvetica', 'italic'); doc.setFontSize(8); doc.setTextColor(100);
    doc.text('No scene progress entries recorded for this day.', M, y + 12);
    y += 22;
  } else {
    for (const e of entries) {
      const sc = d.sceneById.get(e.sceneId);
      const total = sc ? sceneEighths(p, sc) : 0;
      const eText = e.eighths !== undefined ? formatEighths(e.eighths) : (e.status === 'complete' && total ? formatEighths(total) : '—');
      doc.setDrawColor(220); doc.rect(M, y, CW, 17, 'S');
      doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.setTextColor(0);
      doc.text(clip(doc, sc ? `Sc ${sc.number} — ${sc.heading}` : 'Removed scene', CW - 140), M + 6, y + 11.5);
      doc.setFont('helvetica', 'normal');
      doc.text(`${e.status.toUpperCase()}  ·  ${eText} pgs`, PW - M - 6, y + 11.5, { align: 'right' });
      y += 17;
    }
  }
  y += 14;

  // Digital Media & DIT Backup
  doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.setTextColor(0);
  doc.text('DIGITAL MEDIA & DIT BACKUP', M, y);
  y += 6;
  doc.setDrawColor(210); doc.rect(M, y, CW, 34, 'S');
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5);
  const mediaLine = `Cards: ${report?.media?.cards ?? 0}   |   Data: ${report?.media?.gigabytes ?? 0} GB   |   Recorded: ${report?.media?.recordedMinutes ?? 0} min   |   Backed up: ${report?.media?.backedUp ? 'YES ✓' : 'NO'}`;
  doc.text(mediaLine, M + 8, y + 14);
  doc.setFontSize(7.5); doc.setTextColor(70);
  const rolls = [
    tSum.camRolls.length ? `Cam Rolls: ${tSum.camRolls.join(', ')}` : '',
    tSum.bCamRolls.length ? `B-Cam: ${tSum.bCamRolls.join(', ')}` : '',
    tSum.soundRolls.length ? `Sound Rolls: ${tSum.soundRolls.join(', ')}` : '',
    report?.media?.notes ? `Note: ${report.media.notes}` : '',
  ].filter(Boolean).join('   •   ');
  doc.text(clip(doc, rolls || 'No camera/sound rolls logged today.', CW - 16), M + 8, y + 27);
  y += 48;

  // Extras
  if (report?.extras?.length) {
    doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.setTextColor(0);
    doc.text('BACKGROUND / EXTRAS', M, y);
    y += 6;
    for (const ex of report.extras) {
      doc.setDrawColor(220); doc.rect(M, y, CW, 16, 'S');
      doc.setFont('helvetica', 'normal'); doc.setFontSize(8);
      doc.text(clip(doc, `${ex.description} (×${ex.count})`, CW - 120), M + 6, y + 11);
      doc.text([ex.call, ex.dismiss].filter(Boolean).join(' – ') || '', PW - M - 6, y + 11, { align: 'right' });
      y += 16;
    }
    y += 14;
  }

  // Notes
  doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.setTextColor(0);
  doc.text('DELAYS, INJURIES & PRODUCTION NOTES', M, y);
  y += 6;
  const noteLines = doc.splitTextToSize(report?.notes?.trim() || 'None reported.', CW - 14) as string[];
  const nh = Math.max(54, noteLines.length * 11 + 14);
  doc.setDrawColor(210); doc.rect(M, y, CW, nh, 'S');
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(20);
  doc.text(noteLines, M + 7, y + 14);

  doc.setFont('helvetica', 'normal'); doc.setFontSize(7); doc.setTextColor(120);
  doc.text(`${p.title || 'Untitled'} — Daily Progress Report`, M, PH - 18);
  doc.text('Generated by OpenGate', PW - M, PH - 18, { align: 'right' });
  return doc;
}

export async function facingPagePdfAsync(p: Project, d: Derived, sceneId: Id): Promise<jsPDF> {
  const photos = new Map<Id, { data: string; w: number; h: number }>();
  const cont = p.sceneContinuity?.[sceneId];
  for (const id of cont?.photoIds ?? []) {
    const blob = await getMedia(id);
    if (!blob) continue;
    try {
      const img = await blobToImage(blob);
      const c = document.createElement('canvas');
      const s = Math.min(1, 800 / Math.max(img.naturalWidth, img.naturalHeight));
      c.width = Math.max(1, Math.round(img.naturalWidth * s));
      c.height = Math.max(1, Math.round(img.naturalHeight * s));
      const g = c.getContext('2d')!;
      g.fillStyle = '#fff';
      g.fillRect(0, 0, c.width, c.height);
      g.drawImage(img, 0, 0, c.width, c.height);
      photos.set(id, { data: c.toDataURL('image/jpeg', 0.85), w: c.width, h: c.height });
    } catch { /* unreadable image */ }
  }
  return facingPagePdf(p, d, sceneId, photos);
}

export function facingPagePdf(
  p: Project,
  d: Derived,
  sceneId: Id,
  photos?: Map<Id, { data: string; w: number; h: number }>,
): jsPDF {
  const PW = 612, PH = 792, M = 36, CW = PW - 2 * M;
  const doc = new jsPDF({ unit: 'pt', format: 'letter', orientation: 'portrait' });
  const sc = d.sceneById.get(sceneId) ?? null;
  const cont = p.sceneContinuity?.[sceneId] ?? {};
  const takes = (p.takes ?? []).filter((t) => t.sceneId === sceneId);
  const scripty = scriptSupervisorName(p);

  let y = 38;
  doc.setFont('helvetica', 'bold'); doc.setFontSize(14); doc.setTextColor(0);
  doc.text(p.title || 'Untitled', M, y);
  doc.setFontSize(9.5); doc.text('SCENE CONTINUITY / FACING PAGE', PW - M, y, { align: 'right' });
  y += 12;
  drawScriptySceneBar(doc, p, sc, M, y, CW, sc ? `${formatEighths(sceneEighths(p, sc))} pgs · ${takes.length} takes` : `${takes.length} takes`);
  y += 26;
  if (scripty) {
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(80);
    doc.text(`Script Supervisor: ${scripty}`, M, y - 2);
    y += 10;
  }

  const fields: [string, string | undefined][] = [
    ['Story Day', cont.storyDay],
    ['Time / Lighting Note', cont.timeNote],
    ['Eyeline / Screen Dir', cont.eyeline],
    ['Wardrobe', cont.wardrobe],
    ['Hair & Makeup', cont.hairMakeup],
    ['Props & Action Match', cont.props],
    ['Dialogue Changes', cont.dialogueChanges],
    ['General Continuity', cont.notes],
  ];
  for (const [label, val] of fields) {
    const lines = doc.splitTextToSize(val?.trim() || '—', CW - 120) as string[];
    const rh = Math.max(18, lines.length * 10 + 8);
    if (y + rh > PH - 44) { doc.addPage(); y = 38; }
    doc.setDrawColor(215); doc.rect(M, y, CW, rh, 'S');
    doc.setFont('helvetica', 'bold'); doc.setFontSize(7.5); doc.setTextColor(70);
    doc.text(label.toUpperCase(), M + 6, y + 12);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(0);
    doc.text(lines, M + 114, y + 12);
    y += rh;
  }
  y += 14;

  // Logged takes for this scene
  doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.setTextColor(0);
  doc.text('SLATES & TAKES', M, y);
  y += 6;
  if (!takes.length) {
    doc.setFont('helvetica', 'italic'); doc.setFontSize(8); doc.setTextColor(100);
    doc.text('No takes logged for this scene yet.', M, y + 12);
    y += 22;
  } else {
    for (const t of takes) {
      if (y + 20 > PH - 44) { doc.addPage(); y = 38; }
      if (t.circled) { doc.setFillColor(254, 243, 199); doc.rect(M, y, CW, 18, 'F'); }
      doc.setDrawColor(220); doc.rect(M, y, CW, 18, 'S');
      doc.setFont('helvetica', t.circled ? 'bold' : 'normal'); doc.setFontSize(8); doc.setTextColor(0);
      const label = `${t.slate} T${t.takeNumber}  ${t.circled ? '★ CIRCLE' : (TAKE_STATUS_MAP[t.status]?.short ?? t.status.toUpperCase())}`;
      doc.text(label, M + 6, y + 12);
      const mid = `${t.camRoll}/${t.camClip}  ${t.mos ? 'MOS' : `${t.soundRoll}/${t.soundFile}`}  ${formatDurationSec(t.durationSec)}`;
      doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(60);
      doc.text(mid, M + 140, y + 12);
      doc.text(clip(doc, t.notes || '', CW - 295), M + 290, y + 12);
      y += 18;
    }
  }

  // Reference photos
  const photoEntries = (cont.photoIds ?? []).map((id) => photos?.get(id)).filter((x): x is { data: string; w: number; h: number } => !!x);
  if (photoEntries.length) {
    y += 16;
    if (y + 110 > PH - 40) { doc.addPage(); y = 38; }
    doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.setTextColor(0);
    doc.text('CONTINUITY REFERENCE PHOTOS', M, y);
    y += 8;
    const cols = 3, gap = 8, tw = (CW - gap * (cols - 1)) / cols;
    photoEntries.forEach((ph, i) => {
      const col = i % cols;
      const th = Math.min(115, tw * (ph.h / Math.max(1, ph.w)));
      if (col === 0 && i > 0) y += 123;
      if (y + th > PH - 40) { doc.addPage(); y = 38; }
      doc.addImage(ph.data, 'JPEG', M + col * (tw + gap), y, tw, th);
      doc.setDrawColor(200); doc.rect(M + col * (tw + gap), y, tw, th, 'S');
    });
  }

  return doc;
}
