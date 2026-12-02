import Dexie, { type Table } from 'dexie';
import type { DocFile } from '../model/types';
import type { Template } from './templates';
class TemplateDB extends Dexie {
  templates!: Table<Template,string>;
  documents!: Table<DocFile,string>;
  constructor(){super('opengate-office-templates');this.version(1).stores({templates:'id',documents:'id,updatedAt'});}
}
const db=new TemplateDB();
export const listTemplates=()=>db.templates.toArray();
export const putTemplate=(t:Template)=>db.templates.put(t);
export const removeTemplate=(id:string)=>db.templates.delete(id);
export const listStandaloneDocs=()=>db.documents.toArray();
export const putStandaloneDoc=(d:DocFile)=>db.documents.put(d);
export const removeStandaloneDoc=(id:string)=>db.documents.delete(id);

export const putTemplates=(rows:Template[])=>db.transaction('rw',db.templates,async()=>{await db.templates.bulkPut(rows);});
