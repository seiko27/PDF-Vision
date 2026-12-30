// Objets posés sur la page (texte, images, formes, signatures), sélection, annotations, formulaires et recherche
'use strict';
function setTool(t){tool=t;document.body.dataset.tool=t;document.querySelectorAll('[data-t]').forEach(b=>b.classList.toggle('on',b.dataset.t===t));$('#fl').hidden=true}
const n2=v=>+v.toFixed(2);
function shapeD(o){
  const w=n2(o.w),h=n2(o.h);
  if(o.k==='rect')return'M0 0L'+w+' 0L'+w+' '+h+'L0 '+h+'Z';
  if(o.k==='ellipse'){const a=n2(w/2),b=n2(h/2);return'M0 '+b+'A'+a+' '+b+' 0 1 0 '+w+' '+b+'A'+a+' '+b+' 0 1 0 0 '+b+'Z'}
  const x0=o.fx?w:0,y0=o.fy?h:0,x1=w-x0,y1=h-y0;let d='M'+x0+' '+y0+'L'+x1+' '+y1;
  if(o.k==='arrow'){const a=Math.atan2(y1-y0,x1-x0),L=6+3*o.sw;for(const s of[-.45,.45])d+='M'+n2(x1-L*Math.cos(a+s))+' '+n2(y1-L*Math.sin(a+s))+'L'+x1+' '+y1}
  return d;
}
const boxOf=o=>o.t==='shape'?{d:shapeD(o),vw:o.w,vh:o.h}:{d:o.d,vw:o.vw,vh:o.vh};
function svgOf(o){
  const b=boxOf(o),fill=o.fill===true||o.t==='sig';let s='<svg viewBox="0 0 '+b.vw+' '+b.vh+'" preserveAspectRatio="none">';
  if(b.d)s+='<path d="'+b.d+'" fill="'+(fill?o.stroke:'none')+'"'+(fill?'':' stroke="'+o.stroke+'" stroke-width="'+o.sw+'" stroke-linecap="round" stroke-linejoin="round"')+'/>';
  if(o.src)s+='<image href="'+o.src+'" x="'+o.ir[0]+'" y="'+o.ir[1]+'" width="'+o.ir[2]+'" height="'+o.ir[3]+'" preserveAspectRatio="none"/>';
  for(const l of o.cap||[])s+='<text x="0" y="'+l.y+'" font-family="Helvetica,Arial,sans-serif" font-size="'+l.size+'"'+(l.bold?' font-weight="700"':'')+' fill="'+o.stroke+'">'+esc(l.s)+'</text>';
  return s+'</svg>';
}
function mk(i,ob){
  const d=document.createElement('div');d.className='obj '+ob.t+(isSel(i,ob.id)?' sel':'');d.dataset.id=ob.id;d.dataset.p=i;
  d.style.left=ob.x*zoom+'px';d.style.top=ob.y*zoom+'px';if(ob.op!=null)d.style.opacity=ob.op;if(ob.blend)d.style.mixBlendMode='multiply';
  if(ob.t==='text'){
    d.textContent=ob.text;
    Object.assign(d.style,{fontSize:ob.size*zoom+'px',lineHeight:ob.lh,color:ob.color,fontWeight:eb(ob)?700:400,fontStyle:ei(ob)?'italic':'normal',fontFamily:fcss(ob.font),letterSpacing:(ob.ls||0)*zoom+'px'});
    d.ondblclick=()=>edit(d,i,ob);
  }else{
    d.style.width=ob.w*zoom+'px';d.style.height=ob.h*zoom+'px';
    if(ob.t==='img'){const im=new Image();im.src=ob.src;d.append(im)}else if(ob.t!=='red')d.innerHTML=svgOf(ob);
    const r=document.createElement('div');r.className='rh';r.onpointerdown=ev=>{if(tool!=='sel')return;select(i,ob,{});drag(ev,ob,true)};d.append(r);
  }
  d.onpointerdown=ev=>{if(tool!=='sel'||d.isContentEditable)return;select(i,ob,ev);if(ev.shiftKey){ev.stopPropagation();ev.preventDefault();return}drag(ev,ob,false)};
  return d;
}
function select(i,ob,ev){
  if(sel&&sel.i!==i)sel=null;
  if(ev.shiftKey){sel=sel||{i,ids:[]};const k=sel.ids.indexOf(ob.id);if(k<0)sel.ids.push(ob.id);else sel.ids.splice(k,1)}
  else if(!isSel(i,ob.id))sel={i,ids:[ob.id]};
  mark();props();
}
const curs=()=>sel&&st[sel.i]?st[sel.i].objs.filter(o=>sel.ids.includes(o.id)):[];
function drag(ev,ob,rs){
  ev.stopPropagation();ev.preventDefault();if(document.activeElement)document.activeElement.blur();
  const i=sel.i,p=st[i],a=pt(ev,i),ow=ob.w,oh=ob.h,gs=rs?[ob]:curs(),o=ovl(i),free=ob.t==='shape'||ob.t==='red';
  const els=gs.map(g=>o.querySelector('[data-id="'+g.id+'"]')),o0=gs.map(g=>[g.x,g.y]);let moved=false;
  const mv=e=>{
    const c=pt(e,i);let dx=c.x-a.x,dy=c.y-a.y;
    if(!moved){if(Math.hypot(dx,dy)*zoom<3)return;moved=true;snap()}
    if(rs){
      const d=els[0];ob.w=Math.max(6,ow+dx);ob.h=free&&!e.shiftKey?Math.max(4,oh+dy):ob.w*oh/ow;
      d.style.width=ob.w*zoom+'px';d.style.height=ob.h*zoom+'px';if(ob.t==='shape')d.querySelector('svg').outerHTML=svgOf(ob);
    }else{
      if(e.shiftKey){if(Math.abs(dx)>Math.abs(dy))dy=0;else dx=0}
      if(!e.altKey&&gs.length===1&&ob.w)for(const[s,t]of[[p.W/2,ob.w/2]])if(Math.abs(o0[0][0]+dx+t-s)*zoom<5)dx=s-t-o0[0][0]; // aimantation au centre
      gs.forEach((g,j)=>{g.x=o0[j][0]+dx;g.y=o0[j][1]+dy;els[j].style.left=g.x*zoom+'px';els[j].style.top=g.y*zoom+'px'});
    }
  };
  const up=()=>{removeEventListener('pointermove',mv);removeEventListener('pointerup',up);removeEventListener('pointercancel',up)};
  addEventListener('pointermove',mv);addEventListener('pointerup',up);addEventListener('pointercancel',up);
}
function hideSpans(i){
  const t=el(i).querySelector('.tl');if(!t)return;const ms=st[i].masks,dl=st[i].done.map(n=>st[i].lines[n]).filter(Boolean),sp=t.querySelectorAll('span');
  if(!ms.length&&!dl.length){if(t.dataset.h){sp.forEach(s=>{s.style.display=''});delete t.dataset.h}return}
  t.dataset.h=1;sp.forEach(s=>{s.style.display=''});
  // lecture de toutes les positions avant écriture : évite un recalcul de mise en page par mot
  const hide=[...sp].filter(s=>{const r=localRect(i,s.getBoundingClientRect()),x=(r.x0+r.x1)/2,y=(r.y0+r.y1)/2;
    return ms.some(m=>x>=m.x&&x<=m.x+m.w&&y>=m.y&&y<=m.y+m.h)||dl.some(l=>x>=l.x0-1&&x<=l.x1+1&&y>=l.yb-.8*l.size&&y<=l.yb+.35*l.size)});
  hide.forEach(s=>{s.style.display='none'});
}
function fixBase(i,d,ob){
  const s=document.createElement('span');s.style.cssText='display:inline-block;width:0;height:0';d.insertBefore(s,d.firstChild);
  const r=s.getBoundingClientRect(),dy=(toLocal(i,(r.left+r.right)/2,(r.top+r.bottom)/2).y-ob.y)*zoom;s.remove();
  const sh=ob.size*(ob.lh/2+.3465)*zoom-dy;if(Math.abs(sh)>.3)d.style.transform='translateY('+sh+'px)';
}

// --- Sélection de texte ---
function selLines(){
  const s=getSelection();if(!s.rangeCount||s.isCollapsed)return null;
  const rg=s.getRangeAt(0),n=rg.startContainer,h=n.nodeType===1?n:n.parentElement,pe=h&&h.closest('.page');
  if(!pe||!h.closest('.tl'))return null;
  const i=+pe.dataset.i,rs=[...rg.getClientRects()].filter(r=>r.width>.5||r.height>.5).map(r=>localRect(i,r)),idx=[],seg=[];
  (st[i].lines||[]).forEach((l,k)=>{
    if(st[i].done.includes(k))return;const lt=l.yb-l.size*.8,lb=l.yb+l.size*.25;
    const hit=rs.filter(r=>r.x1-r.x0>.4&&r.x0<l.x1-.5&&r.x1>l.x0+.5&&Math.min(r.y1,lb)-Math.max(r.y0,lt)>l.size*.3);
    if(hit.length){idx.push(k);seg.push({l,x0:Math.max(l.x0,Math.min(...hit.map(r=>r.x0))),x1:Math.min(l.x1,Math.max(...hit.map(r=>r.x1)))})}
  });
  return{i,idx,seg};
}
function markSel(kind){
  const q=selLines();if(!q||!q.seg.length)return;snap();const out=[];
  const R=q.seg.map(({l,x0,x1})=>kind==='under'?[x0,l.yb+l.size*.1,x1,l.yb+l.size*.16]:kind==='strike'?[x0,l.yb-l.size*.29,x1,l.yb-l.size*.23]:[x0,l.yb-l.size*.8,x1,l.yb+l.size*.24]);
  if(kind==='red')R.forEach(r=>out.push({id:uid++,t:'red',x:r[0]-1,y:r[1]-1,w:r[2]-r[0]+2,h:r[3]-r[1]+2}));
  else{
    const x=Math.min(...R.map(r=>r[0])),y=Math.min(...R.map(r=>r[1])),w=Math.max(...R.map(r=>r[2]))-x,h=Math.max(...R.map(r=>r[3]))-y;
    const d=R.map(r=>'M'+[[r[0],r[1]],[r[2],r[1]],[r[2],r[3]],[r[0],r[3]]].map(c=>n2(c[0]-x)+' '+n2(c[1]-y)).join('L')+'Z').join('');
    out.push({id:uid++,t:'vec',x,y,w,h,vw:w,vh:h,d,fill:true,stroke:kind==='hl'?'#ffe14d':'#d92d20',blend:kind==='hl'});
  }
  st[q.i].objs.push(...out);getSelection().removeAllRanges();$('#fl').hidden=true;refresh(q.i);
}

// --- Dessin libre et formes ---
function curveD(P){
  if(P.length<3)return'M'+P.map(p=>n2(p.x)+' '+n2(p.y)).join('L');
  let d='M'+n2(P[0].x)+' '+n2(P[0].y);
  for(let j=1;j<P.length-1;j++)d+='Q'+n2(P[j].x)+' '+n2(P[j].y)+' '+n2((P[j].x+P[j+1].x)/2)+' '+n2((P[j].y+P[j+1].y)/2);
  const z=P[P.length-1];return d+'L'+n2(z.x)+' '+n2(z.y);
}
function track(move,end){
  const up=e=>{removeEventListener('pointermove',move);removeEventListener('pointerup',up);removeEventListener('pointercancel',up);end(e)};
  addEventListener('pointermove',move);addEventListener('pointerup',up);addEventListener('pointercancel',up);
}
function inkDraw(o,i,ev){
  ev.preventDefault();const P=[pt(ev,i)],p=st[i],sw=+$('#sw').value||2,col=$('#color').value,op=+$('#opac').value/100;
  const live=box('obj',0,0,p.W,p.H);live.style.pointerEvents='none';live.style.opacity=op;o.append(live);
  const draw=()=>{live.innerHTML=svgOf({t:'vec',d:curveD(P),vw:p.W,vh:p.H,stroke:col,sw})};
  track(e=>{for(const c of e.getCoalescedEvents&&e.getCoalescedEvents().length?e.getCoalescedEvents():[e]){const a=pt(c,i),z=P[P.length-1];if(Math.hypot(a.x-z.x,a.y-z.y)*zoom>1.2)P.push(a)}draw()},()=>{
    live.remove();if(P.length<2)P.push({x:P[0].x+.1,y:P[0].y});
    const m=sw/2,x=Math.min(...P.map(a=>a.x))-m,y=Math.min(...P.map(a=>a.y))-m,w=Math.max(...P.map(a=>a.x))+m-x,h=Math.max(...P.map(a=>a.y))+m-y;
    snap();p.objs.push({id:uid++,t:'vec',x,y,w,h,vw:w,vh:h,d:curveD(P.map(a=>({x:a.x-x,y:a.y-y}))),stroke:col,sw,op});refresh(i);
  });
}
function shapeDraw(o,i,ev){
  ev.preventDefault();const a=pt(ev,i),p=st[i],red=tool==='red';
  const ob={id:uid++,t:red?'red':'shape',k:$('#shape').value,x:a.x,y:a.y,w:0,h:0,stroke:$('#color').value,sw:+$('#sw').value||2,op:red?1:+$('#opac').value/100};
  let d=null;
  track(e=>{
    const c=pt(e,i);let w=c.x-a.x,h=c.y-a.y;if(e.shiftKey&&!red){if(/line|arrow/.test(ob.k)){if(Math.abs(w)>Math.abs(h))h=0;else w=0}else h=Math.sign(h||1)*Math.abs(w)}
    Object.assign(ob,{x:Math.min(a.x,a.x+w),y:Math.min(a.y,a.y+h),w:Math.max(.5,Math.abs(w)),h:Math.max(.5,Math.abs(h)),fx:w<0,fy:h<0});
    const q=mk(i,ob);if(d)d.replaceWith(q);else o.append(q);d=q;
  },()=>{if(d)d.remove();if(Math.max(ob.w,ob.h)<4)return;snap();p.objs.push(ob);sel={i,ids:[ob.id]};if(!red)setTool('sel');refresh(i);props()});
}
function reorder(top){const g=curs();if(!g.length)return;snap();const p=st[sel.i],r=p.objs.filter(o=>!g.includes(o));p.objs=top?[...r,...g]:[...g,...r];refresh(sel.i)}

// --- Champs de formulaire ---
function drawForms(i,o){
  const p=st[i],dc=docs[p.d];
  for(const a of p.fa||[]){
    if(!['Tx','Btn','Ch'].includes(a.fieldType)||a.pushButton)continue;
    const A=pdfjsLib.Util.applyTransform(a.rect.slice(0,2),p.vt),B=pdfjsLib.Util.applyTransform(a.rect.slice(2),p.vt),x=Math.min(A[0],B[0]),y=Math.min(A[1],B[1]),w=Math.abs(A[0]-B[0]),h=Math.abs(A[1]-B[1]);
    const v=a.fieldName in dc.forms?dc.forms[a.fieldName]:a.fieldValue;let f;
    if(a.fieldType==='Btn'){f=document.createElement('input');f.type=a.radioButton?'radio':'checkbox';const on=a.radioButton?a.buttonValue:a.exportValue;f.checked=v===on;f.onchange=()=>put(f.checked?on:'Off')}
    else if(a.fieldType==='Ch'){f=document.createElement('select');f.multiple=!!a.multiSelect;const V=[].concat(v||[]);if(!a.multiSelect)f.append(new Option('',''));for(const q of a.options||[])f.append(new Option(q.displayValue,q.exportValue,false,V.includes(q.exportValue)));f.onchange=()=>put(a.multiSelect?[...f.selectedOptions].map(q=>q.value):f.value)}
    else{f=document.createElement(a.multiLine?'textarea':'input');if(!a.multiLine)f.type=a.password?'password':'text';f.value=v||'';if(a.maxLen)f.maxLength=a.maxLen;f.style.fontSize=Math.min(12,Math.max(5,h*.68))*zoom+'px';f.oninput=()=>put(f.value,true)}
    const put=(val,typing)=>{dc.forms[a.fieldName]=val;(dc.ftype=dc.ftype||{})[a.fieldName]=a;dirty=true;if(!typing)live.forEach(refresh)};
    f.className='ff';f.title=a.alternativeText||a.fieldName||'';f.disabled=!!a.readOnly||p.d!==0;
    Object.assign(f.style,{left:x*zoom+'px',top:y*zoom+'px',width:w*zoom+'px',height:h*zoom+'px'});o.append(f);
  }
}

// --- Recherche (sans tenir compte des accents ni de la casse) ---
let hits=[],hitN=-1,stk=0;
const fold=s=>[...s].map(c=>c.normalize('NFD')[0].toLowerCase()[0]).join('');
async function searchText(p){
  if(p.sl)return p.sl;const page=await docs[p.d].pdf.getPage(p.n+1);return p.sl=p.lines||group(await page.getTextContent(),p.H,page);
}
function clearSearch(){hits=[];hitN=-1;stk++;$('#sn').textContent=''}
async function search(q){
  clearSearch();const tk=stk;live.forEach(refresh);q=fold(q.trim());if(!q)return;
  const found=[];$('#sn').textContent='…';
  for(let i=0;i<st.length;i++){
    const L=await searchText(st[i]);if(tk!==stk)return;
    for(const l of L){const s=fold(l.s),o={size:l.size,font:l.f.font,bold:l.f.bold,italic:l.f.italic},tot=meas(o,l.s)||1,k=(l.x1-l.x0)/tot;let a=-1;
      while((a=s.indexOf(q,a+1))>=0)found.push({p:st[i],x:l.x0+k*meas(o,l.s.slice(0,a)),w:k*meas(o,l.s.substr(a,q.length)),y:l.yb-.8*l.size,h:l.size*1.05})}
  }
  hits=found;live.forEach(refresh);if(hits.length)goHit(1);else $('#sn').textContent='0 résultat';
}
function goHit(d){
  if(!hits.length)return;hitN=(hitN+d+hits.length)%hits.length;const h=hits[hitN],i=st.indexOf(h.p);if(i<0)return;
  $('#sn').textContent=(hitN+1)+' / '+hits.length;const r=el(i).getBoundingClientRect(),D=DOC.getBoundingClientRect();
  DOC.scrollTop+=r.top-D.top+(st[i].rot?0:h.y*zoom)-DOC.clientHeight/3;live.forEach(refresh);
}
function drawHits(i,o){hits.forEach((h,n)=>{if(h.p===st[i]){const b=box('hit'+(n===hitN?' cur':''),h.x,h.y,h.w,h.h);o.append(b)}})}
