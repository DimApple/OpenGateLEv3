import { Fragment, Slice, type NodeType, type ResolvedPos } from 'prosemirror-model';
import type { EditorProps } from 'prosemirror-view';
import { schema } from './schema';

// Pasting into the screenplay keeps the line type you're on.
//
// ProseMirror's defaults turn unknown pasted paragraphs into the schema's first block
// (Scene Heading), and every screenplay element is `defining`, so pasting onto an empty
// line could swap that line into a heading. These helpers make plain text, text from
// other apps, and part of a single copied line all take the cursor line's type. Copying
// several whole lines inside Open Gate still keeps each line's own type.

/** True when clipboard HTML came from the Open Gate screenplay (its lines carry `el-<type>` classes). */
export function isScreenplayHtml(html: string): boolean {
  return /class="[^"]*\bel-(sceneHeading|action|character|parenthetical|dialogue|transition|centered|shot|lyric|pageBreak)\b/.test(html);
}

function lineType($pos: ResolvedPos): NodeType {
  const parent = $pos.parent;
  return parent.isTextblock && parent.type.spec.group === 'block' ? parent.type : schema.nodes.action;
}

/** Plain text as a slice in the cursor line's type: one line goes inline, more lines become lines of that type. */
export function textToSlice(text: string, $pos: ResolvedPos): Slice {
  const lines = text.replace(/\r\n?/g, '\n').replace(/\t/g, ' ').split('\n');
  while (lines.length > 1 && lines[lines.length - 1] === '') lines.pop();
  if (lines.length === 1) {
    return lines[0] ? new Slice(Fragment.from(schema.text(lines[0])), 0, 0) : Slice.empty;
  }
  const type = lineType($pos);
  const blocks = lines.map((l) => type.create(null, l ? schema.text(l) : null));
  return new Slice(Fragment.fromArray(blocks), 1, 1);
}

/** A slice holding part of a single line pastes as text, so the line you paste into keeps its type. */
export function adaptPastedSlice(slice: Slice): Slice {
  let { content } = slice;
  // A triple-click copy ends at the start of the next line: an empty, open trailing line.
  if (content.childCount === 2 && slice.openEnd > 0 && content.lastChild!.isTextblock && content.lastChild!.content.size === 0) {
    content = Fragment.from(content.firstChild!);
  }
  if (content.childCount !== 1) return slice;
  const only = content.firstChild!;
  if (!only.isTextblock) return slice;
  return new Slice(only.content, 0, 0);
}

/** EditorView props wiring the paste rules in (used by ScriptEditor). */
export const pasteProps: Pick<EditorProps, 'clipboardTextParser' | 'transformPasted' | 'handlePaste'> = {
  clipboardTextParser: (text, $context) => textToSlice(text, $context),
  transformPasted: (slice) => adaptPastedSlice(slice),
  handlePaste: (view, event) => {
    const data = event.clipboardData;
    const html = data?.getData('text/html') ?? '';
    if (!html || isScreenplayHtml(html)) return false;
    // Text from another app (Docs, Word, a web page): paste its words in the current line type.
    const text = data?.getData('text/plain') ?? '';
    if (!text) return false;
    const tr = view.state.tr.replaceSelection(textToSlice(text, view.state.selection.$from));
    view.dispatch(tr.scrollIntoView().setMeta('paste', true).setMeta('uiEvent', 'paste'));
    return true;
  },
};
