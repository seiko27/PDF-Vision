// Panneau des pages : miniatures, réorganisation, fusion, numérotation et filigrane
'use strict';
const thIO=new IntersectionObserver(es=>es.forEach(x=>{if(x.isIntersecting&&!x.target.dataset.r){x.target.dataset.r=1;thumb(x.target).catch(console.error)}}),{root:$('#side'),rootMargin:'300px'});
async function thumb(t){
  const p=t.p,page=await docs[p.d].pdf.getPage(p.n+1),rotation=(p.base+p.rot)%360,v=page.getViewport({scale:1,rotation}),vp=page.getViewport({scale:Math.min(220/v.width,300/v.height),rotation});
  const c=document.createElement('canvas');c.width=vp.width;c.height=vp.height;await page.render({canvasContext:c.getContext('2d'),viewport:vp}).promise;t.querySelector('.tc').replaceChildren(c);
}
function buildThumbs(){
  thIO.disconnect();const T=$('#thumbs');T.innerHTML='';if($('#side').hidden)return;
  st.forEach((p,i)=>{
    const t=document.createElement('div');t.className='th';t.p=p;t.draggable=true;
    t.innerHTML='<div class="tc" style="aspect-ratio:'+(swapped(p)?p.H/p.W:p.W/p.H)+'"></div><div class="tb"><span>'+(i+1)+'</span><button data-a="up" title="Monter">↑</button><button data-a="down" title="Descendre">↓</button><button data-a="rot" title="Pivoter de 90°">⟳</button><button data-a="dup" title="Dupliquer">⧉</button><button data-a="del" title="Supprimer la page">✕</button></div>';
    t.onclick=e=>{const b=e.target.closest('button');if(b)pageAct(b.dataset.a,i);else goPage(i)};
    t.ondragstart=e=>{e.dataTransfer.setData('text/x-page',i);e.dataTransfer.effectAllowed='move'};
    t.ondragover=e=>{if([...e.dataTransfer.types].includes('text/x-page')){e.preventDefault();t.classList.add('drop')}};
    t.ondragleave=()=>t.classList.remove('drop');
    t.ondrop=e=>{const a=e.dataTransfer.getData('text/x-page');if(a==='')return;e.preventDefault();e.stopPropagation();movePage(+a,i)};
    T.append(t);thIO.observe(t);
  });
}
function rebuild(i){sel=null;const y=$('#side').scrollTop;build();$('#side').scrollTop=y;goPage(i)}
function movePage(a,b){if(a===b||b<0||b>=st.length)return;snap();st.splice(b,0,...st.splice(a,1));rebuild(b)}
function pageAct(a,i){
  if(a==='up')return movePage(i,i-1);if(a==='down')return movePage(i,i+1);
  if(a==='del'){if(st.length<2){msg('Un PDF doit garder au moins une page');return}snap();st.splice(i,1);return rebuild(Math.min(i,st.length-1))}
  if(a==='rot'){snap();st[i].rot=(st[i].rot+90)%360;return rebuild(i)}
  if(a==='dup'){
    const p=st[i];snap();st.splice(i+1,0,{...p,task:null,objs:p.objs.map(o=>({...o,id:uid++})),masks:p.masks.slice(),done:p.done.slice(),eg:p.eg.slice()});return rebuild(i+1);
  }
}
async function addDoc(bytes,name,at){
  const d=await loadDoc(bytes,name);docs.push(d);const ps=await pagesOf(docs.length-1);snap();st.splice(at,0,...ps);rebuild(at);return ps.length;
}
async function mergeFiles(files){
  if(!st.length)return;let n=0;
  for(const f of files)try{msg('Fusion…');n+=await addDoc(new Uint8Array(await f.arrayBuffer()),f.name,st.length)}catch(e){msg(f.name+' : '+e.message);return}
  if(n)msg(n+' page(s) ajoutée(s) à la fin');
}
async function blankPage(){
  if(!st.length)return;const i=curPage(),p=st[i],d=await PDFLib.PDFDocument.create();d.addPage(swapped(p)?[p.H,p.W]:[p.W,p.H]);await addDoc(await d.save(),'page blanche',i+1);
}
function numberPages(fmt,pos){
  snap();const c=$('#color').value;
  st.forEach((p,i)=>{
    const o={id:uid++,t:'text',text:fmt.replace('{n}',i+1).replace('{t}',st.length),size:10,lh:1.2,color:c,font:'helv',bold:false,italic:false,ls:0},w=meas(o,o.text);
    // position voulue dans la page telle qu'elle est affichée ; le texte suit l'orientation d'origine de la page
    o.x=pos==='left'?36:pos==='right'?p.W-36-w:(p.W-w)/2;o.y=p.H-34;p.objs.push(o);
  });
  live.forEach(refresh);msg('Pages numérotées');
}
function watermark(text,op){
  const c=document.createElement('canvas'),x=c.getContext('2d'),f='bold 160px Helvetica,Arial,sans-serif';x.font=f;const w=x.measureText(text).width,a=Math.PI/4;
  c.width=Math.ceil((w+160)*Math.SQRT1_2);c.height=c.width;const y=c.getContext('2d');y.translate(c.width/2,c.height/2);y.rotate(-a);y.font=f;y.textAlign='center';y.textBaseline='middle';y.fillStyle=$('#color').value;y.fillText(text,0,0);
  const src=c.toDataURL('image/png');snap();
  st.forEach(p=>{const s=Math.min(p.W,p.H)*.8;p.objs.push({id:uid++,t:'img',x:(p.W-s)/2,y:(p.H-s)/2,w:s,h:s,src,op})});
  live.forEach(refresh);msg('Filigrane ajouté sur toutes les pages');
}
