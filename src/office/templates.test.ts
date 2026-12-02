import { describe, it, expect } from 'vitest';
import { productionTemplates, filterTemplates, createTemplateDocument } from './templates';
import { docSchema } from '../script/docSchema';
import { Node as PMNode } from 'prosemirror-model';
describe('Production templates',()=>{
 it('provides unique, valid editable template documents',()=>{expect(new Set(productionTemplates.map(t=>t.id)).size).toBe(15);for(const t of productionTemplates)expect(PMNode.fromJSON(docSchema,createTemplateDocument(t).doc).textContent.length).toBeGreaterThan(0);});
 it('filters by category and case-insensitive search',()=>{expect(filterTemplates(productionTemplates,'INVOICE','Finance').map(t=>t.id)).toEqual(['invoice']);expect(filterTemplates(productionTemplates,'invoice','Production')).toEqual([]);});
 it('creates independent copies and does not mutate a saved template',()=>{const base=productionTemplates[0];const custom={...base,content:createTemplateDocument(base).doc};const a=createTemplateDocument(custom),b=createTemplateDocument(custom);expect(a.id).not.toBe(b.id);expect(a.doc).not.toBe(b.doc);expect(a.doc).toEqual(b.doc);});
 it('identifies the adapted legal form and its warning',()=>{const t=productionTemplates.find(t=>t.id==='deal-memo')!;expect(t.source).toContain('CC0');expect(t.body.join(' ')).toContain('lawyer');});
});
