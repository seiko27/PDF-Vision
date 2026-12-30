// Moteur d'édition : rendu, détection des éléments, conversion du texte existant en objets modifiables
'use strict';
const FONTS=[{k:'helv',n:'Helvetica / Arial',css:'Helvetica,Arial,sans-serif'},{k:'times',n:'Times',css:'"Times New Roman",Times,serif'},{k:'cour',n:'Courier',css:'"Courier New",Courier,monospace'}];
const fcss=k=>(FONTS.find(f=>f.k===k)||FONTS[0]).css;
const eb=o=>!!o.bold,ei=o=>!!o.italic;
const fstr=o=>(ei(o)?'italic ':'')+(eb(o)?'700 ':'')+o.size+'px '+fcss(o.font);
function fillFonts(){const v=$('#font').value;$('#font').innerHTML=FONTS.map(f=>'<option value="'+f.k+'">'+f.n+'</option>').join('');if(v)$('#font').value=v}fillFonts();
// Dessine la page SANS les lignes déjà converties : le texte d'origine est réellement retiré du rendu (le fond reste intact)
async function paintCanvas(i,page){
  const p=st[i],e=el(i),tok=p.tok=(p.tok||0)+1;page=page||await pageOf(i);const k=renderScale(p);
  const vp=page.getViewport({scale:k}),cv=document.createElement('canvas');cv.width=vp.width;cv.height=vp.height;
  const cx=cv.getContext('2d'),rs=p.lines?p.done.map(n=>({n,l:p.lines[n],hit:0})).filter(r=>r.l):[];
  const evs=[];tracer(cx,k,{skip:new Set((p.eg||[]).flatMap(g=>g.idx)),ev:evs,rs});
  if(p.task)p.task.cancel();
  const task=p.task=page.render({canvasContext:cx,viewport:vp,annotationMode:pdfjsLib.AnnotationMode.ENABLE_FORMS});
  try{await task.promise}catch(err){if(err&&err.name==='RenderingCancelledException')return false;throw err}
  finally{if(p.task===task)p.task=null}
  if(p.tok!==tok||st[i]!==p||el(i)!==e)return false; // un rendu plus récent a pris le relais
  if(!p.ev)p.ev=evs;
  const old=e.querySelector('canvas');if(old){old.replaceWith(cv);old.width=0}else inner(i).prepend(cv);
  for(const r of rs){
    const c=r.l.cov;if(!c||p.masks.some(m=>m.k===r.n))continue;
    if(r.hit){
      const X=Math.max(0,Math.round(c.x*k)),Y=Math.max(0,Math.round(c.y*k)),W=Math.max(1,Math.min(cv.width-X,Math.round(c.w*k))),Hh=Math.max(1,Math.min(cv.height-Y,Math.round(c.h*k)));
      const t=document.createElement('canvas');t.width=W;t.height=Hh;t.getContext('2d').drawImage(cv,X,Y,W,Hh,0,0,W,Hh);
      p.masks.push({x:X/k,y:Y/k,w:W/k,h:Hh/k,src:t.toDataURL('image/png'),exp:true,k:r.n});
    }else p.masks.push({...patch(i,c.x,c.y,c.w,c.h),k:r.n});
  }
  for(const g of p.eg||[]){
    if(p.masks.some(m=>m.k==='e'+g.id))continue;const c=g.r;
    const X=Math.max(0,Math.round(c.x*k)),Y=Math.max(0,Math.round(c.y*k)),W=Math.max(1,Math.min(cv.width-X,Math.round(c.w*k))),Hh=Math.max(1,Math.min(cv.height-Y,Math.round(c.h*k)));
    const t=document.createElement('canvas');t.width=W;t.height=Hh;t.getContext('2d').drawImage(cv,X,Y,W,Hh,0,0,W,Hh);
    p.masks.push({x:X/k,y:Y/k,w:W/k,h:Hh/k,src:t.toDataURL('image/png'),exp:true,k:'e'+g.id});
  }
  return true;
}
// Intercepte les dessins du rendu pdf.js : liste des éléments (images, formes) avec leur cadre, et possibilité d'en sauter certains
function tracer(cx,k,opt){
  let bb=null,n=0;const O={};
  for(const nm of['beginPath','moveTo','lineTo','rect','bezierCurveTo','quadraticCurveTo','arc','ellipse','fill','stroke','fillRect','strokeRect','drawImage','fillText'])O[nm]=cx[nm].bind(cx);
  const T=(x,y)=>{const m=cx.getTransform();return[(m.a*x+m.c*y+m.e)/k,(m.b*x+m.d*y+m.f)/k]};
  const add=(x,y)=>{const[p,q]=T(x,y);bb=bb?[Math.min(bb[0],p),Math.min(bb[1],q),Math.max(bb[2],p),Math.max(bb[3],q)]:[p,q,p,q]};
  const box4=(x,y,w,h)=>{let b=null;for(const[u,v]of[[x,y],[x+w,y],[x,y+h],[x+w,y+h]]){const[p,q]=T(u,v);b=b?[Math.min(b[0],p),Math.min(b[1],q),Math.max(b[2],p),Math.max(b[3],q)]:[p,q,p,q]}return b};
  const keep=b=>{const id=n++;if(opt.ev)opt.ev[id]={x:b[0],y:b[1],w:b[2]-b[0],h:b[3]-b[1]};return !(opt.skip&&opt.skip.has(id))&&!(opt.only&&!opt.only.has(id))};
  cx.beginPath=()=>{bb=null;return O.beginPath()};
  cx.moveTo=(x,y)=>{add(x,y);return O.moveTo(x,y)};
  cx.lineTo=(x,y)=>{add(x,y);return O.lineTo(x,y)};
  cx.rect=(x,y,w,h)=>{add(x,y);add(x+w,y+h);add(x+w,y);add(x,y+h);return O.rect(x,y,w,h)};
  cx.bezierCurveTo=(a,b,c,d,x,y)=>{add(a,b);add(c,d);add(x,y);return O.bezierCurveTo(a,b,c,d,x,y)};
  cx.quadraticCurveTo=(a,b,x,y)=>{add(a,b);add(x,y);return O.quadraticCurveTo(a,b,x,y)};
  cx.arc=(x,y,r,...a)=>{add(x-r,y-r);add(x+r,y+r);return O.arc(x,y,r,...a)};
  cx.ellipse=(x,y,rx,ry,...a)=>{add(x-rx,y-ry);add(x+rx,y+ry);return O.ellipse(x,y,rx,ry,...a)};
  const paint=nm=>(...a)=>{const p2=typeof Path2D!=='undefined'&&a[0] instanceof Path2D;if(p2||!bb)return O[nm](...a);return keep(bb)?O[nm](...a):undefined};
  cx.fill=paint('fill');cx.stroke=paint('stroke');
  cx.fillRect=(x,y,w,h)=>keep(box4(x,y,w,h))?O.fillRect(x,y,w,h):undefined;
  cx.strokeRect=(x,y,w,h)=>keep(box4(x,y,w,h))?O.strokeRect(x,y,w,h):undefined;
  cx.drawImage=(img,...a)=>{const d=a.length>=8?a.slice(4,8):a.length===4?a:[a[0],a[1],img.width,img.height];return keep(box4(d[0],d[1],d[2],d[3]))?O.drawImage(img,...a):undefined};
  cx.fillText=(t,x,y,...a)=>{
    if(opt.only)return;
    if(opt.rs&&opt.rs.length){
      const m=cx.getTransform(),dx=(m.a*x+m.c*y+m.e)/k,dy=(m.b*x+m.d*y+m.f)/k;
      for(const r of opt.rs){const l=r.l;if(inLine(l,dx,dy)){r.hit++;return}}
    }
    return O.fillText(t,x,y,...a);
  };
}
async function isoRender(i,idx){
  const page=await pageOf(i),k=Math.min(Math.max(zoom*(devicePixelRatio||1),2),4),vp=page.getViewport({scale:k}),cv=document.createElement('canvas');
  cv.width=vp.width;cv.height=vp.height;const cx=cv.getContext('2d');tracer(cx,k,{only:new Set(idx)});
  await page.render({canvasContext:cx,viewport:vp,annotationMode:pdfjsLib.AnnotationMode.ENABLE_FORMS}).promise;return{cv,k};
}
function evOk(i){const p=st[i],A=p.W*p.H,gone=new Set(p.eg.flatMap(g=>g.idx));return n=>{const e=p.ev[n];return !!e&&!gone.has(n)&&(e.w>0||e.h>0)&&e.w*e.h<=.85*A}}
function eltGroup(i,a){
  const p=st[i];if(!p.ev)return[];const ok=evOk(i);let n=-1;
  for(let m=p.ev.length-1;m>=0;m--){if(!ok(m))continue;const e=p.ev[m];if(a.x>=e.x-1&&a.x<=e.x+e.w+1&&a.y>=e.y-1&&a.y<=e.y+e.h+1){n=m;break}}
  if(n<0)return[];const e=p.ev[n],out=[];
  for(let m=Math.max(0,n-3);m<=Math.min(p.ev.length-1,n+3);m++){if(!ok(m))continue;const f=p.ev[m];if(Math.abs(f.x-e.x)<1&&Math.abs(f.y-e.y)<1&&Math.abs(f.w-e.w)<1&&Math.abs(f.h-e.h)<1)out.push(m)}
  return out;
}
function evsIn(i,q){const p=st[i];if(!p.ev)return[];const ok=evOk(i),o=[];p.ev.forEach((e,n)=>{if(ok(n)&&e.x>=q.x-1&&e.y>=q.y-1&&e.x+e.w<=q.x+q.w+1&&e.y+e.h<=q.y+q.h+1)o.push(n)});return o}
function hoverElt(ev,i){
  const o=ovl(i);if(!o)return;let h=o.querySelector('.hl');const g=eltGroup(i,pt(ev,i));
  if(!g.length){if(h)h.remove();return}
  const b=g.map(n=>st[i].ev[n]),x0=Math.min(...b.map(e=>e.x)),y0=Math.min(...b.map(e=>e.y)),x1=Math.max(...b.map(e=>e.x+e.w)),y1=Math.max(...b.map(e=>e.y+e.h));
  if(!h){h=document.createElement('div');h.className='hl';o.append(h)}
  Object.assign(h.style,{left:x0*zoom+'px',top:y0*zoom+'px',width:(x1-x0)*zoom+'px',height:(y1-y0)*zoom+'px'});
}
// Détache des éléments : rendu isolé (fond transparent) -> objet déplaçable ; la page est redessinée sans eux
async function grab(i,idx){
  const p=st[i];idx=idx.filter(n=>p.ev[n]&&!p.eg.some(g=>g.idx.includes(n)));if(!idx.length)return;
  let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;
  idx.forEach(n=>{const e=p.ev[n];x0=Math.min(x0,e.x);y0=Math.min(y0,e.y);x1=Math.max(x1,e.x+e.w);y1=Math.max(y1,e.y+e.h)});
  x0=Math.max(0,x0-2);y0=Math.max(0,y0-2);x1=Math.min(p.W,x1+2);y1=Math.min(p.H,y1+2);
  const r={x:x0,y:y0,w:x1-x0,h:y1-y0};if(r.w<1||r.h<1)return;
  msg('Extraction…');const{cv,k}=await isoRender(i,idx);
  const X=Math.max(0,Math.round(r.x*k)),Y=Math.max(0,Math.round(r.y*k)),W=Math.max(1,Math.min(cv.width-X,Math.round(r.w*k))),Hh=Math.max(1,Math.min(cv.height-Y,Math.round(r.h*k)));
  const t=document.createElement('canvas');t.width=W;t.height=Hh;t.getContext('2d').drawImage(cv,X,Y,W,Hh,0,0,W,Hh);
  snap();p.eg.push({id:uid++,idx,r});
  const ob={id:uid++,t:'img',x:r.x,y:r.y,w:r.w,h:r.h,src:t.toDataURL('image/png')};p.objs.push(ob);
  await repaint(i);sel={i,ids:[ob.id]};refresh(i);props();msg('');
}
async function repaint(i){if(el(i).querySelector('canvas'))await paintCanvas(i)}
function fdet(nm,css){
  const mono=/mono|courier|consol|typewriter/i.test(nm)||(!nm&&css==='monospace');
  const serif=!/sans/i.test(nm)&&(/times|serif|georgia|garamond|minion|palatino|cambria|roman|book/i.test(nm)||(!nm&&css==='serif'));
  return{font:mono?'cour':serif?'times':'helv',bold:/bold|black|heavy|semibold|demi/i.test(nm),italic:/italic|oblique/i.test(nm)};
}
const sameF=(a,b)=>a.pk===b.pk&&a.font===b.font&&a.bold===b.bold&&a.italic===b.italic;
function group(tc,H,page){
  const L=[],vt=page.getViewport({scale:1}).transform;
  for(const it of tc.items){
    if(!it.str)continue;const t=pdfjsLib.Util.transform(vt,it.transform),size=Math.hypot(t[2],t[3]);
    if(!size||Math.abs(t[1])>.05*size)continue;
    let fo=null;try{if(page.commonObjs.has(it.fontName))fo=page.commonObjs.get(it.fontName)}catch(e){}
    const f=fdet(fo?fo.name||'':'',(tc.styles[it.fontName]||{}).fontFamily);f.pk=regFont(fo,f);
    const x=t[4],yb=t[5],w=it.width,l=L[L.length-1];
    if(l&&Math.abs(l.yb-yb)<l.size*.3&&Math.abs(l.size-size)<.5&&sameF(l.f,f)&&x>=l.x1-l.size*.5&&x-l.x1<l.size*2){
      l.s+=((x-l.x1>l.size*.15&&!/\s$/.test(l.s)&&!/^\s/.test(it.str))?' ':'')+it.str;l.x1=x+w;
    }else L.push({s:it.str,x,x0:x,x1:x+w,yb,size,f});
  }
  return L.filter(l=>l.s.trim());
}
function mkBlocks(Ls){
  const B=[];
  for(const l of Ls){
    const b=B[B.length-1];
    if(b&&sameF(b.f,l.f)&&Math.abs(l.x-b.x)<l.size*.6&&Math.abs(l.size-b.size)<b.size*.15&&l.yb-b.yl>b.size*.9&&l.yb-b.yl<b.size*1.9){
      b.lines.push(l.s);b.ow.push(l.x1-l.x0);b.yl=l.yb;b.x1=Math.max(b.x1,l.x1);b.x=Math.min(b.x,l.x);
    }else B.push({x:l.x,x1:l.x1,y0:l.yb,yl:l.yb,size:l.size,lines:[l.s],ow:[l.x1-l.x0],f:l.f});
  }
  return B.map(b=>{const n=b.lines.length,lh=n>1?Math.max(1,(b.yl-b.y0)/((n-1)*b.size)):1.2,bo=b.size*(lh/2+.3465);
    return{x:b.x,top:b.y0-bo,w:b.x1-b.x,h:n*lh*b.size,size:b.size,lh,lines:b.lines,ow:b.ow,f:b.f,y0:b.y0,yl:b.yl}});
}
function box(c,x,y,w,h){const d=document.createElement('div');d.className=c;Object.assign(d.style,{left:x*zoom+'px',top:y*zoom+'px',width:w*zoom+'px',height:h*zoom+'px'});return d}
const isSel=(i,id)=>!!sel&&sel.i===i&&sel.ids.includes(id);
function mark(){document.querySelectorAll('.obj').forEach(x=>x.classList.toggle('sel',isSel(+x.dataset.p,+x.dataset.id)))}
function refresh(i){
  const p=st[i],o=p&&el(i)&&el(i).querySelector('.ov');if(!o)return;o.innerHTML='';
  p.masks.forEach(m=>{if(m.exp)return;const d=box('mask',m.x,m.y,m.w,m.h);d.style.background=m.src?'url('+m.src+') 0 0/100% 100%':(m.c||'#fff');o.append(d)});
  drawForms(i,o);drawHits(i,o);
  p.objs.forEach(ob=>{const d=mk(i,ob);o.append(d);if(ob.t==='text')fixBase(i,d,ob)});
  hideSpans(i);
}
function rgbAt(i,x,y){
  const cv=el(i).querySelector('canvas'),k=cv.width/st[i].W;
  return[...cv.getContext('2d').getImageData(Math.max(0,Math.round(x*k)),Math.max(0,Math.round(y*k)),1,1).data].slice(0,3);
}
const hx=c=>'#'+c.map(v=>v.toString(16).padStart(2,'0')).join('');
const pad=b=>({x:b.x-2,y:b.top-b.size*.2,w:b.w+4,h:b.h+b.size*.4});
// Zone à masquer = encre réelle du bloc (on s'arrête au premier vide), pour ne jamais couper les lignes voisines
function inkRect(i,b){
  const cv=el(i).querySelector('canvas'),k=cv.width/st[i].W,cx=cv.getContext('2d'),s=b.size;
  const X=Math.max(2,Math.round((b.x-1.5)*k)),W=Math.max(1,Math.min(cv.width-X-3,Math.round((b.w+3)*k)));
  const Ya=Math.max(0,Math.floor((b.y0-.98*s)*k)),Hh=Math.min(cv.height,Math.ceil((b.yl+.32*s)*k))-Ya;
  if(Hh<2)return pad(b);
  const N=W+4,d=cx.getImageData(X-2,Ya,N,Hh).data,ink=[];
  for(let r=0;r<Hh;r++){
    const o=r*N*4;let has=false;
    for(let c=2;c<N-2&&!has;c++){
      const t=(c-1)/(N-3),p=o+c*4;let df=0;
      for(let q=0;q<3;q++)df+=Math.abs(d[p+q]-(d[o+q]*(1-t)+d[o+(N-1)*4+q]*t));
      if(df>90)has=true;
    }
    ink.push(has);
  }
  const tol=Math.max(2,Math.round(.1*s*k)),r0=Math.min(Hh-1,Math.max(0,Math.round(b.y0*k)-Ya)),r1=Math.min(Hh-1,Math.max(0,Math.round(b.yl*k)-Ya));
  let top=r0,bot=r1,g=0;
  for(let r=r0;r>=0;r--){if(ink[r]){top=r;g=0}else if(++g>tol)break}
  g=0;for(let r=r1;r<Hh;r++){if(ink[r]){bot=r;g=0}else if(++g>tol)break}
  return{x:b.x-1.5,y:(Ya+top-1)/k,w:b.w+3,h:(bot-top+3)/k};
}
function patch(i,x,y,w,h){
  const cv=el(i).querySelector('canvas'),k=cv.width/st[i].W,cx=cv.getContext('2d');
  const X=Math.max(2,Math.round(x*k)),Y=Math.max(0,Math.round(y*k)),W=Math.max(1,Math.min(cv.width-X-2,Math.round(w*k))),Hh=Math.max(1,Math.min(cv.height-Y,Math.round(h*k)));
  const o=document.createElement('canvas');o.width=W;o.height=Hh;const oc=o.getContext('2d'),im=oc.createImageData(W,Hh);
  const L=cx.getImageData(X-2,Y,1,Hh).data,R=cx.getImageData(X+W+1,Y,1,Hh).data;
  for(let r=0;r<Hh;r++)for(let c=0;c<W;c++){const t=W>1?c/(W-1):0,p=(r*W+c)*4;for(let q=0;q<3;q++)im.data[p+q]=L[r*4+q]*(1-t)+R[r*4+q]*t;im.data[p+3]=255}
  oc.putImageData(im,0,0);return{x:X/k,y:Y/k,w:W/k,h:Hh/k,src:o.toDataURL('image/png')};
}
function regFont(fo,f){
  if(!fo||!fo.data||!fo.loadedName)return null;
  const k='p_'+fo.loadedName;if(FONTS.some(x=>x.k===k))return k;
  let fk=null;try{fk=fontkit.create(fo.data)}catch(e){}
  if(!fk)return null;
  FONTS.push({k,n:(fo.name||k).replace(/^[A-Z]{6}\+/,'')+' (PDF)',css:'"'+fo.loadedName+'",'+fcss(f.font),bytes:fo.data,fk,pdf:true});fillFonts();return k;
}
function ink(i,b,bg){
  const cv=el(i).querySelector('canvas'),k=cv.width/st[i].W,x=Math.max(0,Math.floor(b.x*k)),y=Math.max(0,Math.floor(b.top*k));
  const w=Math.max(1,Math.min(cv.width-x,Math.ceil(b.w*k))),h=Math.max(1,Math.min(cv.height-y,Math.ceil(b.h*k)));
  const d=cv.getContext('2d').getImageData(x,y,w,h).data;let best=0,c=[0,0,0];
  for(let j=0;j<d.length;j+=4){const q=Math.abs(d[j]-bg[0])+Math.abs(d[j+1]-bg[1])+Math.abs(d[j+2]-bg[2]);if(q>best){best=q;c=[d[j],d[j+1],d[j+2]]}}
  return best<80?'#000000':hx(c);
}
function meas(o,t){const c=meas.c||(meas.c=document.createElement('canvas').getContext('2d'));c.font=fstr(o);return c.measureText(t).width}
function fit(o){
  if(!o.ow)return 0;let s=0,n=0;
  o.text.split('\n').forEach((t,j)=>{if(o.ow[j]==null||t.length<2)return;s+=(o.ow[j]-meas(o,t))/t.length;n++});
  const v=n?s/n:0;return Math.abs(v)>o.size*.25?0:v;
}
function blockToObj(i,b){
  const p=st[i],bg=rgbAt(i,b.x-3,b.y0-b.size*.3);
  const F=FONTS.find(x=>x.k===b.f.pk),ok=F&&F.fk&&[...b.lines.join('')].every(c=>c===' '||F.fk.hasGlyphForCodePoint(c.codePointAt(0)));
  const ob={id:uid++,t:'text',x:b.x,y:b.top,text:b.lines.join('\n'),size:Math.round(b.size*10)/10,lh:b.lh,color:ink(i,b,bg),font:ok?b.f.pk:b.f.font,fb:{font:b.f.font,bold:b.f.bold,italic:b.f.italic},bold:b.f.bold,italic:b.f.italic,ow:b.ow,ls:0};
  ob.ls=fit(ob);p.objs.push(ob);return ob;
}
function convertLines(i,idxs){
  const p=st[i],ls=idxs.filter(k=>!p.done.includes(k)).sort((a,b)=>p.lines[a].yb-p.lines[b].yb||p.lines[a].x-p.lines[b].x);
  if(!ls.length)return[];
  ls.forEach(k=>{const l=p.lines[k];l.cov=inkRect(i,{x:l.x0,w:l.x1-l.x0,size:l.size,y0:l.yb,yl:l.yb})});
  const bl=mkBlocks(ls.map(k=>p.lines[k]));ls.forEach(k=>p.done.push(k));
  return bl.map(b=>blockToObj(i,b));
}
function startEdit(i,ob){const d=ovl(i).querySelector('[data-id="'+ob.id+'"]');if(d)edit(d,i,ob)}
async function editSel(){
  const q=selLines();if(!q||!q.idx.length){msg('Sélectionnez du texte en glissant dessus');return null}
  snap();const os=convertLines(q.i,q.idx);getSelection().removeAllRanges();
  if(!os.length){undo.pop();return null}
  await repaint(q.i);sel={i:q.i,ids:os.map(o=>o.id)};refresh(q.i);props();return os;
}
async function eraseSel(){
  const q=selLines();if(!q||!q.idx.length)return;snap();const os=convertLines(q.i,q.idx);getSelection().removeAllRanges();
  const ids=os.map(o=>o.id);st[q.i].objs=st[q.i].objs.filter(o=>!ids.includes(o.id));await repaint(q.i);refresh(q.i);
}
async function editAt(i,ev){
  const a=pt(ev,i),p=st[i];let best=-1,bd=1e9;
  p.lines.forEach((l,k)=>{
    if(p.done.includes(k)||a.x<l.x0-3||a.x>l.x1+3||a.y<l.yb-l.size*.9||a.y>l.yb+l.size*.35)return;
    const d=Math.abs(a.y-(l.yb-l.size*.3));if(d<bd){bd=d;best=k}
  });
  if(best<0)return;if(!el(i).querySelector('canvas'))return;snap();const os=convertLines(i,[best]);getSelection().removeAllRanges();
  if(!os.length){undo.pop();return}
  await repaint(i);sel={i,ids:os.map(o=>o.id)};refresh(i);props();startEdit(i,os[0]);
}
function edit(d,i,ob){
  d.contentEditable='plaintext-only';if(d.contentEditable!=='plaintext-only')d.contentEditable='true';
  d.focus();const r=document.createRange();r.selectNodeContents(d);r.collapse(false);const s=getSelection();s.removeAllRanges();s.addRange(r);
  d.onblur=()=>{
    d.contentEditable='false';const t=d.innerText.replace(/\n$/,'');
    if(t!==ob.text){snap();ob.text=t}
    if(!t.trim()){st[i].objs=st[i].objs.filter(o=>o!==ob);if(sel)sel.ids=sel.ids.filter(x=>x!==ob.id)}
    refresh(i);
  };
}
function bandDrag(o,i,ev,done){
  const a=pt(ev,i),b=box('band',a.x,a.y,0,0);o.append(b);
  const mv=e=>{const c=pt(e,i);Object.assign(b.style,{left:Math.min(a.x,c.x)*zoom+'px',top:Math.min(a.y,c.y)*zoom+'px',width:Math.abs(c.x-a.x)*zoom+'px',height:Math.abs(c.y-a.y)*zoom+'px'})};
  const up=e=>{
    removeEventListener('pointermove',mv);removeEventListener('pointerup',up);
    const c=pt(e,i),r=b.getBoundingClientRect();b.remove();
    done({x:Math.min(a.x,c.x),y:Math.min(a.y,c.y),w:Math.abs(c.x-a.x),h:Math.abs(c.y-a.y),r});
  };
  addEventListener('pointermove',mv);addEventListener('pointerup',up);
}
function pageDown(ev,i){
  if(tool!=='sel')return;const t=ev.target,e=el(i);
  if(!(t===e||t===inner(i)||t.tagName==='CANVAS'||t.classList.contains('tl'))||!ovl(i))return;
  ev.preventDefault();getSelection().removeAllRanges();$('#fl').hidden=true;
  if(!ev.shiftKey){sel=null;mark()}
  bandDrag(ovl(i),i,ev,q=>{
    if(q.w<4&&q.h<4)return;
    const ids=[...ovl(i).querySelectorAll('.obj')].filter(x=>{const t=x.getBoundingClientRect();return t.left<q.r.right&&t.right>q.r.left&&t.top<q.r.bottom&&t.bottom>q.r.top}).map(x=>+x.dataset.id);
    if(ids.length){sel={i,ids:[...new Set([...(sel&&sel.i===i?sel.ids:[]),...ids])]};mark();props()}
  });
}
function ovDown(ev,i){
  const o=ev.currentTarget;
  if(tool==='elt'){
    ev.preventDefault();const h=o.querySelector('.hl');if(h)h.remove();
    bandDrag(o,i,ev,async q=>{
      const idx=(q.w<3&&q.h<3)?eltGroup(i,{x:q.x,y:q.y}):evsIn(i,q);
      if(!idx.length){msg('Aucun élément détecté ici');return}
      setTool('sel');await grab(i,idx);
    });
    return;
  }
  if(tool==='text'){
    ev.preventDefault();const a=pt(ev,i),size=+$('#size').value||14;snap();
    const ob={id:uid++,t:'text',x:a.x,y:a.y-size*.6,text:'',size,lh:1.2,color:$('#color').value,font:$('#font').value,bold:$('#bold').classList.contains('on'),italic:$('#ital').classList.contains('on'),ls:0};
    st[i].objs.push(ob);sel={i,ids:[ob.id]};refresh(i);setTool('sel');startEdit(i,ob);return;
  }
  if(tool==='sign'&&pendingSign){ev.preventDefault();placeSignature(i,pt(ev,i));return}
  if(tool==='ink'){inkDraw(o,i,ev);return}
  if(tool==='shape'||tool==='red'){shapeDraw(o,i,ev);return}
  if(tool==='cap'){
    ev.preventDefault();
    bandDrag(o,i,ev,q=>{
      const{x,y,w,h}=q;if(w<4||h<4)return;
      const cv=el(i).querySelector('canvas'),k=cv.width/st[i].W,t=document.createElement('canvas');
      t.width=Math.round(w*k);t.height=Math.round(h*k);t.getContext('2d').drawImage(cv,x*k,y*k,w*k,h*k,0,0,t.width,t.height);
      snap();st[i].masks.push(patch(i,x,y,w,h));
      const ob={id:uid++,t:'img',x,y,w,h,src:t.toDataURL('image/png')};st[i].objs.push(ob);sel={i,ids:[ob.id]};setTool('sel');refresh(i);
    });
  }
}
function props(){
  const c=curs();$('#dup').disabled=!c.length;if(c[0]&&c[0].stroke)$('#color').value=c[0].stroke;if(c[0])$('#opac').value=Math.round((c[0].op==null?1:c[0].op)*100);const o=c.find(x=>x.t==='text');if(!o)return;
  $('#size').value=Math.round(o.size*10)/10;$('#color').value=o.color;$('#font').value=o.font;
  $('#bold').classList.toggle('on',!!o.bold);$('#ital').classList.toggle('on',!!o.italic);
}
function setProp(k,v){
  const ts=curs().filter(o=>o.t==='text'||k==='op'||(k==='color'&&o.stroke));if(!ts.length)return false;
  snap();ts.forEach(o=>{o[k==='color'&&o.t!=='text'?'stroke':k]=v;if(['font','size','bold','italic'].includes(k)&&o.ow)o.ls=fit(o)});refresh(sel.i);return true;
}
function delSel(){if(!sel)return;const i=sel.i,ids=sel.ids;if(!ids.length)return;snap();st[i].objs=st[i].objs.filter(x=>!ids.includes(x.id));sel=null;refresh(i);props()}
function dupSel(){
  const gs=curs();if(!gs.length)return;snap();const i=sel.i,n=gs.map(g=>({...g,id:uid++,x:g.x+10,y:g.y+10}));
  st[i].objs.push(...n);sel={i,ids:n.map(x=>x.id)};refresh(i);
}
function nudge(dx,dy){
  const gs=curs();if(!gs.length)return;if(Date.now()-lastNudge>600)snap();lastNudge=Date.now();
  gs.forEach(g=>{g.x+=dx;g.y+=dy});refresh(sel.i);
}
function curPage(){const h=innerHeight/2;for(let i=0;i<st.length;i++){const r=el(i).getBoundingClientRect();if(r.bottom>h)return i}return 0}
function addImage(file){
  if(!file||!st.length)return;const fr=new FileReader();
  fr.onload=()=>{const im=new Image();im.onload=()=>{
    const c=document.createElement('canvas');c.width=im.width;c.height=im.height;c.getContext('2d').drawImage(im,0,0);
    const i=curPage(),w=Math.min(220,im.width),h=w*im.height/im.width;snap();
    const ob={id:uid++,t:'img',x:40,y:Math.max(0,Math.min(st[i].H-h-10,topOf(i)+40)),w,h,src:/jpe?g/i.test(file.type)?c.toDataURL('image/jpeg',.92):c.toDataURL('image/png')};
    st[i].objs.push(ob);setTool('sel');sel={i,ids:[ob.id]};refresh(i);props();
  };im.src=fr.result};fr.readAsDataURL(file);
}
async function addFont(file){
  if(!file)return;const b=new Uint8Array(await file.arrayBuffer()),k='c'+FONTS.length,n=file.name.replace(/\.\w+$/,'');
  try{const ff=new FontFace('cf'+k,b.slice().buffer);await ff.load();document.fonts.add(ff)}catch(e){msg('Police illisible');return}
  let fk=null;try{fk=fontkit.create(b)}catch(e){}
  FONTS.push({k,n,css:'"cf'+k+'",sans-serif',bytes:b,fk});fillFonts();$('#font').value=k;setProp('font',k);msg('Police ajoutée : '+n);
}
function flUpdate(){
  const fl=$('#fl'),q=tool==='sel'?selLines():null;
  if(!q||!q.idx.length){fl.hidden=true;return}
  const r=getSelection().getRangeAt(0).getBoundingClientRect();fl.hidden=false;
  fl.style.left=Math.max(6,Math.min(innerWidth-fl.offsetWidth-6,r.left))+'px';fl.style.top=Math.max(6,r.top-46)+'px';
}
