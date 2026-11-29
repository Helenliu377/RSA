/* Shared local evidence storage, image decoding and strip-based PNG rendering. */
(()=>{
'use strict';
function openDatabase(name){
  return new Promise((resolve,reject)=>{
    const request=indexedDB.open(name,1);
    request.onupgradeneeded=()=>request.result.createObjectStore('progress');
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error);
  });
}
function read(db,key){
  return new Promise((resolve,reject)=>{
    const request=db.transaction('progress').objectStore('progress').get(key);
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error);
  });
}
function write(db,key,value){
  const tx=db.transaction('progress','readwrite');
  if(value===null)tx.objectStore('progress').delete(key);
  else tx.objectStore('progress').put(value,key);
  return new Promise((resolve,reject)=>{
    tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);
  });
}
function openImage(blob){
  return new Promise((resolve,reject)=>{
    const url=URL.createObjectURL(blob),image=new Image();
    image.onload=()=>{URL.revokeObjectURL(url);resolve(image)};
    image.onerror=()=>{URL.revokeObjectURL(url);reject(Error('Image could not be opened'))};
    image.src=url;
  });
}
function suffix(index){
  let n=index+1,text='';
  while(n){n--;text=String.fromCharCode(97+n%26)+text;n=Math.floor(n/26)}
  return text;
}
const crcTable=Uint32Array.from({length:256},(_,i)=>{
  let value=i;
  for(let k=0;k<8;k++)value=value&1?0xedb88320^(value>>>1):value>>>1;
  return value;
});
function pngChunk(type,data){
  const header=new Uint8Array(8),end=new Uint8Array(4);
  new DataView(header.buffer).setUint32(0,data.length);
  header.set(new TextEncoder().encode(type),4);
  let crc=0xffffffff;
  for(let i=4;i<header.length;i++)crc=crcTable[(crc^header[i])&255]^(crc>>>8);
  for(const byte of data)crc=crcTable[(crc^byte)&255]^(crc>>>8);
  new DataView(end.buffer).setUint32(0,(crc^0xffffffff)>>>0);
  return [header,data,end];
}
async function renderPng(blocks,W){
  const height=blocks.reduce((sum,block)=>sum+block.height,0)+24;
  const bytes=new Uint8Array(13),header=new DataView(bytes.buffer);
  header.setUint32(0,W);header.setUint32(4,height);bytes[8]=8;bytes[9]=2;
  const chunks=[new Uint8Array([137,80,78,71,13,10,26,10]),...pngChunk('IHDR',bytes)];
  const stream=new CompressionStream('deflate'),writer=stream.writable.getWriter();
  const drain=(async()=>{
    const reader=stream.readable.getReader();
    for(;;){const {value,done}=await reader.read();if(done)break;chunks.push(...pngChunk('IDAT',value))}
  })();
  const canvas=document.createElement('canvas');canvas.width=W;
  try{
    for(const block of [...blocks,{height:24,paint:()=>{}}]){
      for(let top=0;top<block.height;top+=64){
        canvas.height=Math.min(64,block.height-top);
        const ctx=canvas.getContext('2d',{willReadFrequently:true});
        ctx.fillStyle='white';ctx.fillRect(0,0,W,canvas.height);ctx.translate(0,-top);block.paint(ctx);
        const rgba=ctx.getImageData(0,0,W,canvas.height).data,rgb=new Uint8Array((W*3+1)*canvas.height);
        let j=0;
        for(let y=0,i=0;y<canvas.height;y++){rgb[j++]=0;for(let x=0;x<W;x++,i+=4){rgb[j++]=rgba[i];rgb[j++]=rgba[i+1];rgb[j++]=rgba[i+2]}}
        await writer.write(rgb);
      }
    }
    await writer.close();await drain;
  }catch(error){await writer.abort(error).catch(()=>{});await drain.catch(()=>{});throw error}
  chunks.push(...pngChunk('IEND',new Uint8Array()));
  return new Blob(chunks,{type:'image/png'});
}
window.Session8AssignmentEvidence={openDatabase,read,write,openImage,suffix,renderPng};
})();
