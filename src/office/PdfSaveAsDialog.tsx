import { useState } from 'react';
import { Modal } from '../components/common';
export function PdfSaveAsDialog({initialName,busy,error,onClose,onSave}:{initialName:string;busy:boolean;error:string;onClose:()=>void;onSave:(name:string,destination:'library'|'disk')=>void}) {
  const [name,setName]=useState(initialName);
  const [destination,setDestination]=useState<'library'|'disk'>('disk');
  const filename=name.trim().replace(/[\\/:*?"<>|]/g,'_').replace(/\.pdf$/i,'').trim();
  const close=()=>{if(!busy)onClose();};
  return <Modal title="Save PDF as" onClose={close} footer={<><button disabled={busy} onClick={close}>Cancel</button><button className="primary" disabled={busy||!filename} onClick={()=>onSave(filename+'.pdf',destination)}>{busy?'Processing…':destination==='disk'?'Export PDF':'Save copy'}</button></>}>
    <label className="office-form-field">File name<input autoFocus disabled={busy} value={name} onChange={e=>setName(e.target.value)}/></label>
    <label><input type="radio" name="pdf-save-destination" checked={destination==='disk'} disabled={busy} onChange={()=>setDestination('disk')}/> Export PDF to computer</label>
    <label><input type="radio" name="pdf-save-destination" checked={destination==='library'} disabled={busy} onChange={()=>setDestination('library')}/> Create a separate document in OpenGate</label>
    <p className="muted">Neither option overwrites the original imported file. Export uses the application's normal file download behavior.</p>
    {error&&<p role="alert">{error}</p>}
  </Modal>;
}
