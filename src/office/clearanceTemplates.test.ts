// @vitest-environment node
import {describe,it,expect,vi} from 'vitest';
import JSZip from 'jszip';
import {clearanceNames,readClearanceTemplates} from './clearanceTemplates';
vi.mock('mammoth',()=>({extractRawText:async()=>({value:'Test form text'})}));
describe('LACC clearance pack import',()=>{
 async function fixture(omitLast=false){const zip=new JSZip();for(const [slug] of clearanceNames){zip.file(`Folder/LACC-${slug}.pdf`,'%PDF-test');if(!omitLast||slug!=='Composer-Agreement')zip.file(`Folder/LACC-${slug}.docx`,'original word bytes');}return new Blob([await zip.generateAsync({type:'arraybuffer'})]);}
 it('imports eleven stable template pairs and retains both original formats',async()=>{const rows=await readClearanceTemplates(await fixture());expect(rows).toHaveLength(11);expect(new Set(rows.map(r=>r.id)).size).toBe(11);expect(rows[0].originals?.pdf.size).toBe(9);expect(rows[0].originals?.docx?.size).toBe(19);expect(rows[0].content).toBeTruthy();expect(rows[0].source).toContain('redistribution permission not established');});
 it('rejects incomplete packs before returning any templates',async()=>{await expect(readClearanceTemplates(await fixture(true))).rejects.toThrow('Composer-Agreement');});
});
