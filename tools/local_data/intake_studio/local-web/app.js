'use strict';
const $ = s => document.querySelector(s);
const domains = ['Unassigned','hydrology','geology','soil','agriculture','flora','fauna','habitat','atmosphere','hazards','archaeology','people-dna-land','roads-rail-trade','settlements-infrastructure'];
const surfaces = ['Unassigned','Reference library','Map evidence attachment','Dataset source documentation','Historical timeline','Story / interpretive context'];
const state = {token:null,role:null,files:[],selected:null,dirty:false,previewUrl:null,uploading:false,sequence:0,previewSequence:0,saving:false,sending:false,sendAvailable:false};
const formatDate = value => {if(!value)return 'Not recorded';const d=new Date(value);return Number.isNaN(d.getTime())?String(value):d.toLocaleString();};
const size = bytes => bytes>=1073741824?`${(bytes/1073741824).toFixed(1)} GB`:bytes>=1048576?`${(bytes/1048576).toFixed(1)} MB`:`${Math.ceil((bytes||0)/1024)} KB`;
function notify(message,error=false){$('#global-message').className=`message ${error?'error':'success'}`;$('#global-message').textContent=message;}
async function api(path,options={}){if(!state.token)throw new Error('Local server is not connected. Start the studio and refresh this page.');let response;try{response=await fetch(path,{...options,credentials:'same-origin',headers:{...options.headers,'X-KFM-Token':state.token}});}catch{throw new Error('The local server could not be reached. Your saved records remain on disk. Restart the studio and refresh.');}if(!response.ok){let problem;try{problem=await response.json();}catch{}const error=new Error(problem?.error||`Request failed (${response.status}).`);error.status=response.status;throw error;}return response;}
function statusClass(value){return value==='Ready for integration review'?'ready':value==='Keep quarantined'?'held':'';}
// All record, extraction and error strings are text, even when they look like markup.
function textNode(tag, text, className = '') {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.textContent = text ?? '';
  return node;
}

function renderList() {
  const q = $('#search').value.toLowerCase().trim(), status = $('#status-filter').value;
  const files = state.files.filter(f =>
    [f.name, f.review?.title, f.review?.domain].some(v => String(v || '').toLowerCase().includes(q)) &&
    (!status || f.review?.decision === status));
  $('#count').textContent = state.files.length;
  $('#visible-count').textContent = `${files.length} file${files.length === 1 ? '' : 's'}`;
  const rows = document.createDocumentFragment();
  for (const f of files) {
    const review = f.review || {}, selected = state.selected?.id === f.id;
    const row = document.createElement('button');
    row.className = selected ? 'file-row selected' : 'file-row';
    row.dataset.file = f.id;
    row.setAttribute('aria-pressed', String(selected));
    row.append(
      textNode('strong', review.title || f.name),
      textNode('span', `${f.mime === 'application/pdf' ? 'PDF' : 'PHOTO'} · ${size(f.size)} · ${review.domain || 'Unassigned'}`, 'file-meta'),
      textNode('span', review.decision || 'Needs review', `status ${statusClass(review.decision)}`)
    );
    row.addEventListener('click', () => selectFile(row.dataset.file));
    rows.append(row);
  }
  if (!files.length) rows.append(textNode('p', state.files.length
    ? 'No files match these filters.' : 'No files yet. Your photos and PDFs will appear here.', 'loading'));
  $('#file-list').replaceChildren(rows);
}

function canLeave(){if(state.sending){notify('Your file is being sent to KFM. Please wait before switching files.',true);return false;}if(state.saving){notify('Your review is being saved. Please wait before switching files.',true);return false;}return !state.dirty||confirm('You have unsaved review changes. Leave this file and discard those changes?');}

async function selectFile(id, force = false) {
  if (state.saving || state.sending || (!force && !canLeave())) return;
  ++state.previewSequence;
  const sequence = ++state.sequence;
  state.dirty = false;
  $('#detail').replaceChildren(textNode('p', 'Opening local evidence…', 'loading'));
  try {
    const data = await (await api(`/api/files/${encodeURIComponent(id)}`)).json();
    if (sequence !== state.sequence) return;
    state.selected = data.file;
    renderList();
    renderDetail();
  } catch (e) {
    if (sequence !== state.sequence) return;
    state.selected = null;
    $('#detail').replaceChildren(textNode('div', e.message, 'note error'));
  }
}

function fillOptions(select, items, current) {
  const values = items.includes(current) ? items : [current, ...items];
  for (const value of values) select.add(new Option(value, value, value === current, value === current));
}

function fillReview(form, review, filename) {
  const fields = form.elements;
  fields.title.value = review.title || filename;
  for (const name of ['source', 'description', 'location', 'observedAt', 'reviewer']) {
    fields[name].value = review[name] ?? '';
  }
  fillOptions(fields.rights, ['Unknown', 'Owned by me', 'Permission documented', 'Public domain', 'Restricted'], review.rights || 'Unknown');
  fillOptions(fields.sensitivity, ['Unknown', 'Public', 'Private / personal', 'Sensitive location / cultural'], review.sensitivity || 'Unknown');
  fillOptions(fields.domain, domains, review.domain || 'Unassigned');
  fillOptions(fields.surface, surfaces, review.surface || 'Unassigned');
  fillOptions(fields.decision, ['Needs review', 'Ready for integration review', 'Keep quarantined'], review.decision || 'Needs review');
  form.addEventListener('input', markDirty);
  form.addEventListener('change', markDirty);
  form.addEventListener('submit', saveReview);
}

function fillSuggestions(container, suggestions, form) {
  if (!suggestions.length) container.append(textNode('p',
    'No useful keyword matches yet. Add a description, then save to refresh suggestions. You can also choose a placement yourself.', 'caption'));
  suggestions.forEach((s, i) => {
    const article = document.createElement('article');
    article.className = 'suggestion';
    const heading = document.createElement('div');
    heading.className = 'suggestion-head';
    const button = textNode('button', 'Use suggestion', 'button secondary');
    button.dataset.suggestion = String(i);
    button.addEventListener('click', () => {
      for (const key of ['domain', 'surface']) {
        const field = form.elements[key];
        if (!Array.from(field.options).some(o => o.value === s[key])) field.add(new Option(s[key], s[key]));
        field.value = s[key];
      }
      markDirty();
      form.elements.domain.focus();
    });
    heading.append(textNode('strong', `${s.domain ?? ''} → ${s.surface ?? ''}`), button);
    const reason = s.reason || 'Matched terms in extracted text or your description.';
    article.append(heading, textNode('p', reason + (Number.isFinite(s.score) ? ` ${s.score} keyword match score.` : '')));
    for (const evidence of s.evidence || []) {
      const quote = document.createElement('blockquote');
      quote.append(textNode('strong', evidence.term), `: ${evidence.excerpt ?? ''}`);
      article.append(quote);
    }
    container.append(article);
  });
}

function renderDetail() {
  ++state.previewSequence;
  const f = state.selected, review = f.review || {}, a = f.analysis || {}, integration = f.integration || {};
  const captured = integration.state === 'CAPTURED_IN_WORKING_DATA', pdf = f.mime === 'application/pdf';
  if (state.previewUrl) {
    URL.revokeObjectURL(state.previewUrl);
    state.previewUrl = null;
  }
  const detail = $('#review-template').content.cloneNode(true);
  const find = selector => detail.querySelector(selector);
  find('.detail-head .eyebrow').textContent = `EVIDENCE RECORD · REVISION ${f.version}`;
  find('h2').textContent = review.title || f.name;
  find('.detail-head small').textContent = `${f.name} · ${size(f.size)} · Added ${formatDate(f.uploadedAt)}`;
  find('.status').className = `status ${statusClass(review.decision)}`;
  find('.status').textContent = review.decision || 'Needs review';
  if (f.preview) find('#preview p').textContent = 'Loading local preview…';
  find('#preview-caption').textContent = `${pdf ? 'First PDF page only' : 'Image preview'} · Original remains unchanged`;
  find('.placement .eyebrow').textContent = captured ? 'IN WORKING DATA' : 'PROPOSED PLACEMENT';
  find('#route-evidence').textContent = pdf ? 'Source document' : 'Field photograph';
  find('#route-domain').textContent = review.domain || 'Unassigned';
  find('#route-surface').textContent = review.surface || 'Unassigned';
  find('.route-end').textContent = captured ? '✓ Captured in Working Data' : '◎ Review, then Send to KFM';

  find('#extraction-note').textContent = `${a.status || 'Unknown'} extraction · ${a.method || 'No extraction method recorded'}. Extracted text and keyword suggestions need your review; they are not verified facts.`;
  const extracted = find('#extracted');
  for (const warning of a.warnings || []) extracted.before(textNode('div', warning, 'note'));
  for (const flag of a.flags || []) extracted.before(textNode('div', `Review flag: ${flag}`, 'note'));
  find('#extracted summary').textContent = 'Read extracted text' + (a.pages ? ` · ${a.pages} page${a.pages === 1 ? '' : 's'}` : '');
  find('#extracted .caption').textContent = a.textTruncated
    ? 'Text was truncated. Inspect the original for complete content.' : 'This is a derived text view; the original is the source.';
  find('.text-output').textContent = a.text || 'No readable text was extracted. Describe what this file shows in the review below.';
  const form = find('#review-form');
  fillReview(form, review, f.name);
  fillSuggestions(find('#suggestions'), a.suggestions || [], form);

  const identity = find('.identity');
  for (const [label, value] of [
    ['SHA-256', f.sha256], ['Record ID', f.id], ['Media type', f.mime], ['Original bytes', f.size],
    ['Lifecycle', integration.state || 'QUARANTINED_REVIEW_ONLY'], ['Logical owner', integration.logicalOwner || 'Not recorded'],
    ['Proposed lane', integration.proposedLane || 'Unassigned'], ['Public use', integration.publicUse || 'No publication; owner review required']
  ]) identity.append(textNode('dt', label), textNode('dd', value));
  find('#placement-basis').textContent = (integration.basis || []).join(' · ');
  const occurrences = find('ul.history-list'), history = f.history || [], events = find('ol.history-list');
  for (const o of f.occurrences || []) occurrences.append(textNode('li', `${formatDate(o.at)} · ${o.name}`));
  find('#history-summary').textContent = `Review history · ${history.length} event${history.length === 1 ? '' : 's'}`;
  for (const h of history) events.append(textNode('li', `${formatDate(h.at)} · ${h.action} · revision ${h.version}`));

  find('#export-record').addEventListener('click', () => download('export', `${f.id}-review-package.zip`));
  find('#download-original').addEventListener('click', () => download('original', f.name));
  find('#send-to-kfm').addEventListener('click', sendToKfm);
  $('#detail').replaceChildren(detail);
  updateSendButton();
  showWorkingLink(f);
  showIntakeEvidence(f);
  if (f.preview) loadPreview(f.id);
}

function showIntakeEvidence(file){
  if(state.role!=='admin'||!/^[a-f0-9]{32}$/.test(file.id)||!/^[a-f0-9]{64}$/.test(file.sha256)||!Number.isInteger(file.version)||file.version<1)return;
  const query=new URLSearchParams({intake:file.id,intakeSha256:file.sha256,intakeRevision:file.version});
  const link=document.createElement('a');
  link.className='button secondary';
  link.href='/api/workspace/acceptance/page?'+query+'#intake-evidence';
  link.textContent='Inspect Intake evidence (admin)';
  link.addEventListener('click',event=>{if(!canLeave())event.preventDefault();else state.dirty=false;});
  document.querySelector('#detail .detail-actions').append(link);
}
function showWorkingLink(file){
  const itemId=file.transfer?.itemId;
  if(file.integration?.state!=='CAPTURED_IN_WORKING_DATA'||!itemId||!/^[a-f0-9]{32}$/.test(itemId))return;
  const message=$('#send-message');
  const link=document.createElement('a');
  link.href=`/working-data?item=${itemId}`;
  link.className='button secondary';
  link.textContent='Open this file in Working Data';
  message.append(link);
}
function updateSendButton(){
  const button=$('#send-to-kfm'),help=$('#send-help'),f=state.selected;
  if(!button||!f)return;
  const sent=f.integration?.state==='CAPTURED_IN_WORKING_DATA';
  button.textContent=state.sending?'Sending to KFM…':sent?'Sent to KFM':'Send to KFM';
  button.disabled=state.sending||state.saving||state.dirty||!state.sendAvailable||sent||f.review?.decision!=='Ready for integration review';
  help.textContent=!state.sendAvailable?'Working Data is not connected to this Studio.':state.dirty?'Save your review changes before sending.':sent?'This saved review and original are captured in Working Data.':f.review?.decision!=='Ready for integration review'?'Complete the context below, choose Ready for integration review, and save.':'Send this saved review and original to your private Working Data catalog.';
}
async function sendToKfm(){
  if(state.sending||state.saving||state.dirty||!state.selected||!state.sendAvailable)return;
  const f=state.selected,sequence=state.sequence,form=$('#review-form');
  state.sending=true;Array.from(form.elements).forEach(el=>el.disabled=true);updateSendButton();
  $('#send-message').className='message';$('#send-message').textContent='Capturing the original and saved review in Working Data…';
  try{
    const data=await(await api(`/api/files/${encodeURIComponent(f.id)}/send`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({version:f.version})})).json();
    state.files=state.files.map(item=>item.id===f.id?data.file:item);
    if(state.selected?.id!==f.id||sequence!==state.sequence)return;
    state.selected=data.file;state.dirty=false;renderList();renderDetail();
    const message=$('#send-message');message.className='message success';message.textContent='Sent to KFM. The original and saved review are now in Working Data. Public placement remains under review.';
    message.append(document.createElement('br'));
    showWorkingLink(data.file);
  }catch(e){
    const message=$('#send-message');message.className='message error';message.textContent=e.message+' Your saved review remains here. You can retry without duplicating the capture.';
    if(e.status===409){const reload=document.createElement('button');reload.type='button';reload.className='button secondary';reload.textContent='Reload saved record';reload.addEventListener('click',()=>selectFile(f.id));message.append(document.createElement('br'),reload);}
  }finally{state.sending=false;if(form.isConnected)Array.from(form.elements).forEach(el=>el.disabled=false);updateSendButton();}
}

async function loadPreview(id){const request=++state.previewSequence;try{const blob=await (await api(`/api/files/${encodeURIComponent(id)}/preview`)).blob();if(state.selected?.id!==id||request!==state.previewSequence)return;if(state.previewUrl)URL.revokeObjectURL(state.previewUrl);state.previewUrl=URL.createObjectURL(blob);const img=document.createElement('img');img.src=state.previewUrl;img.alt=state.selected.mime==='application/pdf'?'Preview of the first document page':'Preview of uploaded photograph';$('#preview').replaceChildren(img);}catch(e){if(state.selected?.id===id&&request===state.previewSequence)$('#preview').textContent=`Preview unavailable. ${e.message}`;}}

function markDirty(){state.dirty=true;$('#dirty-state').textContent='Unsaved changes';const f=$('#review-form');$('#route-domain').textContent=f.elements.domain.value;$('#route-surface').textContent=f.elements.surface.value;updateSendButton();}
async function saveReview(event){event.preventDefault();if(state.saving)return;const f=state.selected,form=$('#review-form'),sequence=state.sequence,payload=Object.fromEntries(new FormData(form));payload.version=f.version;state.saving=true;updateSendButton();Array.from(form.elements).forEach(el=>el.disabled=true);$('#save-message').textContent='Saving local review…';try{const data=await (await api(`/api/files/${encodeURIComponent(f.id)}/review`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)})).json();state.files=state.files.map(item=>item.id===f.id?data.file:item);if(state.selected?.id!==f.id||sequence!==state.sequence){renderList();return;}state.selected=data.file;state.dirty=false;renderDetail();renderList();$('#save-message').className='message success';$('#save-message').textContent=`Saved revision ${data.file.version}. Current state: ${data.file.review.decision}. Publication remains on hold.`;}catch(e){if(state.selected?.id!==f.id||sequence!==state.sequence){notify(e.message,true);return;}$('#save-message').className='message error';$('#save-message').textContent=e.status===409?`${e.message} Your unsaved entries remain here. Copy any changes you want to keep, then reload the saved record.`:e.message;if(e.status===409){const button=document.createElement('button');button.type='button';button.className='button secondary';button.textContent='Reload saved record';button.addEventListener('click',()=>selectFile(f.id));$('#save-message').append(document.createElement('br'),button);}}finally{state.saving=false;if(form.isConnected)Array.from(form.elements).forEach(el=>el.disabled=false);updateSendButton();}}
function safeFilename(name){const cleaned=String(name||'download').replace(/[\\/\x00-\x1f\x7f<>:"|?*]/g,'_').replace(/^[.\s]+/,'').replace(/[.\s]+$/,'');return cleaned.slice(0,180)||'download';}

async function download(kind,name){if(state.dirty&&kind==='export'&&!confirm('Your review has unsaved changes. Export the last saved revision?'))return;const button=$(kind==='export'?'#export-record':'#download-original');button.disabled=true;try{const blob=await (await api(`/api/files/${encodeURIComponent(state.selected.id)}/${kind}`)).blob();const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=safeFilename(name);document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);notify(kind==='export'?'Review package downloaded. This is a held proposal, not an import or publication.':'Original downloaded unchanged.');}catch(e){notify(e.message,true);}finally{button.disabled=false;}}
// Files above the single-request limit upload in hash-checked parts. The server's
// stored byte count is the resume point; choosing the same file again resumes it.
function partKey(file){return `kfm-upload:${file.name}:${file.size}:${file.lastModified}`;}
function rememberPart(file,id){try{id?localStorage.setItem(partKey(file),id):localStorage.removeItem(partKey(file));}catch{}}
async function hex(buffer){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',buffer)),b=>b.toString(16).padStart(2,'0')).join('');}
async function uploadInParts(file,row){let upload=null,saved=null;try{saved=localStorage.getItem(partKey(file));}catch{}if(saved&&/^[a-f0-9]{32}$/.test(saved)){try{upload=(await(await api(`/api/uploads/${saved}`)).json()).upload;if(upload.size!==file.size)upload=null;}catch{upload=null;}}if(!upload){upload=(await(await api('/api/uploads',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:file.name,size:file.size})})).json()).upload;rememberPart(file,upload.id);}let offset=upload.received,failures=0;while(offset<file.size){row.textContent=`${file.name} · Uploading ${size(offset)} of ${size(file.size)} (${Math.floor(offset*100/file.size)}%)…`;const part=await file.slice(offset,Math.min(offset+upload.chunkBytes,file.size)).arrayBuffer();try{offset=(await(await api(`/api/uploads/${upload.id}/chunk?offset=${offset}`,{method:'POST',headers:{'Content-Type':'application/octet-stream','X-KFM-Chunk-SHA256':await hex(part)},body:part})).json()).upload.received;failures=0;}catch(e){if(e.status===404){rememberPart(file,null);throw new Error('This upload expired or was cancelled. Choose the file again to restart it.');}if(++failures>5)throw new Error(`Upload stopped at ${size(offset)} of ${size(file.size)}: ${e.message} Choose the same file again to resume.`);await new Promise(done=>setTimeout(done,1000*failures));try{offset=(await(await api(`/api/uploads/${upload.id}`)).json()).upload.received;}catch{}}}row.textContent=`${file.name} · All ${size(file.size)} received. Checking and analyzing locally…`;const data=await(await api(`/api/uploads/${upload.id}/complete`,{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'})).json();rememberPart(file,null);return data;}
async function upload(files){if(state.uploading){notify('An upload is already in progress. Let it finish before adding more files.',true);return;}if(!state.token){notify('Local server is not connected. Start the studio and refresh before uploading.',true);return;}state.uploading=true;$('#upload-progress').replaceChildren();for(const file of files){const row=document.createElement('div');row.className='message';row.textContent=`${file.name} · Waiting…`;$('#upload-progress').append(row);if(file.size>(state.maxBytes||2147483648)||file.size===0||!(/\.(pdf|png|jpe?g|webp|tiff?)$/i.test(file.name))){row.classList.add('error');row.textContent=`${file.name} · Choose a nonempty supported PDF or photo, up to ${size(state.maxBytes||2147483648)}. HEIC photos must first be saved as JPEG or PNG.`;continue;}try{row.textContent=`${file.name} · Uploading and analyzing locally… Large documents can take up to 100 seconds.`;const data=file.size>(state.singleUploadBytes||26214400)?await uploadInParts(file,row):await(await api(`/api/upload?name=${encodeURIComponent(file.name)}`,{method:'POST',headers:{'Content-Type':'application/octet-stream'},body:file})).json();state.files=[data.file,...state.files.filter(f=>f.id!==data.file.id)];row.classList.add('success');row.textContent=`${file.name} · Saved locally. ${data.duplicate?'Identical bytes already stored; a separate source and review record was created. ':''}${data.file.analysis?.status||'Finished'} extraction. Needs human review.`;renderList();if(!state.selected&&!state.dirty)await selectFile(data.file.id,true);}catch(e){row.classList.add('error');row.textContent=`${file.name} · ${e.message}`;}}state.uploading=false;$('#files-input').value='';$('#camera-input').value='';}
$('#choose-files').addEventListener('click',()=>$('#files-input').click());$('#take-photo').addEventListener('click',()=>{if(state.uploading){notify('Let the current upload finish before capturing a photo.',true);return;}$('#camera-status').textContent='Camera is off.';$('#camera-dialog').showModal();});$('#files-input').addEventListener('change',e=>upload(Array.from(e.target.files)));$('#camera-input').addEventListener('change',e=>upload(Array.from(e.target.files)));const drop=$('#drop-zone');['dragenter','dragover'].forEach(type=>drop.addEventListener(type,e=>{e.preventDefault();drop.classList.add('dragging');}));['dragleave','drop'].forEach(type=>drop.addEventListener(type,e=>{e.preventDefault();drop.classList.remove('dragging');}));drop.addEventListener('drop',e=>upload(Array.from(e.dataTransfer.files)));window.addEventListener('dragover',e=>e.preventDefault());window.addEventListener('drop',e=>e.preventDefault());$('#search').addEventListener('input',renderList);$('#status-filter').addEventListener('change',renderList);$('#inbox-nav').addEventListener('click',e=>{e.preventDefault();$('#status-filter').value='';$('#search').value='';$('#inbox-nav').classList.add('active');$('#review-nav').classList.remove('active');renderList();});$('#review-nav').addEventListener('click',e=>{e.preventDefault();$('#status-filter').value='Needs review';$('#review-nav').classList.add('active');$('#inbox-nav').classList.remove('active');renderList();});$('#help-nav').addEventListener('click',e=>{e.preventDefault();$('#help').showModal();});$('#close-help').addEventListener('click',()=>$('#help').close());$('#help-done').addEventListener('click',()=>$('#help').close());document.querySelectorAll('a').forEach(a=>a.addEventListener('click',e=>{if(e.defaultPrevented||a.getAttribute('href')?.startsWith('#'))return;if(!canLeave())e.preventDefault();else state.dirty=false;}));window.addEventListener('beforeunload',e=>{if(state.dirty||state.uploading||state.sending){e.preventDefault();e.returnValue='';}});
(async()=>{try{const response=await fetch('/api/session',{credentials:'same-origin'});if(!response.ok)throw new Error('Local session could not be opened.');const session=await response.json();state.token=session.token;state.role=session.user?.role||null;state.maxBytes=session.maxBytes;state.singleUploadBytes=session.singleUploadBytes;state.sendAvailable=session.sendToKfmAvailable===true;$('#storage').textContent=session.storagePath||'Local disk storage';$('#build-identity').textContent=session.sourceFingerprint?`Local version · ${session.sourceFingerprint.slice(0,12)}`:'Local version unavailable';$('#build-identity').title=session.sourceFingerprint||'This running copy does not provide a code fingerprint.';$('#connection').textContent='● Local only · On this PC';if(!session.capabilities?.ocr||!session.capabilities?.pdf)notify('Some local extraction tools are unavailable. Files can be saved for review, but analysis may fail. See the local intake setup guide.',true);const data=await(await api('/api/files')).json();state.files=data.files;if(new URLSearchParams(location.search).get('review')==='1'){$('#status-filter').value='Needs review';$('#review-nav').classList.add('active');$('#inbox-nav').classList.remove('active');}renderList();const requested=new URLSearchParams(location.search).get('file');if(requested&&/^[a-f0-9]{32}$/.test(requested)){await selectFile(requested);const heading=$('#detail h2');if(heading){heading.tabIndex=-1;heading.focus();}}if(new URLSearchParams(location.search).get('help')==='1')$('#help').showModal();}catch(e){$('#connection').textContent='○ Local server disconnected';notify(`${e.message} Start the local intake server and refresh this page.`,true);$('#file-list').replaceChildren(textNode('p', 'Inbox unavailable until the local server reconnects.', 'loading'));}})();

let cameraStream=null,cameraRequest=0;
function stopCamera(){++cameraRequest;if(cameraStream){cameraStream.getTracks().forEach(track=>track.stop());cameraStream=null;}$('#camera-video').srcObject=null;$('#capture-photo').disabled=true;$('#start-camera').disabled=false;}
function closeCamera(){stopCamera();$('#camera-dialog').close();}
$('#close-camera').addEventListener('click',closeCamera);
$('#camera-dialog').addEventListener('close',stopCamera);
$('#camera-dialog').addEventListener('cancel',stopCamera);
window.addEventListener('pagehide',stopCamera);
$('#choose-photo-file').addEventListener('click',()=>{closeCamera();$('#camera-input').click();});
$('#start-camera').addEventListener('click',async()=>{stopCamera();const request=cameraRequest;$('#start-camera').disabled=true;$('#camera-status').textContent='Waiting for camera permission…';try{if(!navigator.mediaDevices?.getUserMedia)throw new Error('This browser does not support camera capture here. Choose a photo file instead.');const stream=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:'environment'}}});if(request!==cameraRequest||!$('#camera-dialog').open){stream.getTracks().forEach(track=>track.stop());return;}cameraStream=stream;$('#camera-video').srcObject=stream;await $('#camera-video').play();if(request!==cameraRequest||!$('#camera-dialog').open)return;$('#capture-photo').disabled=false;$('#camera-status').textContent='Camera is on. Frame your subject, then capture a photo. Nothing has been saved yet.';}catch(e){if(request!==cameraRequest)return;stopCamera();$('#camera-status').textContent=`Camera unavailable: ${e.message} You can choose a photo file instead.`;}});
$('#capture-photo').addEventListener('click',()=>{const video=$('#camera-video');if(!cameraStream||!video.videoWidth||!video.videoHeight){$('#camera-status').textContent='Camera preview is not ready yet. Wait a moment and try again.';return;}$('#capture-photo').disabled=true;const canvas=document.createElement('canvas');canvas.width=video.videoWidth;canvas.height=video.videoHeight;canvas.getContext('2d').drawImage(video,0,0);stopCamera();$('#camera-status').textContent='Preparing your photo locally…';canvas.toBlob(blob=>{if(!blob){$('#camera-status').textContent='Photo capture failed. Start the camera to try again, or choose a photo file.';return;}closeCamera();upload([new File([blob],`photo-${new Date().toISOString().replace(/[:.]/g,'-')}.jpg`,{type:'image/jpeg'})]);},'image/jpeg',0.92);});
