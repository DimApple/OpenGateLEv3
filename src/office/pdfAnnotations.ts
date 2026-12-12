export type Point = [number, number];
export type Quad = [Point, Point, Point, Point];
export type Mark = { page: number; kind: 'Highlight' | 'Underline' | 'StrikeOut'; quads: Quad[] } | { page: number; kind: 'Text' | 'Signature'; point: Point; text: string; size?: NoteSize } | { page: number; kind: 'Ink'; points: Point[] } | {page:number; kind:'FreeText';point:Point;text:string;fontSize:number;color:string};
// Translate a draft signature or ink stroke without mutating the undo history.
export function translateSignature(mark:Mark,delta:Point):Mark {
  const shift=(p:Point):Point=>[p[0]+delta[0],p[1]+delta[1]];
  if(mark.kind==='Ink')return {...mark,points:mark.points.map(shift)};
  if(mark.kind==='Signature'||mark.kind==='FreeText')return {...mark,point:shift(mark.point)};
  return mark;
}
export const NOTE_WIDTH = 180, NOTE_HEIGHT = 100;
export type NoteSize = [number, number];
export type SavedNote = { page: number; id: string; point: Point; text: string; size: NoteSize; legacy: boolean };
export type NoteMove = { id: string; page: number; point: Point; text?: string; size?: NoteSize };
export function noteRect(point: Point, size: NoteSize = [NOTE_WIDTH,NOTE_HEIGHT]): [number,number,number,number] { return [point[0],point[1]-size[1],point[0]+size[0],point[1]]; }
export function wrapNote(text: string, width: number, measure: (s:string)=>number): string[] {
  const lines:string[]=[];
  for(const paragraph of text.split('\n')) { let line=''; for(const c of paragraph){if(line && measure(line+c)>Math.max(1,width-16)){lines.push(line);line='';}line+=c;} lines.push(line); }
  return lines;
}
export function fitNoteSize(text:string, width=NOTE_WIDTH): NoteSize {
  return [width,Math.max(NOTE_HEIGHT, 24+13*wrapNote(text,width,s=>Array.from(s).length*10).length)];
}
export async function readSavedNotes(blob: Blob): Promise<SavedNote[]> {
  const p=await import('pdf-lib'); const doc=await p.PDFDocument.load(await blob.arrayBuffer());
  return doc.getPages().flatMap((page,index)=>{
    const annots=page.node.Annots(); const result:SavedNote[]=[];
    if(!annots)return result;
    for(let i=0;i<annots.size();i++){
      const ref=annots.get(i); if(!(ref instanceof p.PDFRef))continue;
      const a=doc.context.lookup(ref); if(!(a instanceof p.PDFDict))continue;
      const subtype=a.get(p.PDFName.of('Subtype'))?.toString();
      const owned=a.get(p.PDFName.of('Subj'))?.toString()==='(OpenGate sticky note)';
      if(!(subtype==='/Text'||(owned&&subtype==='/FreeText')))continue;
      const r=a.lookup(p.PDFName.of('Rect'),p.PDFArray).asRectangle();
      const t=a.lookup(p.PDFName.of('Contents')); if(!(t instanceof p.PDFHexString||t instanceof p.PDFString))continue;
      const text=t.decodeText(); const legacy=subtype==='/Text';
      result.push({page:index+1,id:ref.toString(),point:[r.x,r.y+r.height],text,size:legacy?fitNoteSize(text):[r.width,r.height],legacy});
    } return result;
  });
}
// Preview only: remove the exact note references represented by editable overlay cards.
export async function noteFreePreview(blob:Blob, notes:SavedNote[]):Promise<Uint8Array>{
  const p=await import('pdf-lib');const doc=await p.PDFDocument.load(await blob.arrayBuffer());
  const ids=new Set(notes.map(n=>`${n.page}:${n.id}`));
  doc.getPages().forEach((page,index)=>{const a=page.node.Annots();if(!a)return;const remove=new Set<string>();for(let i=0;i<a.size();i++){const ref=a.get(i);if(ids.has(`${index+1}:${ref.toString()}`)){remove.add(ref.toString());const dict=doc.context.lookup(ref);if(dict instanceof p.PDFDict){const popup=dict.get(p.PDFName.of('Popup'));if(popup)remove.add(popup.toString());}}}for(let i=a.size()-1;i>=0;i--)if(remove.has(a.get(i).toString()))a.remove(i);});
  return doc.save({updateFieldAppearances:false});
}
export type FormValue = { name: string; kind: 'text' | 'check' | 'choice' | 'radio'; value: string | boolean; options?: string[]; multiple?: boolean; selected?: string[] };
export async function readForm(blob: Blob): Promise<FormValue[]> {
  const p = await import('pdf-lib'); const doc = await p.PDFDocument.load(await blob.arrayBuffer());
  return doc.getForm().getFields().flatMap((f): FormValue[] => {
    if (f.isReadOnly()) return [];
    const name = f.getName();
    if (f instanceof p.PDFTextField) return [{name,kind:'text',value:f.getText() ?? ''}];
    if (f instanceof p.PDFCheckBox) return [{name,kind:'check',value:f.isChecked()}];
    if (f instanceof p.PDFDropdown || f instanceof p.PDFOptionList) return [{name,kind:'choice',value:f.getSelected()[0] ?? '', options:f.getOptions(),multiple:f.isMultiselect(),selected:f.getSelected()}];
    if (f instanceof p.PDFRadioGroup) return [{name,kind:'radio',value:f.getSelected() ?? '',options:f.getOptions()}];
    return [];
  });
}
export async function annotatedPdf(blob: Blob, marks: Mark[], values: FormValue[], moves: NoteMove[] = []): Promise<Blob> {
  const p = await import('pdf-lib'); const doc = await p.PDFDocument.load(await blob.arrayBuffer());
  const pages = doc.getPages();
  const saved = moves.length ? await readSavedNotes(blob) : [];
  const replacements = moves.map(move=>{
    const original=saved.find(n=>n.id===move.id&&n.page===move.page);
    if(!original)throw new Error('Saved note could not be located.');
    return {mark:{kind:'Text' as const,page:move.page,point:move.point,text:move.text??original.text,size:move.size??original.size},id:move.id};
  });
  const work:{mark:Mark;id?:string}[]=[...marks.map(mark=>({mark})),...replacements];
  for (const {mark:m,id} of work) {
    const page = pages[m.page-1]; if (!page) throw new Error('Annotation page is missing.');
    const rot = ((page.getRotation().angle % 360) + 360) % 360;
    const rad = (rot * Math.PI) / 180;
    const safeFor = (font: { encodeText: (s: string) => unknown }, text: string) =>
      Array.from(text).map((c) => { if (c === '\n') return c; try { font.encodeText(c); return c; } catch { return '?'; } }).join('');
    if(m.kind==='FreeText'){
      const font=await doc.embedFont(p.StandardFonts.Helvetica);
      const hex=/^#[0-9a-f]{6}$/i.test(m.color)?m.color:'#000000';
      const color=p.rgb(...([1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255) as [number,number,number]));
      const size=Math.max(6,Math.min(72,m.fontSize));
      const clean=safeFor(font,m.text);
      const step=size*1.2;
      const dx=Math.sin(rad)*step, dy=-Math.cos(rad)*step;
      for(const [i,line] of clean.split('\n').entries()) page.drawText(line,{x:m.point[0]+i*dx,y:m.point[1]+i*dy,size,font,color,...(rot?{rotate:p.degrees(rot)}:{})});
      continue;
    }
    if (m.kind === 'Signature') {
      const font = await doc.embedFont(p.StandardFonts.HelveticaOblique);
      page.drawText(safeFor(font, m.text),{x:m.point[0],y:m.point[1],size:18,font,color:p.rgb(0.08,0.15,0.35),...(rot?{rotate:p.degrees(rot)}:{})});
      continue;
    }
    const points = 'quads' in m ? m.quads.flat() : 'points' in m ? m.points : [m.point];
    const xs = points.map(x=>x[0]), ys = points.map(x=>x[1]);
    const pad = m.kind === 'Text' ? 18 : 2;
    const rect = m.kind==='Text'?noteRect(m.point,m.size):[Math.min(...xs)-2,Math.min(...ys)-2,Math.max(...xs)+pad,Math.max(...ys)+pad];
    const annot = doc.context.obj({Type:p.PDFName.of('Annot'), Subtype:p.PDFName.of(m.kind==='Text'?'FreeText':m.kind), Rect:rect, F:4, C:m.kind==='Highlight'?[1,0.85,0]:m.kind==='Text'?[1,0.8,0.1]:[0.1,0.25,0.8], ...( 'quads' in m ? {QuadPoints:m.quads.flat(2),CA:0.6} : 'points' in m ? {InkList:[m.points.flat()],BS:{W:2}} : {Contents:p.PDFHexString.fromText(m.text),Subj:p.PDFString.of('OpenGate sticky note'), DA:p.PDFString.of('/F1 10 Tf 0 g')})});
    // Explicit appearance stream keeps markup visible in readers that do not synthesize annotations.
    const local = (point: Point) => `${(point[0]-rect[0]).toFixed(3)} ${(point[1]-rect[1]).toFixed(3)}`;
    const path = (points: Point[]) => points.map((point,i)=>`${local(point)} ${i?'l':'m'}`).join(' ');
    let ops = 'q '; const midpoint=(a:Point,b:Point):Point=>[(a[0]+b[0])/2,(a[1]+b[1])/2];
    if ('quads' in m) {
      if (m.kind==='Highlight') ops += '/GS gs 1 .85 0 rg '+m.quads.map(([a,b,c,d])=>`${path([a,b,d,c])} h f`).join(' ');
      else ops += '.1 .25 .8 RG 1.5 w '+m.quads.map(([a,b,c,d])=>`${path(m.kind==='Underline'?[c,d]:[midpoint(a,c),midpoint(b,d)])} S`).join(' ');
    } else if ('points' in m) ops += '.1 .25 .8 RG 2 w 1 J 1 j '+path(m.points)+' S';
    else if(m.kind==='Text') {
      const font=await doc.embedFont(p.StandardFonts.Helvetica);
      const display=safeFor(font,m.text);
      const [width,height]=m.size??[NOTE_WIDTH,NOTE_HEIGHT];
      const boxW = rot === 90 || rot === 270 ? height : width;
      const boxH = rot === 90 || rot === 270 ? width : height;
      const rotCm = rot === 90 ? `0 1 -1 0 ${width} 0 cm ` : rot === 180 ? `-1 0 0 -1 ${width} ${height} cm ` : rot === 270 ? `0 -1 1 0 0 ${height} cm ` : '';
      const lines=wrapNote(display,boxW,line=>font.widthOfTextAtSize(line,10));
      const capacity=Math.max(1,Math.floor((boxH-15)/13)+1);
      const visible=lines.slice(0,capacity);if(lines.length>capacity)visible[capacity-1]='...' ;
      ops += `${rotCm}1 .94 .57 rg .55 .43 .12 RG 1 w .5 .5 ${boxW-1} ${boxH-1} re B 0 g BT /F1 10 Tf `+visible.map((line,i)=>`1 0 0 1 8 ${boxH-15-i*13} Tm ${font.encodeText(line).toString()} Tj`).join(' ')+' ET';
      const appearance=doc.context.flateStream(ops+' Q',{Type:p.PDFName.of('XObject'),Subtype:p.PDFName.of('Form'),BBox:[0,0,width,height],Resources:{Font:{F1:font.ref}}});
      annot.set(p.PDFName.of('AP'),doc.context.obj({N:doc.context.register(appearance)}));
      if(id){const annots=page.node.Annots();let replaced=false;if(annots)for(let i=0;i<annots.size();i++){const ref=annots.get(i);if(ref instanceof p.PDFRef&&ref.toString()===id){const original=doc.context.lookup(ref);if(original instanceof p.PDFDict&&original.has(p.PDFName.of('Popup'))) {const popup=original.get(p.PDFName.of('Popup'));for(let j=annots.size()-1;j>=0;j--)if(annots.get(j)===popup)annots.remove(j);}doc.context.assign(ref,annot);replaced=true;break;}}if(!replaced)throw new Error('Saved note could not be replaced.');}
      else page.node.addAnnot(doc.context.register(annot));continue;
    }
    const appearance = doc.context.flateStream(ops+' Q',{Type:p.PDFName.of('XObject'),Subtype:p.PDFName.of('Form'),BBox:[0,0,rect[2]-rect[0],rect[3]-rect[1]],Resources:{ExtGState:{GS:{Type:p.PDFName.of('ExtGState'),ca:.4,CA:.4,BM:p.PDFName.of('Multiply')}}}});
    annot.set(p.PDFName.of('AP'),doc.context.obj({N:doc.context.register(appearance)}));
    const ref = doc.context.register(annot); page.node.addAnnot(ref);
  }
  if(values.length) {
    const form = doc.getForm();
    for(const v of values) {
      const f = form.getField(v.name);
      if(f instanceof p.PDFTextField && v.kind==='text') f.setText(String(v.value));
      else if(f instanceof p.PDFCheckBox && v.kind==='check') v.value ? f.check() : f.uncheck();
      else if((f instanceof p.PDFDropdown || f instanceof p.PDFOptionList) && v.kind==='choice') {const selected=v.multiple?v.selected??[]:v.value?[String(v.value)]:[]; if(selected.length) f.select(selected); else f.clear();}
      else if(f instanceof p.PDFRadioGroup && v.kind==='radio') {if(v.value) f.select(String(v.value)); else f.clear();}
    }
    form.updateFieldAppearances();
  }
  return new Blob([new Uint8Array(await doc.save())],{type:'application/pdf'});
}
