import {readFile} from 'node:fs/promises';
import {basename,join} from 'node:path';

// Chrome may create the destination file before its contents are complete.
// Wait for the matching native download GUID's completed event, not merely
// for file existence. Read once finalized; a malformed receipt remains a test
// failure rather than a reason to retry JSON parsing.
export async function createCompletedDownloadReader(browser,directory,{timeoutMs=10000,pollMs=50,read=readFile}={}){
 const byGuid=new Map(),byName=new Map();
 const listener=message=>{
  const p=message.params;
  if(message.method==='Browser.downloadWillBegin'&&p?.guid&&typeof p.suggestedFilename==='string'){
   const entry={guid:p.guid,name:p.suggestedFilename,state:'inProgress',receivedBytes:null,consumed:false};
   byGuid.set(entry.guid,entry);const queue=byName.get(entry.name)||[];queue.push(entry);byName.set(entry.name,queue);
  }else if(message.method==='Browser.downloadProgress'){
   const entry=byGuid.get(p?.guid);if(entry){entry.state=p.state;entry.receivedBytes=p.receivedBytes;}
  }
 };
 browser.listeners.add(listener);
 try{await browser.call('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:directory,eventsEnabled:true});}
 catch(error){browser.listeners.delete(listener);throw error;}
 return {
  dispose(){browser.listeners.delete(listener);},
  async read(filename){
   if(typeof filename!=='string'||basename(filename)!==filename||!filename)throw new Error('Expected a single native download filename.');
   const deadline=Date.now()+timeoutMs;
   while(Date.now()<deadline){
    const entry=byName.get(filename)?.find(item=>!item.consumed);
    if(entry?.state==='canceled')throw new Error(`Native download was canceled: ${filename}`);
    if(entry?.state==='completed'){
     let bytes;try{bytes=await read(join(directory,filename));}catch(error){if(error.code!=='ENOENT')throw error;}
     if(bytes){const buffer=Buffer.from(bytes);if(Number.isSafeInteger(entry.receivedBytes)&&entry.receivedBytes>0&&buffer.length!==entry.receivedBytes)throw new Error(`Completed native download size differs from its receipt: ${filename}`);entry.consumed=true;return buffer.toString('utf8');}
    }
    await new Promise(resolve=>setTimeout(resolve,pollMs));
   }
   throw new Error(`The native download did not complete: ${filename}`);
  },
 };
}
