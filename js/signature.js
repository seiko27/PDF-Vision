// Signature visible : dessinée (vectorielle), tapée ou importée ; mémorisation facultative ; pose sur une ou toutes les pages
'use strict';
let pendingSign=null,strokes=[],curStroke=null,sigMode='draw',sigImg=null;
const pad2=$('#signpad'),SK='pdfvision.signatures';
// Trait à épaisseur variable converti en contour rempli : net à toute échelle, à l'écran comme dans le PDF
function strokeOutline(S,base){
  const f=v=>v.toFixed(2),dot=(p,r)=>'M'+f(p.x-r)+' '+f(p.y)+'A'+f(r)+' '+f(r)+' 0 1 0 '+f(p.x+r)+' '+f(p.y)+'A'+f(r)+' '+f(r)+' 0 1 0 '+f(p.x-r)+' '+f(p.y)+'Z';
  const P=[];S.forEach((p,j)=>{ // lissage des positions
    const a=S[j-1]||p,b=S[j+1]||p,q={x:(a.x+2*p.x+b.x)/4,y:(a.y+2*p.y+b.y)/4,t:p.t,pr:p.pr},z=P[P.length-1];if(!z||Math.hypot(q.x-z.x,q.y-z.y)>.8)P.push(q)});
  if(P.length<2)return dot(S[0],base*.75);
  let r=base*.6;const R=P.map((p,j)=>{const a=P[j-1];if(p.pr!=null)r=r*.6+.4*base*(.3+p.pr);else if(a){const v=Math.hypot(p.x-a.x,p.y-a.y)/Math.max(1,p.t-a.t);r=r*.75+.25*base*Math.max(.35,1/(1+.75*v))}return r});
  const A=[],B=[];let out='';
  P.forEach((p,j)=>{
    const a=P[j-1]||p,b=P[j+1]||p,l=Math.hypot(b.x-a.x,b.y-a.y)||1,nx=-(b.y-a.y)/l*R[j],ny=(b.x-a.x)/l*R[j];A.push([p.x+nx,p.y+ny]);B.push([p.x-nx,p.y-ny]);
    if(j&&j<P.length-1){const c=((p.x-a.x)*(b.x-p.x)+(p.y-a.y)*(b.y-p.y))/((Math.hypot(p.x-a.x,p.y-a.y)*Math.hypot(b.x-p.x,b.y-p.y))||1);if(c<.6)out+=dot(p,R[j])}
  });
  return'M'+[...A,...B.reverse()].map(q=>f(q[0])+' '+f(q[1])).join('L')+'Z'+dot(P[0],R[0])+dot(P[P.length-1],R[R.length-1])+out;
}
function drawPad(){
  const r=pad2.getBoundingClientRect(),k=devicePixelRatio||1;pad2.width=r.width*k;pad2.height=r.height*k;const x=pad2.getContext('2d');x.scale(k,k);
  x.strokeStyle='#cbd5e1';x.setLineDash([4,4]);x.beginPath();x.moveTo(16,r.height*.75);x.lineTo(r.width-16,r.height*.75);x.stroke();
  x.fillStyle=$('#signcolor').value;for(const s of[...strokes,...(curStroke?[curStroke]:[])])x.fill(new Path2D(strokeOutline(s,+$('#signw').value)));
}
const padPt=e=>{const r=pad2.getBoundingClientRect();return{x:e.clientX-r.left,y:e.clientY-r.top,t:e.timeStamp,pr:e.pointerType==='pen'&&e.pressure>0?e.pressure:null}};
pad2.onpointerdown=e=>{pad2.setPointerCapture(e.pointerId);curStroke=[padPt(e)];drawPad();e.preventDefault()};
pad2.onpointermove=e=>{if(!curStroke)return;for(const c of e.getCoalescedEvents&&e.getCoalescedEvents().length?e.getCoalescedEvents():[e])curStroke.push(padPt(c));drawPad();e.preventDefault()};
pad2.onpointerup=pad2.onpointercancel=()=>{if(curStroke)strokes.push(curStroke);curStroke=null;drawPad()};
function trim(c){ // recadre au plus près de l'encre
  const w=c.width,h=c.height,d=c.getContext('2d').getImageData(0,0,w,h).data;let a=w,b=h,q=-1,z=-1;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(d[(y*w+x)*4+3]>12){if(x<a)a=x;if(x>q)q=x;if(y<b)b=y;if(y>z)z=y}
  if(q<0)return null;const o=document.createElement('canvas');o.width=q-a+1;o.height=z-b+1;o.getContext('2d').drawImage(c,-a,-b);return{src:o.toDataURL('image/png'),vw:o.width,vh:o.height};
}
function typed(){
  const t=$('#signtyped').value.trim();if(!t)return null;const c=document.createElement('canvas'),x=c.getContext('2d'),f='150px '+$('#signfont').value;x.font=f;
  c.width=Math.ceil(x.measureText(t).width)+160;c.height=380;const y=c.getContext('2d');y.font=f;y.fillStyle=$('#signcolor').value;y.fillText(t,80,230);return trim(c);
}
// Photo ou scan d'une signature : le papier devient transparent, même s'il est grisé ou inégalement éclairé
async function importSign(file){
  const b=await createImageBitmap(file),k=Math.min(1,1000/Math.max(b.width,b.height)),c=document.createElement('canvas');c.width=Math.round(b.width*k);c.height=Math.round(b.height*k);
  const x=c.getContext('2d');x.drawImage(b,0,0,c.width,c.height);const im=x.getImageData(0,0,c.width,c.height),d=im.data,W=c.width,H=c.height;let clear=0;
  for(let j=3;j<d.length;j+=4)if(d[j]<250)clear++;
  if(clear<W*H*.02){ // image opaque : fond local estimé par blocs
    const n=24,G=[],lum=j=>.3*d[j]+.59*d[j+1]+.11*d[j+2];
    for(let v=0;v<n;v++)for(let u=0;u<n;u++){const L=[];for(let y=Math.floor(v*H/n);y<(v+1)*H/n;y+=2)for(let q=Math.floor(u*W/n);q<(u+1)*W/n;q+=2)if(q<W&&y<H)L.push(lum((y*W+q)*4));L.sort((a,b)=>a-b);G.push(L.length?L[Math.floor(L.length*.85)]:255)}
    for(let y=0;y<H;y++)for(let q=0;q<W;q++){const j=(y*W+q)*4,bg=G[Math.min(n-1,Math.floor(y*n/H))*n+Math.min(n-1,Math.floor(q*n/W))],r=1-lum(j)/Math.max(40,bg);d[j+3]=Math.round(255*Math.max(0,Math.min(1,(r-.14)/.26)))}
    x.putImageData(im,0,0);
  }
  return trim(c);
}
function graphic(){
  if(sigMode==='type')return typed();if(sigMode==='img')return sigImg;if(!strokes.length)return null;
  const w=+$('#signw').value,all=strokes.flat(),m=w*1.4,x=Math.min(...all.map(p=>p.x))-m,y=Math.min(...all.map(p=>p.y))-m;
  return{d:strokes.map(s=>strokeOutline(s.map(p=>({...p,x:p.x-x,y:p.y-y})),w)).join(''),vw:Math.max(...all.map(p=>p.x))+m-x,vh:Math.max(...all.map(p=>p.y))+m-y,color:$('#signcolor').value};
}
// Signature = tracé (ou image) + mentions, dans un seul objet redimensionnable
function composeSign(g,cap,color){
  const gh=g?Math.min(90,280*g.vh/g.vw):0,gw=g?gh*g.vw/g.vh:0;let y=gh+(g?4:0);
  const L=cap.map(c=>{y+=c.size*1.25;return{...c,y:+(y-c.size*.25).toFixed(2)}}),vw=Math.max(gw,...L.map(l=>meas({font:'helv',size:l.size,bold:l.bold},l.s)),20),o={t:'sig',vw,vh:Math.max(y,10),cap:L,stroke:color};
  if(g&&g.src)Object.assign(o,{src:g.src,ir:[0,0,gw,gh]});
  if(g&&g.d){const k=gw/g.vw;o.d=g.d.replace(/([MLA])([^MLAZ]*)/g,(_,c,a)=>{const v=a.trim().split(/\s+/).map(Number);if(c==='A')return'A'+n2(v[0]*k)+' '+n2(v[1]*k)+' 0 1 0 '+n2(v[5]*k)+' '+n2(v[6]*k);return c+v.map(q=>n2(q*k)).join(' ')})}
  return o;
}
function stored(){try{return JSON.parse(localStorage.getItem(SK))||[]}catch(e){return[]}}
function store(a){try{localStorage.setItem(SK,JSON.stringify(a.slice(0,6)));return true}catch(e){return false}}
let reuse=null;
function showStored(){
  const B=$('#signsaved'),a=stored();B.innerHTML='';B.hidden=!a.length;
  a.forEach((g,j)=>{
    const d=document.createElement('div');d.className='sv'+(reuse===j?' on':'');d.innerHTML='<button type="button" title="Utiliser cette signature">'+svgOf({t:'sig',vw:g.vw,vh:g.vh,d:g.d,src:g.src,ir:[0,0,g.vw,g.vh],stroke:g.color||'#172554'})+'</button><button type="button" class="x" title="Oublier cette signature">✕</button>';
    const[u,x]=d.querySelectorAll('button');u.onclick=()=>{reuse=reuse===j?null:j;showStored()};x.onclick=()=>{store(a.filter((_,q)=>q!==j));reuse=null;showStored()};B.append(d);
  });
}
function sigTab(m){
  sigMode=m;document.querySelectorAll('[data-sm]').forEach(b=>b.classList.toggle('on',b.dataset.sm===m));document.querySelectorAll('[data-sp]').forEach(b=>{b.hidden=b.dataset.sp!==m});
  if(m==='draw')drawPad();if(m==='type'){if(!$('#signtyped').value)$('#signtyped').value=$('#signname').value;typedPreview()}
}
function typedPreview(){const e=$('#typedview');e.textContent=$('#signtyped').value||'Votre nom';e.style.fontFamily=$('#signfont').value;e.style.color=$('#signcolor').value}
function openSign(){
  if(!st.length){msg('Ouvrez un PDF avant de signer');return}
  const t=new Date();$('#signdate').value=[t.getFullYear(),String(t.getMonth()+1).padStart(2,'0'),String(t.getDate()).padStart(2,'0')].join('-');
  $('#signerr').textContent='';strokes=[];sigImg=null;reuse=null;$('#signpreview').innerHTML='';$('#signdialog').showModal();showStored();sigTab(sigMode);
}
function submitSign(e){
  e.preventDefault();const err=t=>{$('#signerr').textContent=t},name=$('#signname').value.trim(),date=$('#signdate').value,co=$('#signcompany').value.trim(),color=$('#signcolor').value,with_=$('#signcap').checked,saved=reuse!=null?stored()[reuse]:null,g=saved||graphic();
  if(with_&&(!name||!date))return err('Le nom et la date sont obligatoires pour afficher les mentions.');
  if(!g&&!with_)return err('Dessinez, tapez ou importez une signature.');
  const cap=with_?[{s:name,size:13,bold:true},...(co?[{s:co,size:10}]:[]),{s:'Signé le '+new Date(date+'T00:00:00').toLocaleDateString('fr-FR'),size:10}]:[];
  if(g&&!saved&&$('#signkeep').checked&&!store([g,...stored()]))msg('Signature trop volumineuse pour être mémorisée');
  pendingSign={o:composeSign(g,cap,saved&&saved.color||color),all:$('#signall').checked};$('#signdialog').close();setTool('sign');
  msg(pendingSign.all?'Cliquez à l\'endroit voulu : la signature sera posée sur toutes les pages':'Cliquez sur la page pour placer la signature');
}
function placeSignature(i,a){
  const{o,all}=pendingSign,p=st[i],w=Math.min(all?110:200,p.W*.6,p.H*.5*o.vw/o.vh),h=w*o.vh/o.vw,cl=(v,m)=>Math.max(0,Math.min(v,m)),fx=a.x/p.W,fy=a.y/p.H;let first=null;snap();
  st.forEach((q,j)=>{if(!all&&j!==i)return;const ob={...o,id:uid++,x:cl(fx*q.W-w/2,q.W-w),y:cl(fy*q.H-h/2,q.H-h),w,h};q.objs.push(ob);if(j===i)first=ob});
  pendingSign=null;setTool('sel');sel={i,ids:[first.id]};live.forEach(refresh);props();msg('Signature posée. « Sceller » protège ensuite le document contre toute modification');
}
