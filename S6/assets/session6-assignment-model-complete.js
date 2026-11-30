/* Drawflow handles nodes and ports. Shared logical geometry drives the visible paths and exports. */
(()=>{
'use strict';
const root=document.getElementById('conceptual-model-builder');
if(!root)return;
const host=root.querySelector('#mb-drawflow'),viewport=root.querySelector('.mb-canvas-wrap');
const wrap=root.querySelector('.mb-world'),decor=root.querySelector('.mb-decorations');
const overlay=root.querySelector('.mb-modal-overlay'),modalBody=root.querySelector('.mb-modal-content');
const status=root.querySelector('#mb-status'),storageKey=root.dataset.modelStorage;
const store=storageKey?{
  load:()=>JSON.parse(localStorage.getItem(storageKey)||'null'),
  save:value=>value?localStorage.setItem(storageKey,JSON.stringify(value)):localStorage.removeItem(storageKey)
}:window.Session6AssignmentModelStore;
if(typeof Drawflow!=='function'||!window.ConceptualModelGeometry||!store){
  status.textContent='The model builder assets could not load.';return;
}
const {nodeLayout,geometry,labelLayout,labelFor}=window.ConceptualModelGeometry;
const esc=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const clone=value=>JSON.parse(JSON.stringify(value));
const baseWidth=Number(root.dataset.worldWidth)||1200,baseHeight=Number(root.dataset.worldHeight)||560;
const view={zoom:1,x:0,y:0,fit:true};
const history=[],arrowButton=root.querySelector('[data-mb-hypothesis]');
let editor,relations={},counter=1,selected=null,mode=null,sourceNode=null,loading=false;
let saveTimeout=0,decorFrame=0,geometryDepth=0,modalEdit=null,modalOrigin=null,navWasInert=false,suppressClickUntil=0;
let historyIndex=-1,gesture=null,visibilityRoot=root.closest('.slide')||root;
const scale=()=>wrap.getBoundingClientRect().width/wrap.offsetWidth||1;
function normalizedGeometry(callback){if(geometryDepth)return callback();geometryDepth++;const changed=[],s=scale();try{for(const element of [editor.precanvas,...host.querySelectorAll('.drawflow-node,.input,.output')]){if(!element)continue;const descriptor=Object.getOwnPropertyDescriptor(element,'getBoundingClientRect'),native=element.getBoundingClientRect;Object.defineProperty(element,'getBoundingClientRect',{configurable:true,value:function(){const r=native.call(this);return new DOMRect(r.x/s,r.y/s,r.width/s,r.height/s)}});changed.push([element,descriptor])}return callback()}finally{for(const [element,descriptor] of changed){if(descriptor)Object.defineProperty(element,'getBoundingClientRect',descriptor);else delete element.getBoundingClientRect}geometryDepth--}}
function normalizedEvent(event,ending=false){const s=scale(),touch=event.touches?.[0]||event.changedTouches?.[0],point=touch||event,target=ending&&touch?document.elementFromPoint(point.clientX,point.clientY)||event.target:event.target;return new Proxy(event,{get(object,name){if(name==='clientX')return point.clientX/s;if(name==='clientY')return point.clientY/s;if(name==='target')return target;if(name==='type'&&ending&&touch)return 'mouseup';if(name==='touches')return Array.from(event.touches||[],p=>({clientX:p.clientX/s,clientY:p.clientY/s}));const value=Reflect.get(object,name,object);return typeof value==='function'?value.bind(object):value}})}
class ScaledDrawflow extends Drawflow{/* Straight endpoints are shared by live drawing, dragging, restored graphs, and PNG export. */createCurvature(startX,startY,endX,endY){return 'M '+startX+' '+startY+' L '+endX+' '+endY}click(event){return normalizedGeometry(()=>super.click(normalizedEvent(event)))}position(event){this.editor_selected=false;const result=normalizedGeometry(()=>super.position(normalizedEvent(event)));if(this.drag){syncPositions();scheduleDecor()}return result}dragEnd(event){const wasDragging=this.drag;const result=normalizedGeometry(()=>super.dragEnd(normalizedEvent(event,true)));if(wasDragging){syncPositions(true);refreshConnections();scheduleSave();scheduleDecor()}return result}updateConnectionNodes(id){return normalizedGeometry(()=>super.updateConnectionNodes(id))}contextmenu(event){event.preventDefault()}key(){}pointermove_handler(){}zoom_enter(event){event.preventDefault()}}
editor=new ScaledDrawflow(host);editor.zoom_min=editor.zoom_max=editor.zoom=1;editor.reroute=false;editor.start();
const nodes=()=>editor.drawflow.drawflow.Home.data;
const nodeElement=id=>host.querySelector('#node-'+CSS.escape(String(id)));
const nodeData=id=>nodes()[String(id)];
const nodeHTML=label=>'<div class="mb-node-label">'+esc(label)+'</div>';
const directFor=(from,to)=>Object.values(relations).find(r=>r.type==='direct'&&r.source===String(from)&&r.target===String(to));
const pathFor=r=>host.querySelector('.connection.node_out_node-'+CSS.escape(r.source)+'.node_in_node-'+CSS.escape(r.target)+' .main-path');
const setStatus=text=>{status.textContent=text};
const tools=name=>root.querySelector('[data-mb-'+name+']');
const boxes=()=>Object.fromEntries(Object.values(nodes()).map(node=>[node.id,{x:node.pos_x,y:node.pos_y,kind:node.data.kind,...nodeLayout(node.data)}]));
function cleanRelations(){
  for(const [id,r] of Object.entries(relations)){
    if(r.type==='direct'&&(!nodeData(r.target)||!nodeData(r.source)?.outputs?.output_1?.connections.some(c=>String(c.node)===r.target)))delete relations[id];
  }
  for(const [id,r] of Object.entries(relations)){
    if(r.type==='moderation'&&(!nodeData(r.source)||relations[r.targetRelation]?.type!=='direct'))delete relations[id];
  }
}
function syncPositions(constrain=false){
  if(!wrap.clientWidth||!wrap.clientHeight)return;
  for(const node of Object.values(nodes())){
    const element=nodeElement(node.id);
    if(!element)continue;
    node.pos_x=constrain?Math.max(0,element.offsetLeft):element.offsetLeft;
    node.pos_y=constrain?Math.max(0,element.offsetTop):element.offsetTop;
    if(constrain){element.style.left=node.pos_x+'px';element.style.top=node.pos_y+'px'}
  }
}
function model(){
  syncPositions();
  cleanRelations();
  return Object.keys(nodes()).length?{version:1,graph:editor.export(),relations:clone(relations),counter}:null;
}
function persist(value){
  try{store.save(value)}catch(error){setStatus('Browser storage is unavailable. Export your diagram before leaving.')}
}
function updateHistory(){
  tools('undo').disabled=historyIndex<=0;
  tools('redo').disabled=historyIndex>=history.length-1;
}
function saveNow(){
  if(loading)return;
  clearTimeout(saveTimeout);saveTimeout=0;
  const value=model(),serialized=JSON.stringify(value);
  if(history[historyIndex]!==serialized){
    history.splice(historyIndex+1);
    history.push(serialized);
    historyIndex=history.length-1;
  }
  updateHistory();
  persist(value);
}
function scheduleSave(){
  if(loading)return;
  clearTimeout(saveTimeout);
  saveTimeout=setTimeout(saveNow,180);
}
function travel(delta){
  if(saveTimeout){clearTimeout(saveTimeout);saveTimeout=0}
  const current=JSON.stringify(model());
  if(current!==history[historyIndex])saveNow();
  const next=historyIndex+delta;
  if(next<0||next>=history.length)return;
  historyIndex=next;
  const value=JSON.parse(history[next]);
  restore(value);
  persist(value);
  updateHistory();
  setStatus(delta<0?'Model change undone.':'Model change redone.');
}
function modelBounds(){
  const b=boxes(),g=geometry(b,relations),ps=Object.entries(g).flatMap(([id,a])=>{
    const label=labelLayout(relations[id]);
    return label?[...a.points,{x:a.labelX-label.w/2,y:a.labelY-27},{x:a.labelX+label.w/2,y:a.labelY-27+label.h}]:a.points;
  });
  return {width:Math.max(baseWidth,Math.ceil(Math.max(0,...Object.values(b).map(v=>v.x+v.w),...ps.map(p=>p.x))+30)),
    height:Math.max(baseHeight,Math.ceil(Math.max(0,...Object.values(b).map(v=>v.y+v.h),...ps.map(p=>p.y))+30)),
    left:Math.min(0,...ps.map(p=>p.x-12)),top:Math.min(0,...ps.map(p=>p.y-12))};
}
function fitWorld(){
  const vw=viewport.clientWidth,vh=viewport.clientHeight;
  if(!vw||!vh)return;
  const {width,height,left,top}=modelBounds();
  wrap.style.width=width+'px';
  wrap.style.height=height+'px';
  if(view.fit){
    view.zoom=Math.min(vw/(width-left),vh/(height-top));
    view.x=(vw-(width+left)*view.zoom)/2;view.y=(vh-(height+top)*view.zoom)/2;
  }
  wrap.style.left=view.x+'px';
  wrap.style.top=view.y+'px';
  wrap.style.transform='scale('+view.zoom+')';
}
function fit(){view.fit=true;fitWorld();refreshConnections()}
function zoom(multiplier){
  const x=viewport.clientWidth/2,y=viewport.clientHeight/2;
  const next=Math.max(.06,Math.min(4,view.zoom*multiplier)),ratio=next/view.zoom;
  view.x=x-(x-view.x)*ratio;view.y=y-(y-view.y)*ratio;view.zoom=next;view.fit=false;
  fitWorld();
}
function refreshConnections(){
  for(const node of Object.values(nodes()))editor.updateConnectionNodes('node-'+node.id);
  scheduleDecor();
}
function select(value){
  selected=value;
  host.querySelectorAll('.mb-selected').forEach(e=>e.classList.remove('mb-selected'));
  if(value?.kind==='node')nodeElement(value.id)?.classList.add('mb-selected');
  tools('edit').disabled=!value;tools('delete').disabled=!value;
  scheduleDecor();
}
function positionNode(node){
  const element=nodeElement(node.id);
  if(!element)return;
  const layout=nodeLayout(node.data);
  element.style.width=layout.w+'px';element.style.height=layout.h+'px';
  const label=element.querySelector('.mb-node-label');
  if(label)label.textContent=layout.text.join('\n');
}
function prepareNodes(){
  for(const node of Object.values(nodes())){
    const element=nodeElement(node.id);
    if(!element)continue;
    positionNode(node);element.tabIndex=0;
    element.setAttribute('role','button');
    element.setAttribute('aria-label',node.data.label+'. Double-click or choose Edit Selected to rename.');
    element.dataset.mbKind=node.data.kind;
    if(node.data.kind!=='text'&&!element.querySelector('.mb-resize-handle')){
      const handle=document.createElement('span');
      handle.className='mb-resize-handle';handle.setAttribute('aria-hidden','true');element.append(handle);
    }
  }
}
function clearMode(){
  mode=null;sourceNode=null;
  arrowButton.setAttribute('aria-pressed','false');
  root.removeAttribute('data-mb-targeting-arrow');
  scheduleDecor();
}
const isDirectEndpoint=n=>Boolean(n&&['construct','control'].includes(n.data.kind));
function chooseNode(id){
  const node=nodeData(id);
  if(!node)return;
  select({kind:'node',id:String(id)});
  if(mode!=='arrow')return;
  if(!sourceNode){
    const isModerator=node.data.kind==='moderator';
    if(!isModerator&&!isDirectEndpoint(node)){setStatus('Choose a construct, control or moderator as the source.');return}
    sourceNode=String(id);
    root.toggleAttribute('data-mb-targeting-arrow',isModerator);
    setStatus(isModerator?'Select an existing relationship arrow to moderate.':'Select the target construct or control.');
    return;
  }
  if(root.hasAttribute('data-mb-targeting-arrow')){setStatus('Select an existing relationship arrow to moderate.');return}
  if(!isDirectEndpoint(node)){setStatus('Choose a construct or control as the target.');return}
  if(sourceNode===String(id)){setStatus('Choose a different target.');return}
  if(directFor(sourceNode,id)){setStatus('This arrow already exists.');clearMode();return}
  editor.addConnection(sourceNode,String(id),'output_1','input_1');
}
function createDirect(event){
  if(loading)return;
  const source=String(event.output_id),target=String(event.input_id);
  if(source===target||!isDirectEndpoint(nodeData(source))||!isDirectEndpoint(nodeData(target))){
    editor.removeSingleConnection(source,target,'output_1','input_1');return;
  }
  let r=directFor(source,target);
  if(!r){const id='rel-'+counter++;r=relations[id]={id,type:'direct',source,target,number:'',direction:'',label:''}}
  clearMode();select({kind:'relation',id:r.id});saveNow();
  setStatus('Arrow added. Edit Selected to add a label, or drag the routing point.');
}
function selectRelation(id){
  const target=relations[id];
  if(!target)return;
  if(mode==='arrow'){
    if(!root.hasAttribute('data-mb-targeting-arrow')){
      setStatus(sourceNode?'Select the target construct or control.':'Select a construct, control or moderator as the source.');
      return;
    }
    if(target.type!=='direct'){setStatus('Choose an existing direct relationship arrow to moderate.');return}
    const existing=Object.values(relations).find(r=>r.type==='moderation'&&r.source===sourceNode&&r.targetRelation===id);
    const rid=existing?.id||'rel-'+counter++;
    const r=existing||(relations[rid]={id:rid,type:'moderation',source:sourceNode,targetRelation:id,number:'',direction:'',label:''});
    clearMode();
    select({kind:'relation',id:r.id});saveNow();
    setStatus(existing?'This moderation arrow already exists.':'Moderation added. Edit Selected to add a hypothesis label.');
    return;
  }
  select({kind:'relation',id});setStatus((labelFor(target)||'Arrow')+' selected. Drag the routing point or edit the label.');
}
editor.on('nodeSelected',id=>select({kind:'node',id:String(id)}));
editor.on('connectionSelected',e=>{const r=directFor(e.output_id,e.input_id);if(r)selectRelation(r.id)});
editor.on('connectionCreated',createDirect);
editor.on('nodeMoved',()=>{suppressClickUntil=Date.now()+180;fitWorld();scheduleSave();scheduleDecor()});
editor.on('connectionRemoved',e=>{
  const r=directFor(e.output_id,e.input_id);
  if(r)delete relations[r.id];
  cleanRelations();select(null);scheduleSave();scheduleDecor();
});
editor.on('nodeRemoved',id=>{
  for(const [rid,r] of Object.entries(relations))if(r.source===String(id)||r.target===String(id))delete relations[rid];
  cleanRelations();clearMode();select(null);scheduleSave();scheduleDecor();
});
function paintDecor(){
  decorFrame=0;
  if(!wrap.clientWidth||!wrap.clientHeight)return;
  decor.setAttribute('viewBox','0 0 '+wrap.clientWidth+' '+wrap.clientHeight);
  const routes=geometry(boxes(),relations);
  let html='<defs><marker id="mb-arrow-head" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0 L10 5 L0 10" fill="#d17d00"/></marker></defs>';
  let routeHandle='';
  for(const r of Object.values(relations)){
    const g=routes[r.id];
    if(!g)continue;
    const marked=selected?.kind==='relation'&&selected.id===r.id;
    if(r.type==='direct'){
      const path=pathFor(r);
      if(path){
        path.setAttribute('d',g.d);
        path.setAttribute('marker-end','url(#mb-arrow-head)');
        path.classList.toggle('mb-selected-path',marked);
        let hit=path.parentElement.querySelector('.mb-direct-hit');
        if(!hit){
          hit=document.createElementNS('http://www.w3.org/2000/svg','path');
          hit.classList.add('mb-direct-hit');
          hit.dataset.mbRelation=r.id;
          path.after(hit);
        }
        hit.setAttribute('d',g.d);
      }
    }else{
      html+='<path class="mb-mod-path'+(marked?' mb-selected':'')+'" data-mb-relation="'+r.id+'" d="'+g.d+'" marker-end="url(#mb-arrow-head)"/>';
    }
    const label=labelLayout(r);
    if(label){
      html+='<text class="mb-relation-label" data-mb-relation="'+r.id+'" data-mb-drag="label" x="'+g.labelX+'" y="'+g.labelY+'" text-anchor="middle">'+
        label.text.map((line,i)=>'<tspan x="'+g.labelX+'" dy="'+(i?33:0)+'">'+esc(line)+'</tspan>').join('')+'</text>';
    }
    if(marked&&!mode){
      const point=r.waypoint||g.mid;
      routeHandle='<circle class="mb-route-handle" data-mb-relation="'+r.id+'" data-mb-drag="route" cx="'+point.x+'" cy="'+point.y+'" r="9"><title>Drag to reroute the arrow. Double-click to straighten it.</title></circle>';
    }
  }
  decor.innerHTML=html+routeHandle;
  const empty=Object.keys(nodes()).length===0;
  root.querySelector('.mb-placeholder').hidden=!empty;tools('export').disabled=empty;
}
function scheduleDecor(){if(!decorFrame)decorFrame=requestAnimationFrame(paintDecor)}
function vacantPosition(w,h){
  const occupied=Object.values(boxes());
  const available=(x,y)=>occupied.every(b=>x+w+28<=b.x||x>=b.x+b.w+28||y+h+28<=b.y||y>=b.y+b.h+28);
  const {width,height}=modelBounds();
  for(let y=35;y+h<=height-25;y+=60){
    for(let x=35;x+w<=width-25;x+=60)if(available(x,y))return {x,y};
  }
  return {x:35,y:Math.ceil(Math.max(0,...occupied.map(b=>b.y+b.h)))+45};
}
function addNode(kind,label){
  const layout=nodeLayout({kind,label}),{x,y}=vacantPosition(layout.w,layout.h),ports=kind==='text'?0:1;
  const id=String(editor.addNode(kind,ports,ports,x,y,'mb-type-'+kind,{kind,label},nodeHTML(label)));
  prepareNodes();fitWorld();refreshConnections();select({kind:'node',id});return id;
}
function openModal(title,html,edit){
  modalEdit=edit;modalOrigin=document.activeElement;
  root.querySelector('.mb-modal h3').textContent=title;modalBody.innerHTML=html;
  root.querySelector('.mb-shell').inert=true;
  const nav=document.querySelector('.deck-controls');if(nav){navWasInert=nav.inert;nav.inert=true}
  overlay.hidden=false;
  requestAnimationFrame(()=>{const field=modalBody.querySelector('input,textarea,button');field?.focus();field?.select?.()});
}
function closeModal(){
  if(overlay.hidden)return;
  overlay.hidden=true;root.querySelector('.mb-shell').inert=false;
  const nav=document.querySelector('.deck-controls');if(nav)nav.inert=navWasInert;
  modalEdit=null;
  (modalOrigin?.isConnected?modalOrigin:viewport).focus();
  editor.drag=false;editor.connection=false;editor.ele_selected=null;
}
const actions=(extra='')=>'<div class="mb-modal-actions">'+extra+'<button type="button" data-mb-cancel>Cancel</button><button type="button" class="mb-primary" data-mb-save>Save</button></div>';
function openEditor(value){
  if(value.kind==='node'||value.kind==='new'){
    const data=value.kind==='node'?nodeData(value.id)?.data:{kind:value.type,label:''};
    if(!data)return;
    const name={construct:'Construct',control:'Control',moderator:'Moderator',text:'Text'}[data.kind];
    openModal((value.kind==='new'?'Add ':'Edit ')+name,'<label for="mb-edit-label">'+(data.kind==='text'?'Text':'Name')+'<textarea id="mb-edit-label" data-mb-field="label" maxlength="500">'+esc(data.label)+'</textarea></label>'+actions(),value);
    return;
  }
  const r=relations[value.id];
  if(!r)return;
  openModal(r.type==='moderation'?'Edit Moderation':'Edit Arrow',
    '<label>Hypothesis label (optional)<input data-mb-field="number" value="'+esc(r.number||'')+'" maxlength="80"></label>'+
    '<label>Direction (optional)<select data-mb-field="direction"><option value="">Unspecified</option><option value="+"'+(r.direction==='+'?' selected':'')+'>Positive (+)</option><option value="-"'+(r.direction==='-'?' selected':'')+'>Negative (&minus;)</option></select></label>'+
    '<label>Additional text (optional)<input data-mb-field="optional" value="'+esc(r.label||'')+'" maxlength="180"></label>'+
    actions('<button type="button" data-mb-straighten>Straighten arrow</button>'),value);
}
function saveEditor(){
  if(!modalEdit)return;
  const value=modalEdit;
  if(value.kind==='node'||value.kind==='new'){
    const field=modalBody.querySelector('[data-mb-field=label]'),label=field.value.trim();
    if(!label){field.focus();return}
    if(value.kind==='new')addNode(value.type,label);
    else{
      const node=nodeData(value.id);
      node.data.label=label;node.html=nodeHTML(label);
      prepareNodes();fitWorld();refreshConnections();
      select({kind:'node',id:value.id});
    }
    setStatus(value.type==='text'||nodeData(value.id)?.data.kind==='text'?'Text saved. Drag it anywhere on the canvas.':'Saved. Drag to move or resize from the lower-right corner.');
  }else{
    const r=relations[value.id],field=name=>modalBody.querySelector('[data-mb-field='+name+']').value.trim();
    r.number=field('number');r.direction=field('direction');r.label=field('optional');
    if(value.straighten)delete r.waypoint;
    scheduleDecor();setStatus('Arrow saved.');
  }
  saveNow();closeModal();
}
function deleteSelected(){
  if(!selected)return;
  const value=selected;
  clearMode();select(null);
  if(value.kind==='node')editor.removeNodeId('node-'+value.id);
  else{
    const r=relations[value.id];
    if(r?.type==='direct')editor.removeSingleConnection(r.source,r.target,'output_1','input_1');
    else delete relations[value.id];
  }
  cleanRelations();refreshConnections();saveNow();setStatus('Selection deleted.');
}
function restore(saved){
  clearTimeout(saveTimeout);loading=true;
  clearMode();select(null);editor.clear();relations={};counter=1;
  try{
    if(saved?.graph?.drawflow?.Home?.data){
      const {graph,relations:stored,counter:next}=clone(saved);
      for(const n of Object.values(graph.drawflow.Home.data)){
        n.html=nodeHTML(n.data.label);n.class='mb-type-'+n.data.kind;n.typenode=false;
        if(n.data.kind!=='text'){
          n.inputs.input_1??={connections:[]};n.outputs.output_1??={connections:[]};
        }
      }
      relations=stored||{};counter=next||1;editor.import(graph);
    }
  }finally{
    loading=false;cleanRelations();prepareNodes();fitWorld();refreshConnections();paintDecor();
  }
}
function replaceModel(value){
  restore(value);
  history.splice(0,history.length,JSON.stringify(model()));
  historyIndex=0;updateHistory();
}
async function image(){
  const value=model();
  const result=await window.Session6AssignmentReportModel(value);
  const img=new Image();img.src=result.dataUrl;await img.decode();
  const scale=Math.min(2,8192/Math.max(result.width,result.height),Math.sqrt(32000000/(result.width*result.height)));
  const canvas=document.createElement('canvas');canvas.width=Math.ceil(result.width*scale);canvas.height=Math.ceil(result.height*scale);
  const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
  return {canvas,dataUrl:canvas.toDataURL('image/png'),width:canvas.width,height:canvas.height};
}
async function exportPNG(){
  if(!Object.keys(nodes()).length)return;
  try{
    saveNow();const {canvas}=await image();
    const png=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
    if(!png)throw Error('PNG encoding failed');
    const url=URL.createObjectURL(png),a=document.createElement('a');
    a.href=url;a.download=storageKey?'Session8_Conceptual_Model.png':'Session6_Conceptual_Model.png';
    document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),5000);setStatus('PNG exported.');
  }catch(error){setStatus('PNG export failed. Your model is saved; please try again.')}
}
function chooseArrowTool(){
  const active=mode==='arrow';
  clearMode();
  if(active){setStatus('Drawing mode cancelled.');return}
  mode='arrow';
  arrowButton.setAttribute('aria-pressed','true');
  setStatus('Select the source construct, control or moderator.');
}
root.addEventListener('click',event=>{
  const button=event.target.closest('button');
  if(button){
    if(button.dataset.mbAdd){clearMode();openEditor({kind:'new',type:button.dataset.mbAdd});return}
    if(button.hasAttribute('data-mb-text')){clearMode();openEditor({kind:'new',type:'text'});return}
    if(button===arrowButton){chooseArrowTool();return}
    if(button===tools('moderator')){clearMode();openEditor({kind:'new',type:'moderator'});return}
    if(button===tools('edit')){if(selected)openEditor(selected);return}
    if(button===tools('delete')){deleteSelected();return}
    if(button===tools('undo')){travel(-1);return}
    if(button===tools('redo')){travel(1);return}
    if(button===tools('fit')){fit();return}
    if(button.dataset.mbZoom){zoom(button.dataset.mbZoom==='in'?1.25:.8);return}
    if(button.hasAttribute('data-mb-save')){saveEditor();return}
    if(button.hasAttribute('data-mb-straighten')){modalEdit.straighten=true;saveEditor();return}
    if(button.hasAttribute('data-mb-cancel')){closeModal();return}
    if(button===tools('reset')){
      openModal('Clear Model','<p>Clear all constructs, arrows and text on the canvas?</p><div class="mb-modal-actions"><button type="button" data-mb-cancel>Cancel</button><button type="button" data-mb-clear>Clear Model</button></div>',{kind:'reset'});
      return;
    }
    if(button.hasAttribute('data-mb-clear')){restore(null);saveNow();closeModal();fit();setStatus('Start by adding your constructs.');return}
    if(button===tools('export')){exportPNG();return}
  }
  if(Date.now()<=suppressClickUntil)return;
  const relation=event.target.closest('[data-mb-relation]');
  if(relation){selectRelation(relation.dataset.mbRelation);return}
  const node=event.target.closest('.drawflow-node');
  if(node){chooseNode(node.id.slice(5));return}
  if(viewport.contains(event.target)&&!mode&&!event.target.closest('.main-path'))select(null);
});
root.addEventListener('dblclick',event=>{
  const node=event.target.closest('.drawflow-node'),target=event.target.closest('[data-mb-relation]');
  if(node&&!event.target.closest('.mb-resize-handle')){
    event.preventDefault();clearMode();openEditor({kind:'node',id:node.id.slice(5)});
  }else if(target){
    clearMode();openEditor({kind:'relation',id:target.dataset.mbRelation});
  }else if(event.target.matches('.main-path')&&selected?.kind==='relation'){
    clearMode();openEditor(selected);
  }
});
function logicalPoint(event){
  const r=wrap.getBoundingClientRect(),factor=scale();
  return {x:(event.clientX-r.left)/factor,y:(event.clientY-r.top)/factor};
}
viewport.addEventListener('pointerdown',event=>{
  if(event.button!==0&&event.button!==1)return;
  const handle=event.target.closest('.mb-resize-handle'),target=event.target.closest('[data-mb-drag]');
  if(handle){
    const id=handle.closest('.drawflow-node').id.slice(5),node=nodeData(id),{w,h}=nodeLayout(node.data);
    select({kind:'node',id});gesture={kind:'resize',node,w,h,point:logicalPoint(event)};
  }else if(target&&!mode){
    const r=relations[target.dataset.mbRelation];
    const g=geometry(boxes(),relations)[r.id];
    if(!g)return;
    const point=logicalPoint(event),label=target.dataset.mbDrag==='label';
    select({kind:'relation',id:r.id});
    gesture={kind:label?'label':'route',relation:r,point,
      origin:label?{x:g.labelX-g.mid.x,y:g.labelY-g.mid.y}:r.waypoint||g.mid};
  }else if(!event.target.closest('.drawflow-node,.main-path,[data-mb-relation]')){
    gesture={kind:'pan',x:event.clientX,y:event.clientY,viewX:view.x,viewY:view.y,scale:scale()/view.zoom};
  }else return;
  gesture.pointerId=event.pointerId;
  event.preventDefault();event.stopPropagation();
  viewport.focus({preventScroll:true});viewport.setPointerCapture(event.pointerId);
},true);
window.addEventListener('pointermove',event=>{
  if(!gesture||gesture.pointerId!==event.pointerId)return;
  if(gesture.kind==='pan'){
    const dx=event.clientX-gesture.x,dy=event.clientY-gesture.y;
    if(!gesture.changed&&Math.hypot(dx,dy)<3)return;
    gesture.changed=true;
    view.fit=false;view.x=gesture.viewX+dx/gesture.scale;view.y=gesture.viewY+dy/gesture.scale;fitWorld();return;
  }
  const point=logicalPoint(event),dx=point.x-gesture.point.x,dy=point.y-gesture.point.y;
  if(!gesture.changed&&Math.hypot(dx,dy)<3)return;
  gesture.changed=true;
  if(gesture.kind==='resize'){
    gesture.node.data.width=Math.max(125,Math.round(gesture.w+dx));
    gesture.node.data.height=Math.max(92,Math.round(gesture.h+dy));
    positionNode(gesture.node);refreshConnections();
  }else if(gesture.kind==='route'){
    gesture.relation.waypoint={x:Math.max(0,gesture.origin.x+dx),y:Math.max(0,gesture.origin.y+dy)};
  }else{
    gesture.relation.labelOffset={x:gesture.origin.x+dx,y:gesture.origin.y+dy};
  }
  scheduleDecor();
},true);
function finishGesture(event){
  if(!gesture||gesture.pointerId!==event.pointerId)return;
  if(gesture.changed){
    suppressClickUntil=Date.now()+180;
    if(gesture.kind!=='pan'){fitWorld();refreshConnections();saveNow()}
  }
  gesture=null;
}
window.addEventListener('pointerup',finishGesture,true);
window.addEventListener('pointercancel',finishGesture,true);
viewport.addEventListener('wheel',event=>{event.preventDefault();zoom(event.deltaY<0?1.1:1/1.1)},{passive:false});
root.addEventListener('keydown',event=>{
  event.stopPropagation();
  if(!overlay.hidden){
    if(event.key==='Escape'){event.preventDefault();closeModal();return}
    if(event.key==='Tab'){
      const fields=[...overlay.querySelectorAll('button,input,textarea,select')].filter(e=>!e.disabled),first=fields[0],last=fields.at(-1);
      if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus()}
      else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus()}
    }
    if(event.key==='Enter'&&event.target.matches('input')){event.preventDefault();saveEditor()}
    return;
  }
  if((event.ctrlKey||event.metaKey)&&['z','y'].includes(event.key.toLowerCase())){
    event.preventDefault();travel(event.shiftKey||event.key.toLowerCase()==='y'?1:-1);return;
  }
  if(event.key==='Escape'){
    clearMode();select(null);editor.drag=false;editor.connection=false;
    editor.connection_ele?.remove();editor.connection_ele=null;setStatus('Drawing cancelled.');return;
  }
  if(event.target.closest('.mb-canvas-wrap')){
    if(['Delete','Backspace'].includes(event.key)){event.preventDefault();deleteSelected()}
    const node=event.target.closest('.drawflow-node');
    if(node&&['Enter',' '].includes(event.key)){event.preventDefault();chooseNode(node.id.slice(5))}
  }
},true);
window.addEventListener('mouseup',event=>{if(editor.drag||editor.connection)editor.dragEnd(event)});
window.addEventListener('pagehide',()=>{if(saveTimeout)saveNow()});
new ResizeObserver(()=>{fitWorld();refreshConnections()}).observe(viewport);
document.addEventListener('fullscreenchange',()=>requestAnimationFrame(()=>{fitWorld();refreshConnections()}));
new MutationObserver(()=>{
  if(visibilityRoot.classList.contains('active'))requestAnimationFrame(()=>{fitWorld();refreshConnections()});
  else if(!overlay.hidden)closeModal();
}).observe(visibilityRoot,{attributes:true,attributeFilter:['class']});
if(!storageKey){
  window.Session6AssignmentModel={restore:replaceModel,refresh:()=>{fitWorld();refreshConnections()},image,snapshot:()=>{saveNow();return store.load()}};
}
try{replaceModel(store.load())}
catch(error){replaceModel(null);setStatus('The saved model could not be loaded.')}
document.fonts.ready.then(()=>{fitWorld();refreshConnections()});
if(!storageKey)document.dispatchEvent(new Event('assignment-model-ready'));
})();
