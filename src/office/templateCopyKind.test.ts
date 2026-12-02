import { describe, it, expect } from 'vitest';
import { templateCopyKind } from './templateCopyKind';
describe('template copy routing',()=>{
 it('uses the original PDF for paired forms',()=>expect(templateCopyKind({originals:{pdf:new Blob(),docx:new Blob(),basename:'form'}})).toBe('pdf'));
 it('uses the native editor for text templates',()=>expect(templateCopyKind({})).toBe('document'));
});
