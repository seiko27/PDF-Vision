// Suppression réelle du texte dans le flux de contenu PDF (et non un simple cache posé par-dessus)
'use strict';
const lat=b=>{let s='';for(let i=0;i<b.length;i+=32768)s+=String.fromCharCode.apply(null,b.subarray(i,i+32768));return s};
const unlat=s=>{const b=new Uint8Array(s.length);for(let i=0;i<s.length;i++)b[i]=s.charCodeAt(i);return b};
// Repère les opérateurs d'affichage de texte (Tj, TJ, ', ") et leurs opérandes
function scanShows(s){
  const out=[],WS=/[\0\t\n\f\r ]/,DL=/[\0\t\n\f\r ()<>[\]{}\/%]/;let i=0,ops=[],first=-1,arr=null;const n=s.length;
  const push=v=>{if(arr)arr.push(v);else ops.push(v)};
  while(i<n){
    const c=s[i];
    if(WS.test(c)){i++;continue}
    if(c==='%'){while(i<n&&s[i]!=='\n'&&s[i]!=='\r')i++;continue}
    if(first<0)first=i;
    if(c==='('){
      let d=1,r='';i++;
      while(i<n){let q=s[i++];
        if(q==='\\'){q=s[i++];if(/[0-7]/.test(q)){let o=q;while(o.length<3&&/[0-7]/.test(s[i]||''))o+=s[i++];r+=String.fromCharCode(parseInt(o,8)&255)}
          else if(q==='\r'){if(s[i]==='\n')i++}else if(q!=='\n')r+=({n:'\n',r:'\r',t:'\t',b:'\b',f:'\f'})[q]||q}
        else if(q==='('){d++;r+=q}else if(q===')'){if(!--d)break;r+=q}
        else if(q==='\r'){if(s[i]==='\n')i++;r+='\n'}else r+=q}
      push({s:r});continue;
    }
    if(c==='<'&&s[i+1]!=='<'){const e=s.indexOf('>',i);if(e<0)throw new Error('hex');let h=s.slice(i+1,e).replace(/[^0-9a-f]/gi,'');if(h.length%2)h+='0';push({s:h.replace(/../g,x=>String.fromCharCode(parseInt(x,16)))});i=e+1;continue}
    if((c==='<'&&s[i+1]==='<')||(c==='>'&&s[i+1]==='>')){i+=2;continue}
    if(c==='['){arr=[];i++;continue}
    if(c===']'){ops.push({a:arr||[]});arr=null;i++;continue}
    if(c==='/'){i++;while(i<n&&!DL.test(s[i]))i++;push({name:1});continue}
    if(/[{}>)]/.test(c)){i++;continue}
    const b=i;while(i<n&&!DL.test(s[i]))i++;const w=s.slice(b,i);
    if(/^[+\-.\d]/.test(w)){push({n:parseFloat(w)||0});continue}
    if(w==='true'||w==='false'||w==='null'){push({});continue}
    if(w==='BI'){const m=/[\0\t\n\f\r ]ID[\0\t\n\f\r ]/g;m.lastIndex=i;if(!m.exec(s))throw new Error('BI');const e=/[\0\t\n\f\r ]EI(?=[\0\t\n\f\r ]|$)/g;e.lastIndex=m.lastIndex;let z;
      while((z=e.exec(s))&&/[^\t\n\f\r\x20-\x7e]/.test(s.substr(e.lastIndex,12)));if(!z)throw new Error('EI');i=e.lastIndex}
    else if(w==='Tj'||w==='TJ'||w==="'"||w==='"'){const v=ops[ops.length-1]||{};out.push({a:first,b:i,op:w,items:w==='TJ'?v.a||[]:[v],pre:ops.slice(0,-1).map(o=>o.n)})}
    ops=[];first=-1;arr=null;
  }
  return out;
}
const mul=(a,b)=>pdfjsLib.Util.transform(a,b);
/* Retire de la page pdf-lib les glyphes des lignes converties de st[i]. pdf.js fournit la position exacte de chaque glyphe ;
   au moindre désaccord entre les deux analyses on abandonne, et le cache visuel habituel reste en place. */
async function removeText(doc,pg,i){
  const p=st[i],L=p.done.map(k=>({k,l:p.lines&&p.lines[k],hit:0})).filter(r=>r.l),none=new Set();if(!L.length)return none;
  try{
    const page=await pageOf(i),ol=await page.getOperatorList({annotationMode:0}),O=pdfjsLib.OPS,shows=[];
    const font=k=>new Promise(r=>page.commonObjs.get(k,r));
    let depth=0,m=p.vt,g={fs:0,tc:0,tw:0,th:1,rise:0,lead:0,f:null},tm=[1,0,0,1,0,0],lm=tm;const S=[];
    const setF=async a=>{g.f=await font(a[0]);g.fs=a[1]};
    for(let k=0;k<ol.fnArray.length;k++){
      const f=ol.fnArray[k],a=ol.argsArray[k];
      if(f===O.paintFormXObjectBegin||f===O.beginAnnotation){depth++;continue}
      if(f===O.paintFormXObjectEnd||f===O.endAnnotation){depth--;continue}
      if(depth)continue;
      if(f===O.save)S.push([m,{...g}]);else if(f===O.restore){const z=S.pop();if(z){m=z[0];g=z[1]}}
      else if(f===O.transform)m=mul(m,a);
      else if(f===O.beginText)tm=lm=[1,0,0,1,0,0];
      else if(f===O.setTextMatrix)tm=lm=Array.isArray(a[0])||ArrayBuffer.isView(a[0])?[...a[0]]:[...a];
      else if(f===O.moveText)tm=lm=mul(lm,[1,0,0,1,a[0],a[1]]);
      else if(f===O.setLeadingMoveText){g.lead=-a[1];tm=lm=mul(lm,[1,0,0,1,a[0],a[1]])}
      else if(f===O.nextLine)tm=lm=mul(lm,[1,0,0,1,0,-g.lead]);
      else if(f===O.setLeading)g.lead=a[0];
      else if(f===O.setCharSpacing)g.tc=a[0];else if(f===O.setWordSpacing)g.tw=a[0];else if(f===O.setHScale)g.th=a[0]/100;else if(f===O.setTextRise)g.rise=a[0];
      else if(f===O.setFont)await setF(a);
      else if(f===O.setGState){for(const[q,v]of a[0])if(q==='Font')await setF(v)}
      else if(f===O.showText){
        if(!g.f||g.f.vertical||!g.fs)return none;
        const fm=(g.f.fontMatrix||[.001])[0],T=mul(m,tm),R=[];let x=0;
        for(const c of a[0]){
          if(typeof c==='number'){x-=c/1000*g.fs*g.th;continue}
          if(!c)return none;const X=T[0]*x+T[2]*g.rise+T[4],Y=T[1]*x+T[3]*g.rise+T[5],w=c.width*fm*g.fs+g.tc+(c.isSpace?g.tw:0),r=L.find(q=>inLine(q.l,X,Y));
          if(r)r.hit++;R.push(r?-w/g.fs*1000:null);x+=w*g.th;
        }
        tm=mul(tm,[1,0,0,1,x,0]);shows.push(R);
      }
    }
    if(!L.some(r=>r.hit))return none;
    const C=doc.context,ct=C.lookup(pg.node.get(PDFLib.PDFName.of('Contents'))),list=ct instanceof PDFLib.PDFArray?ct.asArray().map(r=>C.lookup(r)):[ct];
    const s=list.map(q=>lat(PDFLib.decodePDFRawStream(q).decode())).join('\n'),src=scanShows(s);
    if(src.length!==shows.length)return none;
    let out='',at=0;
    for(let k=0;k<src.length;k++){
      const R=shows[k],q=src[k];if(!R.some(v=>v!==null))continue;
      const bytes=q.items.reduce((t,v)=>t+(v.s||'').length,0),bpg=bytes/R.length;if(bpg!==1&&bpg!==2)return none;
      let j=0,hex='',t='';const flush=()=>{if(hex){t+='<'+hex+'>';hex=''}};
      for(const v of q.items){
        if(v.n!=null){flush();t+=' '+v.n+' ';continue}
        for(let b=0;b<(v.s||'').length;b+=bpg){const r=R[j++];if(r===null)for(let z=0;z<bpg;z++)hex+=v.s.charCodeAt(b+z).toString(16).padStart(2,'0');else{flush();t+=' '+r.toFixed(3)+' '}}
      }
      flush();const pre=q.op==="'"?'T* ':q.op==='"'?q.pre[0]+' Tw '+q.pre[1]+' Tc T* ':'';
      out+=s.slice(at,q.a)+pre+'['+t+'] TJ';at=q.b;
    }
    pg.node.set(PDFLib.PDFName.of('Contents'),C.register(C.flateStream(unlat(out+s.slice(at)))));
    return new Set(L.filter(r=>r.hit).map(r=>r.k));
  }catch(e){console.warn('Suppression du texte impossible, cache conservé',e);return none}
}
