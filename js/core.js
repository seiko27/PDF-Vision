// État de l'application, chargement des documents, affichage des pages, zoom et historique
'use strict';
const $=s=>document.querySelector(s),IN=$('#in'),DOC=$('#doc');
pdfjsLib.GlobalWorkerOptions.workerSrc='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
// Moteur PDF dans un thread séparé, démarré dès l'ouverture de l'application et partagé par tous les documents
const engine=new pdfjsLib.PDFWorker({name:'pdf-vision'});
// docs : PDF sources (docs[0] = document ouvert, les suivants = fichiers fusionnés). st : pages affichées, dans l'ordre.
let docs=[],fname='document.pdf',zoom=1.3,tool='sel',sel=null,st=[],undo=[],redo=[],uid=1,lastNudge=0,dirty=false;
const live=new Set(),MAX_LIVE=12;
const el=i=>IN.children[i],inner=i=>el(i).firstElementChild,ovl=i=>el(i).querySelector('.ov'),msg=t=>{$('#msg').textContent=t};
const pageOf=i=>docs[st[i].d].pdf.getPage(st[i].n+1);
const esc=s=>String(s).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const renderScale=p=>Math.min(zoom*(devicePixelRatio||1),4,Math.sqrt(16e6/(p.W*p.H)));
// Appartenance d'un glyphe (position de son origine) à une ligne : même règle à l'écran et à l'export
const inLine=(l,x,y)=>x>=l.x0-.1*l.size&&x<=l.x1-.1*l.size&&y>=l.yb-.8*l.size&&y<=l.yb+.35*l.size;

function askPassword(wrong){
  return new Promise(res=>{
    const d=$('#pwdialog');$('#pwmsg').textContent=wrong?'Mot de passe incorrect, réessayez.':'Ce PDF est protégé par un mot de passe.';$('#pw').value='';let v=null;
    $('#pwform').onsubmit=e=>{e.preventDefault();v=$('#pw').value;d.close()};d.onclose=()=>{$('#pw').value='';res(v)};d.showModal();
  });
}
async function loadDoc(bytes,name){
  const task=pdfjsLib.getDocument({worker:engine,data:bytes.slice(),fontExtraProperties:true,cMapUrl:'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/cmaps/',cMapPacked:true});
  let cancelled=false;
  task.onPassword=async(update,reason)=>{const v=await askPassword(reason===2);if(v===null){cancelled=true;task.destroy()}else update(v)};
  let pdf;try{pdf=await task.promise}catch(e){throw new Error(cancelled?'Ouverture annulée':'PDF illisible')}
  return{pdf,bytes,name,forms:{}};
}
async function pagesOf(d){
  const pdf=docs[d].pdf,out=[];
  for(let a=1;a<=pdf.numPages;a+=64){
    const lot=await Promise.all(Array.from({length:Math.min(64,pdf.numPages-a+1)},(_,k)=>pdf.getPage(a+k)));
    lot.forEach((pg,k)=>{const v=pg.getViewport({scale:1});out.push({d,n:a+k-1,base:pg.rotate,rot:0,W:v.width,H:v.height,vt:v.transform,objs:[],masks:[],done:[],eg:[],lines:null})});
  }
  return out;
}
let opening=0;
async function openFile(file){
  if(!file)return;if(dirty&&!confirm('Les modifications non enregistrées seront perdues. Continuer ?'))return;
  const tk=++opening;msg('Chargement…');
  try{
    const doc=await loadDoc(new Uint8Array(await file.arrayBuffer()),file.name);if(tk!==opening){doc.pdf.destroy();return}
    docs.forEach(d=>d.pdf.destroy());docs=[doc];fname=file.name;
    st=[];sel=null;live.clear();IN.innerHTML='';const pages=await pagesOf(0);if(tk!==opening)return;st=pages;
    undo=[];redo=[];sel=null;dirty=false;FONTS.splice(0,FONTS.length,...FONTS.filter(f=>!f.pdf));fillFonts();clearSearch();
    build();DOC.scrollTop=0;fitWidth(true);
    doc.signed=findSignatures(doc.bytes).length;
    msg(doc.signed?'Document déjà signé : toute modification invalidera sa signature':st.length+' page(s)');
  }catch(e){if(tk===opening)msg(e.message||'PDF illisible')}
}

// --- Affichage : seules les pages proches de l'écran sont rendues, les plus éloignées sont libérées ---
const io=new IntersectionObserver(es=>{
  for(const x of es){const e=x.target;e.near=x.isIntersecting;if(x.isIntersecting&&!e.dataset.r){e.dataset.r=1;renderPage(+e.dataset.i).catch(err=>{console.error(err);delete e.dataset.r})}}
  if(live.size>MAX_LIVE){
    const c=curPage();
    [...live].filter(i=>el(i)&&!el(i).near&&!(sel&&sel.i===i)&&!el(i).contains(document.activeElement)).sort((a,b)=>Math.abs(b-c)-Math.abs(a-c)).slice(0,live.size-MAX_LIVE).forEach(unload);
  }
},{root:DOC,rootMargin:'700px'});
function unload(i){
  const e=el(i),p=st[i];if(p.task)p.task.cancel();p.tok=(p.tok||0)+1;
  const c=e.querySelector('canvas');if(c)c.width=0;inner(i).textContent='';delete e.dataset.r;live.delete(i);
}
const swapped=p=>p.rot%180!==0;
function layout(i){
  const p=st[i],e=el(i),n=inner(i),w=p.W*zoom,h=p.H*zoom;
  e.style.width=(swapped(p)?h:w)+'px';e.style.height=(swapped(p)?w:h)+'px';e.style.setProperty('--scale-factor',zoom);
  n.style.width=w+'px';n.style.height=h+'px';
  n.style.transform={0:'',90:'translate('+h+'px,0) rotate(90deg)',180:'translate('+w+'px,'+h+'px) rotate(180deg)',270:'translate(0,'+w+'px) rotate(270deg)'}[p.rot];
}
function build(){
  io.disconnect();live.clear();st.forEach(p=>{if(p.task)p.task.cancel();p.tok=(p.tok||0)+1});IN.innerHTML='';
  st.forEach((p,i)=>{
    const e=document.createElement('div');e.className='page';e.dataset.i=i;e.innerHTML='<div class="pg"></div>';
    e.onpointerdown=ev=>pageDown(ev,i);e.onpointermove=ev=>{if(tool==='elt')hoverElt(ev,i)};
    e.onpointerleave=()=>{const h=e.querySelector('.hl');if(h)h.remove()};
    e.ondblclick=ev=>{if(tool==='sel'&&ev.target.closest('.tl')&&ev.target.tagName==='SPAN')editAt(i,ev)};
    IN.appendChild(e);layout(i);
  });
  [...IN.children].forEach(e=>io.observe(e));buildThumbs();showPos();
}
async function renderPage(i){
  const p=st[i],e=el(i),page=await pageOf(i),ok=()=>st[i]===p&&el(i)===e&&e.dataset.r;
  if(!ok())return;live.add(i);
  if(!await paintCanvas(i,page)||!ok())return;
  const[tc,an]=await Promise.all([page.getTextContent(),p.fa||page.getAnnotations()]);if(!ok())return;
  if(!p.lines)p.lines=group(tc,p.H,page);
  if(!p.fa)p.fa=an.filter(a=>a.subtype==='Widget'&&!a.hidden);
  if(ovl(i)){refresh(i);return}
  const tl=document.createElement('div');tl.className='tl';
  const ov=document.createElement('div');ov.className='ov';ov.onpointerdown=ev=>ovDown(ev,i);
  inner(i).append(tl,ov);
  try{await pdfjsLib.renderTextLayer({textContentSource:tc,container:tl,viewport:page.getViewport({scale:zoom}),textDivs:[]}).promise}catch(err){console.warn(err)}
  if(ok())refresh(i);
}

// --- Géométrie : écran -> repère de la page (points PDF, origine en haut à gauche, avant rotation utilisateur) ---
function toLocal(i,cx,cy){
  const p=st[i],r=el(i).getBoundingClientRect(),u=(cx-r.left)/zoom,v=(cy-r.top)/zoom;
  return p.rot===90?{x:v,y:p.H-u}:p.rot===180?{x:p.W-u,y:p.H-v}:p.rot===270?{x:p.W-v,y:u}:{x:u,y:v};
}
const pt=(ev,i)=>toLocal(i,ev.clientX,ev.clientY);
function localRect(i,r){const a=toLocal(i,r.left,r.top),b=toLocal(i,r.right,r.bottom);return{x0:Math.min(a.x,b.x),x1:Math.max(a.x,b.x),y0:Math.min(a.y,b.y),y1:Math.max(a.y,b.y)}}
function topOf(i){const r=el(i).getBoundingClientRect(),d=DOC.getBoundingClientRect(),a=toLocal(i,r.left+1,Math.max(r.top,d.top));return st[i].rot?0:Math.max(0,a.y)}

// --- Zoom : mise à l'échelle immédiate, puis nouveau rendu net une fois le geste terminé ---
let zt=0;
function setZoom(z,cx,cy){
  if(!st.length)return;z=Math.max(.25,Math.min(5,z));if(Math.abs(z-zoom)<.001)return;
  const d=DOC.getBoundingClientRect();if(cx==null){cx=d.left+DOC.clientWidth/2;cy=d.top+DOC.clientHeight/2}
  let i=st.findIndex((_,k)=>el(k).getBoundingClientRect().bottom>=cy);if(i<0)i=st.length-1;
  const r=el(i).getBoundingClientRect(),fx=(cx-r.left)/r.width,fy=(cy-r.top)/r.height;
  zoom=z;st.forEach((_,k)=>layout(k));live.forEach(refresh);
  const q=el(i).getBoundingClientRect();DOC.scrollLeft+=q.left+fx*q.width-cx;DOC.scrollTop+=q.top+fy*q.height-cy;
  $('#zv').textContent=Math.round(zoom*100)+' %';clearTimeout(zt);
  zt=setTimeout(()=>live.forEach(k=>{if(el(k)&&el(k).querySelector('canvas'))paintCanvas(k).catch(console.error)}),180);
}
function fitWidth(limit){if(!st.length)return;const p=st[curPage()],w=(DOC.clientWidth-36)/(swapped(p)?p.H:p.W);setZoom(limit?Math.min(w,1.5):w);$('#zv').textContent=Math.round(zoom*100)+' %'}
function goPage(i){i=Math.max(0,Math.min(st.length-1,i));if(el(i))DOC.scrollTop+=el(i).getBoundingClientRect().top-DOC.getBoundingClientRect().top-8}
function showPos(){
  const i=st.length?curPage():-1;$('#pn').value=i+1;$('#pc').textContent='/ '+st.length;
  document.querySelectorAll('.th').forEach((t,k)=>t.classList.toggle('cur',k===i));
}

// --- Historique : copies légères, les images sont partagées et non dupliquées ---
const clone=()=>st.map(p=>({p,rot:p.rot,objs:p.objs.map(o=>({...o})),masks:p.masks.slice(),done:p.done.slice(),eg:p.eg.slice()}));
function snap(){undo.push(clone());if(undo.length>60)undo.shift();redo=[];dirty=true}
async function restore(s){
  const key=p=>p.done.join()+'|'+p.eg.map(g=>g.id).join();
  const same=s.length===st.length&&s.every((q,i)=>q.p===st[i]&&q.rot===st[i].rot),old=new Map(st.map(p=>[p,key(p)]));
  st=s.map(({p,...q})=>Object.assign(p,q));sel=null;dirty=true;
  if(!same)build();
  else for(let i=0;i<st.length;i++){if(old.get(st[i])!==key(st[i]))await repaint(i);refresh(i)}
  props();
}
async function doUndo(){if(undo.length){redo.push(clone());await restore(undo.pop())}}
async function doRedo(){if(redo.length){undo.push(clone());await restore(redo.pop())}}

async function saveFile(name,data,type){
  const blob=new Blob([data],{type:type||'application/pdf'}),dl=window.claude&&window.claude.use?await window.claude.use('downloads'):null;
  if(dl){await dl.save({filename:name,data:blob});return}
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000);
}
