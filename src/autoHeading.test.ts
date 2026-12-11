import { describe, expect, it } from 'vitest';
import { EditorState, TextSelection } from 'prosemirror-state';
import { buildPlugins } from './script/commands';
import { schema } from './script/schema';

// Typing a scene heading where Enter put you after dialogue (a character line) makes it a heading,
// like it already did on an action line. Only the line being typed changes.
describe('scene headings typed on a character line', () => {
  const make = (blocks: [string, string][], cursorBlock: number) => {
    const doc = schema.node('doc', null, blocks.map(([t, x]) => schema.node(t, t === 'sceneHeading' ? { sceneId: 'h' + x.length } : null, x ? schema.text(x) : [])));
    let s = EditorState.create({ doc, plugins: buildPlugins({ onKey: () => false }) });
    let pos = 0; for (let i = 0; i < cursorBlock; i++) pos += doc.child(i).nodeSize;
    s = s.apply(s.tr.setSelection(TextSelection.create(s.doc, pos + 1 + doc.child(cursorBlock).content.size)));
    return s;
  };
  const types = (s: EditorState) => Array.from({ length: s.doc.childCount }, (_, i) => s.doc.child(i).type.name);
  it('turns the character line you type "EXT. " into a scene heading', () => {
    let s = make([['sceneHeading', 'INT. KITCHEN - NIGHT'], ['character', 'MAYA'], ['dialogue', 'Not tonight.'], ['character', 'EXT.']], 3);
    s = s.apply(s.tr.insertText(' '));
    expect(types(s)).toEqual(['sceneHeading', 'character', 'dialogue', 'sceneHeading']);
    expect(s.doc.child(3).attrs.sceneId).toBeTruthy();
  });
  it('leaves other character lines alone, and plain names', () => {
    let s = make([['character', 'INT. ODD NAME'], ['dialogue', 'Hi.'], ['character', 'INTERN']], 2);
    s = s.apply(s.tr.insertText('S'));
    expect(types(s)).toEqual(['character', 'dialogue', 'character']);
  });
});
