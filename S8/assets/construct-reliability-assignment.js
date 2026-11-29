/* Assignment Step 3. Data and screenshots are local to this worksheet. */
(()=>{
'use strict';
const slide=document.getElementById('assignment-construct-reliability');
if(!slide)return;
const {openDatabase,read,write,openImage,suffix,renderPng}=window.Session8AssignmentEvidence;
const table=slide.querySelector('tbody'),gallery=slide.querySelector('.rel-gallery'),file=slide.querySelector('input[type=file]');
const panel=slide.querySelector('.rel-figure-panel'),drop=slide.querySelector('.rel-drop');
const dialog=slide.querySelector('dialog'),preview=dialog.querySelector('img'),status=slide.querySelector('.rel-status');
const output=slide.querySelector('.rel-exports'),exportButton=slide.querySelector('[data-rel-export]');
const resetButton=slide.querySelector('[data-rel-reset]'),addButton=slide.querySelector('[data-rel-add-row]');
const uploadButton=slide.querySelector('[data-rel-upload]');
const blankRows=()=>Array.from({length:3},()=>({construct:'',items:'',alpha:''}));
let rows=blankRows(),images=[],db,replacing=null,generation=0,ready=false;
let galleryUrls=[],exportUrls=[];
const inform=text=>{status.textContent=text};
const label=i=>'Figure 4'+suffix(i);
function save(key,value){
  if(db)write(db,key,value).catch(()=>inform('Local saving failed. Export your work before leaving.'));
}
const saveRows=()=>save('rows',rows);
const saveImages=()=>save('images',images);
function button(text,action){
  const b=document.createElement('button');b.type='button';b.textContent=text;b.addEventListener('click',action);return b;
}
function renderRows(){
  table.replaceChildren();
  rows.forEach((row,index)=>{
    const tr=document.createElement('tr');
    for(const [key,name] of [['construct','Construct'],['items','Retained items'],['alpha',"Cronbach’s alpha"]]){
      const td=document.createElement('td'),field=document.createElement(key==='alpha'?'input':'textarea');
      if(key==='alpha'){field.type='number';field.step='.001';field.inputMode='decimal'}
      else{field.rows=2;field.spellcheck=false}
      field.value=row[key];field.setAttribute('aria-label',name+', row '+(index+1));
      field.addEventListener('input',()=>{row[key]=field.value;saveRows()});
      td.append(field);tr.append(td);
    }
    const remove=button('Remove',()=>{rows.splice(index,1);renderRows();saveRows();addButton.focus()});
    remove.setAttribute('aria-label','Remove construct row '+(index+1));tr.lastElementChild.append(remove);table.append(tr);
  });
}
function choose(id=null){
  if(!ready)return;
  replacing=id;file.value='';file.multiple=id===null;file.click();
}
function reorder(index,delta){
  const to=index+delta;
  if(to<0||to>=images.length)return;
  [images[index],images[to]]=[images[to],images[index]];
  saveImages();renderGallery(images[to].id);inform('Screenshot moved and figures renumbered.');
}
function renderGallery(focusId){
  const scrollTop=gallery.scrollTop;
  galleryUrls.forEach(url=>URL.revokeObjectURL(url));galleryUrls=[];
  gallery.replaceChildren();
  slide.querySelector('.rel-image-count').textContent=images.length+' '+(images.length===1?'image':'images');
  let nextFocus;
  images.forEach((item,index)=>{
    const fig=document.createElement('figure'),url=URL.createObjectURL(item.blob);
    galleryUrls.push(url);fig.className='rel-thumbnail';
    const img=document.createElement('img');img.src=url;img.alt=label(index)+' screenshot';img.loading='lazy';
    const show=button('',()=>{preview.src=url;preview.alt=img.alt;dialog.showModal()});
    show.className='rel-show-image';show.setAttribute('aria-label','Enlarge '+label(index));show.append(img);
    const caption=document.createElement('figcaption'),title=document.createElement('strong');title.textContent=label(index);
    const description=document.createElement('textarea');description.rows=2;description.maxLength=1200;description.value=item.description;
    description.placeholder='Construct or description';description.setAttribute('aria-label','Construct name or description for '+label(index));
    description.addEventListener('input',()=>{item.description=description.value;saveImages()});
    const controls=document.createElement('div');controls.className='rel-thumbnail-tools';
    const back=button('↑',()=>reorder(index,-1)),forward=button('↓',()=>reorder(index,1));
    back.setAttribute('aria-label','Move '+label(index)+' earlier');forward.setAttribute('aria-label','Move '+label(index)+' later');
    back.disabled=index===0;forward.disabled=index===images.length-1;
    const remove=button('Remove',()=>{
      if(dialog.open)dialog.close();images.splice(index,1);saveImages();renderGallery(images[Math.min(index,images.length-1)]?.id);inform('Screenshot removed.');
    });
    controls.append(back,forward,button('Replace',()=>choose(item.id)),remove);
    caption.append(title,description,controls);fig.append(show,caption);gallery.append(fig);
    if(focusId===item.id)nextFocus=show;
  });
  gallery.scrollTop=scrollTop;
  nextFocus?.focus();
}
async function addImages(files,id){
  if(!ready)return;
  const token=generation,accepted=[];
  let rejected=false;
  for(const blob of files){
    if(!blob.type.startsWith('image/')){rejected=true;continue}
    try{await openImage(blob);accepted.push(blob)}catch(error){rejected=true}
    if(id&&accepted.length)break;
  }
  if(token!==generation)return;
  if(accepted.length){
    if(id){
      const old=images.find(image=>image.id===id);
      if(!old)return;
      old.blob=accepted[0];
    }else{
      for(const blob of accepted)images.push({id:crypto.randomUUID?.()||Date.now()+'-'+Math.random(),blob,description:''});
    }
    if(dialog.open)dialog.close();
    saveImages();renderGallery(id);
  }
  inform(rejected?'Some files could not be opened as images.':accepted.length?'Screenshots updated.':'');
}
uploadButton.addEventListener('click',()=>choose());
file.addEventListener('change',()=>addImages([...file.files],replacing));
addButton.addEventListener('click',()=>{rows.push({construct:'',items:'',alpha:''});renderRows();saveRows();table.lastElementChild.querySelector('textarea').focus()});
panel.addEventListener('paste',event=>{
  if(event.target.closest('textarea,input'))return;
  const images=[...event.clipboardData.items].filter(i=>i.kind==='file'&&i.type.startsWith('image/')).map(i=>i.getAsFile()).filter(Boolean);
  if(images.length){event.preventDefault();addImages(images,null)}
});
panel.addEventListener('dragover',event=>{
  if(event.dataTransfer.types.includes('Files')){event.preventDefault();event.dataTransfer.dropEffect='copy';drop.classList.add('is-dragging')}
});
panel.addEventListener('dragleave',event=>{if(!panel.contains(event.relatedTarget))drop.classList.remove('is-dragging')});
panel.addEventListener('drop',event=>{event.preventDefault();drop.classList.remove('is-dragging');addImages([...event.dataTransfer.files],null)});
dialog.querySelector('button').addEventListener('click',()=>dialog.close());
dialog.addEventListener('click',event=>{if(event.target===dialog)dialog.close()});
dialog.addEventListener('close',()=>{preview.removeAttribute('src')});
slide.addEventListener('keydown',event=>{
  if(event.target.closest('.rel-columns,.rel-actions,dialog'))event.stopPropagation();
});
function clearExports(){exportUrls.forEach(url=>URL.revokeObjectURL(url));exportUrls=[];output.replaceChildren()}
resetButton.addEventListener('click',async()=>{
  if(!confirm('Reset all inputs and uploaded screenshots?'))return;
  generation++;rows=blankRows();images=[];replacing=null;file.value='';
  if(dialog.open)dialog.close();
  clearExports();renderRows();renderGallery();
  try{
    if(db)await Promise.all([write(db,'rows',null),write(db,'images',null)]);
    inform('Assignment Task 3 reset.');
  }catch(error){inform('The slide was cleared. Browser storage could not be reset.')}
});

/* Render complete figures in reading order. Large exports split at table rows or figure boundaries. */
const W=2000,margin=72,ink='#202d36',maxHeight=12000;
const tableTitle='Table 2. Construct Reliability Summary',figureTitle='Figure 4. Construct Reliability Results';
const context=document.createElement('canvas').getContext('2d');
function wrap(text,width,size){
  context.font=size+'px Arial';
  const result=[];
  for(const paragraph of String(text).split(/\r?\n/)){
    let current='';
    for(const part of paragraph.split(/(\s+)/)){
      if(current.trim()&&context.measureText(current+part).width>width){result.push(current.trimEnd());current='';if(!part.trim())continue}
      for(const char of part){
        if(current&&context.measureText(current+char).width>width){result.push(current.trimEnd());current=''}
        current+=char;
      }
    }
    result.push(current.trimEnd());
  }
  return result;
}
const drawLines=(ctx,lines,x,y,size,weight=400)=>{
  ctx.font=weight+' '+size+'px Arial';ctx.fillStyle=ink;ctx.textAlign='left';
  lines.forEach((line,i)=>ctx.fillText(line,x,y+i*(size+10)));
};
const heading=text=>({height:95,paint:ctx=>drawLines(ctx,[text],margin,63,44,600)});
const widths=[490,910,456];
function tableRow(values,header=false){
  const size=31,parts=values.map((v,i)=>wrap(v,widths[i]-40,size));
  const height=Math.max(60,Math.max(...parts.map(lines=>lines.length))*41+22);
  return {height,paint(ctx){
    let x=margin;
    parts.forEach((lines,i)=>{
      ctx.fillStyle=header?'#edf2f5':'white';ctx.fillRect(x,0,widths[i],height);
      ctx.strokeStyle='#d9e0e4';ctx.lineWidth=2;ctx.strokeRect(x,0,widths[i],height);
      drawLines(ctx,lines,x+20,40,size,header?600:400);x+=widths[i];
    });
  }};
}
function addPartLink(blob,name,i){
  const url=URL.createObjectURL(blob);exportUrls.push(url);
  const link=document.createElement('a');link.download=name;link.href=url;link.textContent='Download part '+i;
  output.append(link);return link;
}
async function exportReliability(){
  clearExports();
  const submitted=rows.filter(row=>Object.values(row).some(value=>value.trim())).map(row=>({...row}));
  const screenshots=images.map(image=>({...image}));
  const headingRow=tableRow(['Construct','Retained items','Cronbach’s α'],true);
  const parts=[];
  let blocks=[heading(tableTitle),headingRow],height=blocks.reduce((sum,b)=>sum+b.height,0);
  const push=items=>{blocks.push(...items);height+=items.reduce((sum,b)=>sum+b.height,0)};
  const next=prefix=>{if(blocks.length)parts.push(blocks);blocks=[];height=0;push(prefix)};
  for(const row of submitted){
    const lines=[row.construct,row.items,row.alpha].map((v,i)=>wrap(v,widths[i]-40,31));
    // Split exceptional multiline rows across parts, retaining every line.
    for(let i=0;i<Math.max(...lines.map(value=>value.length));i+=245){
      const block=tableRow(lines.map(value=>value.slice(i,i+245).join('\n')));
      if(height+block.height>maxHeight)next([heading(tableTitle+' (continued)'),headingRow]);
      push([block]);
    }
  }
  push([{height:28,paint:()=>{}}]);
  let firstFigure=true;
  for(const [index,record] of screenshots.entries()){
    const image=await openImage(record.blob);
    const text=wrap(label(index)+(record.description.trim()?' — '+record.description.trim():''),W-2*margin,31);
    const caption={height:text.length*41+23,paint:ctx=>drawLines(ctx,text,margin,37,31,600)};
    const ratio=Math.min(1,(W-2*margin)/image.naturalWidth,(maxHeight-200-caption.height)/image.naturalHeight);
    const w=Math.max(1,Math.round(image.naturalWidth*ratio)),h=Math.max(1,Math.round(image.naturalHeight*ratio));
    const picture={height:h+32,paint:ctx=>ctx.drawImage(image,(W-w)/2,0,w,h)};
    if(firstFigure){
      if(height+95+caption.height+picture.height>maxHeight)next([]);
      push([heading(figureTitle)]);firstFigure=false;
    }else if(height+caption.height+picture.height>maxHeight)next([heading(figureTitle+' (continued)')]);
    push([caption,picture]);
  }
  if(firstFigure)push([heading(figureTitle)]);
  next([]);
  for(const [index,part] of parts.entries()){
    const blob=await renderPng(part,W);
    const name=parts.length===1?'Step-3-Construct-Reliability.png':'Step-3-Construct-Reliability-Part-'+(index+1)+'-of-'+parts.length+'.png';
    const link=addPartLink(blob,name,index+1);
    if(parts.length===1){link.textContent='Download PNG';link.click()}
  }
  return parts.length;
}
exportButton.addEventListener('click',async()=>{
  exportButton.disabled=true;resetButton.disabled=true;
  inform('Preparing PNG evidence…');
  try{
    const parts=await exportReliability();
    inform(parts===1?'PNG exported.':'Export ready in '+parts+' PNG parts. Download each labeled part below.');
  }catch(error){inform('PNG export could not finish. Your work is still on the slide.')}
  finally{exportButton.disabled=false;resetButton.disabled=false}
});
(async()=>{
  const controls=[addButton,uploadButton,exportButton,resetButton];
  controls.forEach(b=>{b.disabled=true});
  try{
    db=await openDatabase('session8_construct_reliability_v1');
    const [storedRows,storedImages]=await Promise.all([read(db,'rows'),read(db,'images')]);
    if(storedRows)rows=storedRows;if(storedImages)images=storedImages;
  }catch(error){inform('Local saving is unavailable in this browser. Export your work before leaving.')}
  finally{ready=true;renderRows();renderGallery();controls.forEach(b=>{b.disabled=false})}
})();
})();
