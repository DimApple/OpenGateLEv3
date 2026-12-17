import { describe, expect, it } from 'vitest';
import { DOMParser as PMDOMParser, DOMSerializer, Fragment, Slice } from 'prosemirror-model';
import { EditorState, TextSelection } from 'prosemirror-state';
import { schema } from './script/schema';
import { EditorView } from 'prosemirror-view';
import { adaptPastedSlice, isScreenplayHtml, pasteProps, textToSlice } from './script/paste';

// A heading, then an empty dialogue line with the cursor in it.
function stateOn(type: 'dialogue' | 'action' | 'character', text = '') {
  const doc = schema.node('doc', null, [
    schema.node('sceneHeading', { sceneId: 's1' }, schema.text('INT. BOOTH - NIGHT')),
    schema.node(type, null, text ? schema.text(text) : undefined),
  ]);
  const end = doc.content.size - 1;
  return EditorState.create({ doc, selection: TextSelection.create(doc, end) });
}

const types = (s: EditorState) => s.doc.content.content.map((n) => `${n.type.name}:${n.textContent}`);

describe('pasting into the screenplay keeps the line type', () => {
  it('one line of plain text goes into the current line, which keeps its type', () => {
    const s = stateOn('dialogue');
    const next = s.apply(s.tr.replaceSelection(textToSlice('Hold the reel steady.', s.selection.$from)));
    expect(types(next)).toEqual(['sceneHeading:INT. BOOTH - NIGHT', 'dialogue:Hold the reel steady.']);
  });

  it('several lines of plain text become lines of the current type, not scene headings', () => {
    const s = stateOn('action', 'Maya ');
    const next = s.apply(s.tr.replaceSelection(textToSlice('threads the film.\nTheo watches.\n', s.selection.$from)));
    expect(types(next)).toEqual(['sceneHeading:INT. BOOTH - NIGHT', 'action:Maya threads the film.', 'action:Theo watches.']);
  });

  it('part of a copied heading pasted on an empty dialogue line stays dialogue', () => {
    const s = stateOn('dialogue');
    const copied = new Slice(Fragment.from(schema.node('sceneHeading', null, schema.text('BOOTH'))), 1, 1);
    const next = s.apply(s.tr.replaceSelection(adaptPastedSlice(copied)));
    expect(types(next)).toEqual(['sceneHeading:INT. BOOTH - NIGHT', 'dialogue:BOOTH']);
  });

  it('a triple-clicked heading line (ending at the next line) pastes as the current type', () => {
    const s = stateOn('character');
    const copied = new Slice(Fragment.fromArray([
      schema.node('sceneHeading', null, schema.text('EXT. ROOF - DAY')),
      schema.node('action'),
    ]), 1, 1);
    const next = s.apply(s.tr.replaceSelection(adaptPastedSlice(copied)));
    expect(types(next)).toEqual(['sceneHeading:INT. BOOTH - NIGHT', 'character:EXT. ROOF - DAY']);
  });

  it('several whole lines copied inside Open Gate keep their own types', () => {
    const copied = new Slice(Fragment.fromArray([
      schema.node('character', null, schema.text('MAYA')),
      schema.node('dialogue', null, schema.text('Ready.')),
    ]), 1, 1);
    expect(adaptPastedSlice(copied)).toBe(copied);
  });

  it('tells Open Gate screenplay HTML from other apps', () => {
    const frag = DOMSerializer.fromSchema(schema).serializeFragment(Fragment.from(schema.node('dialogue', null, schema.text('Hi'))));
    const div = document.createElement('div');
    div.appendChild(frag);
    expect(isScreenplayHtml(div.innerHTML)).toBe(true);
    expect(isScreenplayHtml('<meta charset="utf-8"><p style="margin:0">From Google Docs</p>')).toBe(false);
    // Sanity: ProseMirror would read our own HTML back as the same type.
    const back = PMDOMParser.fromSchema(schema).parse(div);
    expect(back.firstChild?.type.name).toBe('dialogue');
  });
});

// ---- Through ProseMirror's own paste handling (what Ctrl+V does in the editor) ----

function viewOn(type: 'dialogue' | 'action' | 'character', withFix: boolean) {
  const host = document.createElement('div');
  document.body.appendChild(host);
  return new EditorView(host, { state: stateOn(type), ...(withFix ? pasteProps : {}) });
}

function firePaste(view: EditorView, text: string, html?: string) {
  const data: Record<string, string> = { 'text/plain': text, ...(html ? { 'text/html': html } : {}) };
  const ev = new Event('paste', { bubbles: true, cancelable: true }) as Event & { clipboardData: unknown };
  ev.clipboardData = { getData: (t: string) => data[t] ?? '', types: Object.keys(data), files: [], items: [] };
  view.dom.dispatchEvent(ev);
}

describe('Ctrl+V in the editor', () => {
  it('without the fix, pasting into an empty dialogue line made it a scene heading (the reported bug)', () => {
    const v = viewOn('dialogue', false);
    firePaste(v, 'Hold the reel steady.', '<meta charset="utf-8"><p>Hold the reel steady.</p>');
    expect(types(v.state)[1]).toBe('sceneHeading:Hold the reel steady.');
    v.destroy();
  });

  it('plain text, another app\'s HTML, and multi-line text keep the cursor line type', () => {
    const a = viewOn('dialogue', true);
    firePaste(a, 'Hold the reel steady.');
    expect(types(a.state)).toEqual(['sceneHeading:INT. BOOTH - NIGHT', 'dialogue:Hold the reel steady.']);
    a.destroy();

    const b = viewOn('character', true);
    firePaste(b, 'MAYA', '<meta charset="utf-8"><p style="margin:0">MAYA</p>');
    expect(types(b.state)).toEqual(['sceneHeading:INT. BOOTH - NIGHT', 'character:MAYA']);
    b.destroy();

    const c = viewOn('action', true);
    firePaste(c, 'Maya threads the film.\nTheo watches.');
    expect(types(c.state)).toEqual(['sceneHeading:INT. BOOTH - NIGHT', 'action:Maya threads the film.', 'action:Theo watches.']);
    c.destroy();
  });

  it('a word copied from a heading inside Open Gate pastes as dialogue on a dialogue line', () => {
    const v = viewOn('dialogue', true);
    firePaste(v, 'BOOTH', '<p class="el el-sceneHeading" data-pm-slice="1 1 []">BOOTH</p>');
    expect(types(v.state)).toEqual(['sceneHeading:INT. BOOTH - NIGHT', 'dialogue:BOOTH']);
    v.destroy();
  });

  it('whole lines copied inside Open Gate keep their own types', () => {
    const v = viewOn('action', true);
    firePaste(v, 'MAYA\nReady.', '<p class="el el-character" data-pm-slice="1 1 []">MAYA</p><p class="el el-dialogue">Ready.</p>');
    expect(types(v.state).slice(1)).toEqual(['character:MAYA', 'dialogue:Ready.']);
    v.destroy();
  });
});
