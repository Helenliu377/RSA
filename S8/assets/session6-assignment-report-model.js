/* Shared logical geometry for the editor, PNG export and assignment PDF. */
(()=>{
'use strict';
const esc=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
const center=b=>({x:b.x+b.w/2,y:b.y+b.h/2});
const stroke='#d17d00';
const defaults={construct:260,moderator:230,control:320,text:420};
const textFont='26px Arial';
const context=document.createElement('canvas').getContext('2d');
function lines(value,width){
  context.font=textFont;
  const out=[];
  for(const paragraph of String(value||'').split(/\r?\n/)){
    let line='';
    for(const word of paragraph.split(/(\s+)/).filter(Boolean)){
      if(line&&line.trim()&&context.measureText(line+word).width>width){
        out.push(line.trimEnd());
        line='';
        if(!word.trim())continue;
      }
      for(const ch of word){
        if(line&&context.measureText(line+ch).width>width){out.push(line.trimEnd());line=''}
        line+=ch;
      }
    }
    out.push(line.trimEnd());
  }
  return out;
}
function nodeLayout(data){
  const isText=data.kind==='text',pad=isText?16:40;
  context.font=textFont;
  const natural=isText?Math.max(...String(data.label).split(/\r?\n/).map(t=>context.measureText(t).width))+pad+4:defaults[data.kind]||260;
  const w=isText?Math.max(35,Math.min(420,Math.ceil(natural))):Math.max(125,Math.round(data.width||natural));
  const text=lines(data.label,Math.max(1,w-pad));
  const h=Math.max(isText?34:92,data.height||0,text.length*33+(isText?8:34));
  return {w,h,text};
}
function edge(box,target){
  const c=center(box), dx=target.x-c.x, dy=target.y-c.y;
  if(!dx&&!dy)return {x:c.x+box.w/2,y:c.y};
  const ratio=Math.max(Math.abs(dx)/(box.w/2),Math.abs(dy)/(box.h/2));
  return {x:c.x+dx/ratio,y:c.y+dy/ratio};
}
function midpoint(points){
  const lengths=points.slice(1).map((b,i)=>Math.hypot(b.x-points[i].x,b.y-points[i].y));
  let rest=lengths.reduce((a,b)=>a+b,0)/2;
  for(let i=0;i<lengths.length;i++){
    if(lengths[i]&&rest<=lengths[i]){
      const [a,b]=[points[i],points[i+1]],f=rest/lengths[i];
      return {x:a.x+(b.x-a.x)*f,y:a.y+(b.y-a.y)*f};
    }
    rest-=lengths[i];
  }
  return points[0];
}
function intersects(a,b,box){
  const dx=b.x-a.x,dy=b.y-a.y;
  let start=0,end=1;
  for(const [p,q] of [[-dx,a.x-box.x+6],[dx,box.x+box.w+6-a.x],[-dy,a.y-box.y+6],[dy,box.y+box.h+6-a.y]]){
    if(p===0){if(q<0)return false;continue}
    const t=q/p;
    if(p<0)start=Math.max(start,t);else end=Math.min(end,t);
    if(start>end)return false;
  }
  return true;
}
function directPath(a,b,waypoint,obstacles,lane){
  if(waypoint)return [edge(a,waypoint),waypoint,edge(b,waypoint)];
  const ac=center(a),bc=center(b),straight=[edge(a,bc),edge(b,ac)];
  if(!obstacles.some(box=>intersects(...straight,box)))return straight;
  const boxes=[a,b,...obstacles];
  const ys=[Math.min(...boxes.map(c=>c.y))-lane,Math.max(...boxes.map(c=>c.y+c.h))+lane];
  const xs=[Math.min(...boxes.map(c=>c.x))-lane,Math.max(...boxes.map(c=>c.x+c.w))+lane];
  const candidates=[
    ...ys.map(y=>[{x:ac.x,y},{x:bc.x,y}]),
    ...xs.map(x=>[{x,y:ac.y},{x,y:bc.y}])
  ].map(([p,q])=>[edge(a,p),p,q,edge(b,q)]);
  const distance=points=>points.slice(1).reduce((n,p,i)=>n+Math.hypot(p.x-points[i].x,p.y-points[i].y),0);
  return candidates.filter(points=>points.slice(1).every((p,i)=>!obstacles.some(box=>intersects(points[i],p,box))))
    .sort((x,y)=>distance(x)-distance(y))[0]||straight;
}
function geometry(boxes,relations){
  const result={};
  let lane=16;
  function add(r,points){
    const mid=midpoint(points), moderated=r.type==='direct'&&Object.values(relations).some(m=>m.type==='moderation'&&m.targetRelation===r.id);
    result[r.id]={points,mid,d:points.map((p,i)=>(i?'L ':'M ')+p.x+' '+p.y).join(' '),
      labelX:mid.x+(r.labelOffset?.x??(r.type==='moderation'?55:moderated?-55:0)),
      labelY:mid.y+(r.labelOffset?.y??(r.type==='moderation'?-10:-18))};
  }
  for(const r of Object.values(relations)){
    const a=boxes[r.source],b=boxes[r.target];
    if(r.type!=='direct'||!a||!b)continue;
    const obstacles=Object.entries(boxes).filter(([id,box])=>id!==String(r.source)&&id!==String(r.target)&&box.kind!=='text').map(([,box])=>box);
    const path=directPath(a,b,r.waypoint,obstacles,lane);
    if(path.length===4)lane+=11;
    add(r,path);
  }
  for(const r of Object.values(relations)){
    const box=boxes[r.source],target=result[r.targetRelation];
    if(r.type==='moderation'&&box&&target)add(r,r.waypoint?[edge(box,r.waypoint),r.waypoint,target.mid]:[edge(box,target.mid),target.mid]);
  }
  return result;
}
const labelFor=r=>[
  r.number||'',
  r.direction?'('+(r.direction==='-'?'\u2212':r.direction)+')':'',
  r.label||''
].filter(Boolean).join(' ');
function labelLayout(r){
  const label=labelFor(r);
  if(!label)return null;
  const text=lines(label,360);
  context.font='600 24px Arial';
  return {text,w:Math.max(...text.map(t=>context.measureText(t).width))+16,h:33*text.length+7};
}
window.ConceptualModelGeometry={nodeLayout,geometry,labelLayout,labelFor};
window.Session6AssignmentReportModel=async model=>{
  const nodes=model?.graph?.drawflow?.Home?.data||{},relations=model?.relations||{};
  const boxes=Object.fromEntries(Object.entries(nodes).map(([id,n])=>[id,{
    x:n.pos_x,y:n.pos_y,kind:n.data.kind,...nodeLayout(n.data)
  }]));
  const paths=geometry(boxes,relations),regions=Object.values(boxes).map(({x,y,w,h})=>({x,y,w,h})),segments=[];
  let arrows='',labels='',elements='';
  const renderLines=(text,x)=>text.map((t,i)=>'<tspan x="'+x+'" dy="'+(i?33:0)+'">'+esc(t)+'</tspan>').join('');
  for(const r of Object.values(relations)){
    const g=paths[r.id];
    if(!g)continue;
    g.points.slice(1).forEach((b,i)=>segments.push({a:g.points[i],b}));
    arrows+='<path d="'+g.d+'" fill="none" stroke="'+stroke+'" stroke-width="3.5"'+(r.type==='moderation'?' stroke-dasharray="8 6"':'')+' marker-end="url(#arrow)"/>';
    const label=labelLayout(r);
    if(label){
      regions.push({x:g.labelX-label.w/2,y:g.labelY-27,w:label.w,h:label.h});
      labels+='<text x="'+g.labelX+'" y="'+g.labelY+'" text-anchor="middle" font-size="24" font-weight="600" fill="#b56c00" stroke="white" stroke-width="6" paint-order="stroke">'+renderLines(label.text,g.labelX)+'</text>';
    }
  }
  for(const b of [...Object.values(boxes).filter(n=>n.kind!=='text'),...Object.values(boxes).filter(n=>n.kind==='text')]){
    const isText=b.kind==='text',x=isText?b.x+8:b.x+b.w/2,y=b.y+b.h/2-(b.text.length-1)*16.5+9;
    if(!isText)elements+='<rect x="'+b.x+'" y="'+b.y+'" width="'+b.w+'" height="'+b.h+'" rx="10" fill="white" stroke="'+(b.kind==='moderator'?stroke:b.kind==='control'?'#9ca3af':'#7898af')+'" stroke-width="1.8"'+(b.kind==='control'?' stroke-dasharray="8 6"':'')+'/>';
    elements+='<text x="'+x+'" y="'+y+'" text-anchor="'+(isText?'start':'middle')+'" font-size="26" fill="'+(b.kind==='control'?'#60666d':'#202d36')+'">'+renderLines(b.text,x)+'</text>';
  }
  const points=[...regions.flatMap(b=>[{x:b.x,y:b.y},{x:b.x+b.w,y:b.y+b.h}]),...segments.flatMap(s=>[s.a,s.b])];
  const xs=points.map(p=>p.x),ys=points.map(p=>p.y);
  const minX=points.length?Math.floor(Math.min(...xs))-40:0,minY=points.length?Math.floor(Math.min(...ys))-40:0;
  const width=points.length?Math.ceil(Math.max(...xs))-minX+40:300,height=points.length?Math.ceil(Math.max(...ys))-minY+40:180;
  const svg='<svg xmlns="http://www.w3.org/2000/svg" width="'+width+'" height="'+height+'" viewBox="'+minX+' '+minY+' '+width+' '+height+'"><rect x="'+minX+'" y="'+minY+'" width="100%" height="100%" fill="white"/><defs><marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0 L10 5 L0 10" fill="'+stroke+'"/></marker></defs><g font-family="Arial,sans-serif">'+arrows+elements+labels+'</g></svg>';
  const shift=p=>({x:p.x-minX,y:p.y-minY});
  return {dataUrl:'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg),width,height,svg,
    regions:regions.map(b=>({...b,...shift(b)})),segments:segments.map(s=>({a:shift(s.a),b:shift(s.b)}))};
};
})();
