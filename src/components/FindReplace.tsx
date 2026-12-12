import { useEffect, useMemo, useState } from 'react';
import { TextSelection } from 'prosemirror-state';
import { session } from '../script/session';

interface Match { from: number; to: number }

function findAll(query: string, caseSensitive: boolean): Match[] {
  const s = session.state;
  if (!s || !query) return [];
  const out: Match[] = [];
  const q = caseSensitive ? query : query.toLowerCase();
  s.doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;
    const text = caseSensitive ? node.textContent : node.textContent.toLowerCase();
    let i = text.indexOf(q);
    while (i >= 0) {
      out.push({ from: pos + 1 + i, to: pos + 1 + i + q.length });
      i = text.indexOf(q, i + q.length);
    }
    return false;
  });
  return out;
}

export function FindReplace({ onClose }: { onClose: () => void }) {
  const [q, setQ] = useState('');
  const [rep, setRep] = useState('');
  const [cs, setCs] = useState(false);
  const [idx, setIdx] = useState(-1);
  const [docRef, setDocRef] = useState(() => session.state?.doc);

  useEffect(() => session.subscribe((s) => setDocRef((prev) => (prev === s.doc ? prev : s.doc))), []);

  const matches = useMemo(() => findAll(q, cs), [q, cs, docRef]);
  const safeIdx = idx >= 0 && idx < matches.length ? idx : -1;

  const selectMatch = (list: Match[], i: number) => {
    const m = list[i];
    if (!m) return;
    setIdx(i);
    session.run((s) => s.tr.setSelection(TextSelection.create(s.doc, m.from, m.to)).scrollIntoView());
    session.view?.focus();
  };

  const go = (dir: 1 | -1) => {
    const live = findAll(q, cs);
    if (!live.length) { setIdx(-1); return; }
    const base = safeIdx >= 0 ? safeIdx : dir === 1 ? -1 : 0;
    const n = (base + dir + live.length) % live.length;
    selectMatch(live, n);
  };
  const replaceOne = () => {
    const live = findAll(q, cs);
    const m = live[safeIdx];
    if (!m) return go(1);
    const afterPos = m.from + rep.length;
    session.run((s) => s.tr.insertText(rep, m.from, m.to));
    // Re-scan and advance to the next match after the replacement so e.g. "foo" -> "foobar" never loops.
    const nextList = findAll(q, cs);
    if (!nextList.length) { setIdx(-1); return; }
    const nextIdx = nextList.findIndex((x) => x.from >= afterPos);
    selectMatch(nextList, nextIdx >= 0 ? nextIdx : 0);
  };
  const replaceAll = () => {
    const live = findAll(q, cs);
    if (!live.length) return;
    session.run((s) => {
      const tr = s.tr;
      for (const m of [...live].reverse()) tr.insertText(rep, m.from, m.to);
      return tr;
    });
    setIdx(-1);
  };

  return (
    <div className="find-panel" onKeyDown={(e) => { if (e.key === 'Escape') onClose(); if (e.key === 'Enter') { e.preventDefault(); go(e.shiftKey ? -1 : 1); } }}>
      <input autoFocus placeholder="Find" value={q} onChange={(e) => { setQ(e.target.value); setIdx(-1); }} />
      <input placeholder="Replace with" value={rep} onChange={(e) => setRep(e.target.value)} />
      <label className="check"><input type="checkbox" checked={cs} onChange={(e) => { setCs(e.target.checked); setIdx(-1); }} /> Aa</label>
      <span className="muted small">{matches.length ? `${safeIdx >= 0 ? safeIdx + 1 : '–'} / ${matches.length}` : 'No matches'}</span>
      <button onClick={() => go(-1)}>↑</button>
      <button onClick={() => go(1)}>↓</button>
      <button onClick={replaceOne}>Replace</button>
      <button onClick={replaceAll}>All</button>
      <button className="icon-btn" onClick={onClose}>×</button>
    </div>
  );
}
