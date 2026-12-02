import type { Template } from './templates';
import { templateDoc } from '../script/docSchema';
export const clearanceNames = [
 ['Clearance-Checklist','Clearance checklist','Clearance'],['Clearance-Log','Clearance log','Clearance'],['Crew-Deal-Memo','Crew deal memo','Crew'],['Talent-Release','Talent release','Cast'],['Minor-Talent-Release','Minor talent release','Cast'],['Location-Agreement','Location agreement','Locations'],['Filming-Notice','Filming notice','Locations'],['Appearance-Release','Appearance release','Appearances and materials'],['Materials-Release','Materials release','Appearances and materials'],['Music-License','Music license','Music'],['Composer-Agreement','Composer agreement','Music']
] as const;
/** Parse the supplied LACC archive for local import or a personal build; public redistribution requires permission. */
export async function readClearanceTemplates(file: Blob): Promise<Template[]> {
 if(file.size>20*1024*1024)throw Error('Clearance ZIP exceeds 20 MiB.');
 const JSZip=(await import('jszip')).default;
 const zip=await JSZip.loadAsync(await file.arrayBuffer());
 const entries=Object.values(zip.files).filter(e=>!e.dir);
 const result:Template[]=[];
 for(const [slug,title,category] of clearanceNames){
  const basename=`LACC-${slug}`;
  const entry=(ext:string)=>entries.find(e=>e.name.split('/').pop()===`${basename}.${ext}`);
  const pdf=entry('pdf'),word=entry('docx');
  if(!pdf||!word)throw Error(`Missing ${basename} PDF or DOCX.`);
  const [p,w]=await Promise.all([pdf.async('arraybuffer'),word.async('arraybuffer')]);
  if(p.byteLength>5*1024*1024||w.byteLength>5*1024*1024)throw Error('Template exceeds 5 MiB.');
  const text=(await (await import('mammoth')).extractRawText({arrayBuffer:w})).value;
  result.push({id:`lacc-${slug.toLowerCase()}`,title,category,description:'LACC student production clearance form; not legal advice.',source:'LACC Cinema & Television — Producer’s Toolkit (user imported; redistribution permission not established). https://lacccinematv.com/toolkits/producer',body:[],content:templateDoc(text.split(/\r?\n/)),originals:{pdf:new Blob([p],{type:'application/pdf'}),docx:new Blob([w],{type:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'}),basename}});
 }
 return result;
}
