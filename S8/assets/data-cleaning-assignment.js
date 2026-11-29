/* Local evidence collection and full-height PNG export for Session 8 Step 2. */
(()=>{
'use strict';
const {renderPng,openImage,suffix}=window.Session8AssignmentEvidence;
const slide=document.getElementById('assignment-data-cleaning');
if(!slide)return;
const fields=[...slide.querySelectorAll('.clean-case')], summaryStatus=slide.querySelector('.clean-math-status');
const evidenceStatus=slide.querySelector('.clean-evidence-status'), exportButton=slide.querySelector('[data-clean-export]');
const dialog=slide.querySelector('.clean-preview'), preview=dialog.querySelector('img');
const panels=[...slide.querySelectorAll('.clean-evidence')];
const figures=panels.map(()=>[]);
const urls=panels.map(()=>[]);
let database;
const DB='session8_data_cleaning_assignment_v1';
function openDatabase(){
  return new Promise((resolve,reject)=>{
    const request=indexedDB.open(DB,1);
    request.onupgradeneeded=()=>request.result.createObjectStore('progress');
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error);
  });
}
function read(key){
  return new Promise((resolve,reject)=>{
    const request=database.transaction('progress').objectStore('progress').get(key);
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error);
  });
}
function save(key,value){
  if(!database)return;
  const tx=database.transaction('progress','readwrite');
  tx.objectStore('progress').put(value,key);
  tx.onabort=()=>{evidenceStatus.textContent='Local storage could not save the latest changes. Export your evidence before closing.'};
}
const counts=()=>fields.map(input=>input.value.trim());
function checkSummary(){
  const values=counts();
  if(values.some(value=>value==='')){summaryStatus.textContent='Enter all six values to check the arithmetic.';return}
  const n=values.map(Number);
  const valid=n.every(Number.isSafeInteger)&&n[0]>=0&&n[5]>=0;
  const matches=valid&&n[0]-n.slice(1,5).reduce((sum,x)=>sum+Math.abs(x),0)===n[5];
  summaryStatus.textContent=matches?'The reported counts are mathematically consistent.':
    valid?'The counts do not add up. Subtract the four exclusions from the initial sample.':'Enter whole numbers and non-negative sample sizes.';
}
const figureLabel=(group,index,count)=>'Figure '+(group+2)+(count>1?'('+suffix(index)+')':'');
function renderFigure(group){
  const panel=panels[group],list=panel.querySelector('.clean-screenshots');
  urls[group].forEach(URL.revokeObjectURL);
  urls[group]=[];list.replaceChildren();
  figures[group].forEach((record,index)=>{
    const url=URL.createObjectURL(record.blob);urls[group].push(url);
    const label=figureLabel(group,index,figures[group].length),item=document.createElement('figure');
    item.className='clean-screenshot';
    const img=document.createElement('img');img.src=url;img.alt=label+' screenshot';
    const show=document.createElement('button');show.type='button';show.className='clean-image-preview';show.append(img);
    show.setAttribute('aria-label','Preview '+label);
    show.addEventListener('click',()=>{preview.src=url;preview.alt=img.alt;dialog.showModal()});
    const caption=document.createElement('figcaption');
    const name=document.createElement('span');name.textContent=label;
    const replace=document.createElement('button');replace.type='button';replace.textContent='Replace';
    replace.addEventListener('click',()=>choose(group,record.id));
    const remove=document.createElement('button');remove.type='button';remove.textContent='Remove';
    remove.addEventListener('click',()=>{
      figures[group]=figures[group].filter(image=>image.id!==record.id);
      save('figure:'+group,figures[group]);renderFigure(group);
      panel.querySelector('[data-clean-add]').focus();
    });
    caption.append(name,replace,remove);item.append(show,caption);list.append(item);
  });
}
async function addImages(group,files,replacement){
  const images=[];
  let rejected=false;
  for(const file of files){
    if(!file.type.startsWith('image/')){rejected=true;continue}
    try{
      await openImage(file);
      images.push({id:globalThis.crypto?.randomUUID?.()||Date.now()+'-'+Math.random(),blob:file});
      if(replacement)break;
    }catch(error){rejected=true}
  }
  if(images.length){
    if(replacement){
      const index=figures[group].findIndex(image=>image.id===replacement);
      if(index<0)return;
      figures[group].splice(index,1,images[0]);
    }else figures[group].push(...images);
    save('figure:'+group,figures[group]);
    renderFigure(group);
  }
  evidenceStatus.textContent=rejected?'Some files could not be opened as images.':images.length?'Screenshots updated.':'';
}
function choose(group,replacement=''){
  const file=panels[group].querySelector('input[type=file]');
  file.value='';file.dataset.replace=replacement;file.multiple=!replacement;file.click();
}
panels.forEach((panel,group)=>{
  panel.querySelector('[data-clean-add]').addEventListener('click',()=>choose(group));
  const file=panel.querySelector('input[type=file]');
  file.addEventListener('change',()=>addImages(group,[...file.files],file.dataset.replace));
  const drop=panel.querySelector('.clean-drop');
  panel.addEventListener('click',event=>{if(event.target===panel||event.target.closest('.clean-drop'))drop.focus()});
  panel.addEventListener('paste',event=>{
    const images=[...event.clipboardData.items].filter(item=>item.kind==='file'&&item.type.startsWith('image/')).map(item=>item.getAsFile()).filter(Boolean);
    if(!images.length)return;
    event.preventDefault();event.stopPropagation();addImages(group,images);
  });
  panel.addEventListener('dragover',event=>{
    if(!event.dataTransfer.types.includes('Files'))return;
    event.preventDefault();event.dataTransfer.dropEffect='copy';panel.classList.add('is-dragging');
  });
  panel.addEventListener('dragleave',event=>{if(!panel.contains(event.relatedTarget))panel.classList.remove('is-dragging')});
  panel.addEventListener('drop',event=>{
    event.preventDefault();panel.classList.remove('is-dragging');addImages(group,[...event.dataTransfer.files]);
  });
});
dialog.querySelector('button').addEventListener('click',()=>dialog.close());
dialog.addEventListener('click',event=>{if(event.target===dialog)dialog.close()});
dialog.addEventListener('keydown',event=>{if(event.key==='Escape'){event.preventDefault();dialog.close()}});
slide.addEventListener('keydown',event=>{
  if(event.target.closest('input,button,.clean-evidence,dialog'))event.stopPropagation();
});
fields.forEach(field=>field.addEventListener('input',()=>{checkSummary();save('counts',counts())}));

/* Render bounded strips instead of squeezing the evidence into one slide-sized canvas. */
const W=2000,margin=72,ink='#202d36',line='#d9e0e4';
function title(ctx,text,y,size=46){
  ctx.font='600 '+size+'px Arial';ctx.textAlign='left';ctx.fillStyle=ink;ctx.fillText(text,margin,y);
}
function summaryBlock(values){
  const labels=[...slide.querySelectorAll('.clean-summary tbody th,.clean-summary tfoot th')].map(e=>e.textContent);
  return {height:568,paint(ctx){
    title(ctx,'Table 1. Data Cleaning Summary',78);
    const start=112,rowHeight=60,split=1430;
    const rows=[['Step','Cases'],...labels.map((label,i)=>[label,values[i]])];
    rows.forEach(([label,value],i)=>{
      const y=start+i*rowHeight;
      ctx.fillStyle=i===0?'#edf2f5':i===rows.length-1?'#FFF4E5':'white';
      ctx.fillRect(margin,y,W-2*margin,rowHeight);
      ctx.strokeStyle=line;ctx.lineWidth=2;ctx.strokeRect(margin,y,W-2*margin,rowHeight);
      ctx.beginPath();ctx.moveTo(split,y);ctx.lineTo(split,y+rowHeight);ctx.stroke();
      ctx.fillStyle=ink;ctx.font=(i===0||i===rows.length-1?'600 ':'400 ')+'32px Arial';
      ctx.textAlign='left';ctx.fillText(label,margin+22,y+41);
      ctx.textAlign='center';ctx.fillText(value,(split+W-margin)/2,y+41);
    });
  }};
}
async function exportEvidence(){
  const snapshot=figures.map(group=>[...group]);
  const blocks=[summaryBlock(counts())];
  const headings=['Figure 2. Data Cleaning Filters','Figure 3. Duplicate Response Filter'];
  for(const [group,images] of snapshot.entries()){
    blocks.push({height:100,paint:ctx=>title(ctx,headings[group],66)});
    for(const [index,record] of images.entries()){
      const image=await openImage(record.blob);
      const w=Math.min(W-2*margin,image.naturalWidth),h=Math.max(1,Math.round(image.naturalHeight*w/image.naturalWidth));
      if(images.length>1)blocks.push({height:54,paint:ctx=>title(ctx,figureLabel(group,index,images.length),37,34)});
      blocks.push({height:h+38,paint:ctx=>ctx.drawImage(image,(W-w)/2,0,w,h)});
    }
  }
  const png=await renderPng(blocks,W);
  const url=URL.createObjectURL(png),link=document.createElement('a');
  link.href=url;link.download='Step-2-Data-Cleaning.png';document.body.append(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),5000);
}
exportButton.addEventListener('click',async()=>{
  exportButton.disabled=true;evidenceStatus.textContent='Preparing the full-size PNG...';
  try{await exportEvidence();evidenceStatus.textContent='PNG exported.'}
  catch(error){evidenceStatus.textContent='PNG export failed. Your evidence is still on this slide.'}
  finally{exportButton.disabled=false}
});
(async()=>{
  const controls=[...fields,...panels.map(p=>p.querySelector('[data-clean-add]')),exportButton];
  controls.forEach(el=>{el.disabled=true});
  try{
    database=await openDatabase();
    const [saved,...savedFigures]=await Promise.all([read('counts'),...panels.map((_,i)=>read('figure:'+i))]);
    if(saved)fields.forEach((field,i)=>{field.value=saved[i]||''});
    savedFigures.forEach((group,i)=>{if(group)figures[i]=group;renderFigure(i)});
  }catch(error){evidenceStatus.textContent='Local progress is unavailable in this browser. Export your work before closing.'}
  finally{controls.forEach(el=>{el.disabled=false});checkSummary()}
})();
})();
