// Écriture du PDF : pages, texte, dessins, formulaires, caviardage et nettoyage du fichier
'use strict';
const WIN=/^[\x20-\x7E\xA0-\xFF€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ]*$/;
const N=s=>PDFLib.PDFName.of(s);
function textPng(t,o){ // texte hors du jeu de caractères PDF standard : dessiné en haute définition plutôt que remplacé par des « ? »
  const k=4,c=document.createElement('canvas'),x=c.getContext('2d'),f=fstr({...o,size:o.size*k});x.font=f;x.letterSpacing=(o.ls||0)*k+'px';
  c.width=Math.max(1,Math.ceil(x.measureText(t).width+o.size*k*.4));c.height=Math.ceil(o.size*k*1.6);const y=c.getContext('2d');y.font=f;y.letterSpacing=(o.ls||0)*k+'px';y.fillStyle=o.color;y.fillText(t,0,o.size*k*1.15);
  return{src:c.toDataURL('image/png'),w:c.width/k,h:c.height/k,up:o.size*.45};
}
// Supprime les objets devenus inaccessibles (texte effacé, pages retirées) pour qu'ils ne restent pas dans le fichier
function sweep(doc,blocked){
  const C=doc.context,P=PDFLib,seen=new Set(),todo=[];
  const acro=C.lookup(doc.catalog.get(N('AcroForm')));
  if(acro instanceof P.PDFDict&&blocked.size){
    const gone=(r,d)=>{if(blocked.has(r.toString()))return true;const f=C.lookup(r),k=f instanceof P.PDFDict&&d<20?C.lookup(f.get(N('Kids'))):null;
      if(!(k instanceof P.PDFArray)||!k.size())return false;for(let j=k.size()-1;j>=0;j--){const q=k.get(j);if(q instanceof P.PDFRef&&gone(q,d+1))k.remove(j)}return !k.size()};
    const F=C.lookup(acro.get(N('Fields')));if(F instanceof P.PDFArray)for(let j=F.size()-1;j>=0;j--){const r=F.get(j);if(r instanceof P.PDFRef&&gone(r,0)){blocked.add(r.toString());F.remove(j)}}
  }
  const visit=o=>{
    if(o instanceof P.PDFRef){const k=o.toString();if(!seen.has(k)&&!blocked.has(k)){seen.add(k);const v=C.lookup(o);if(v)todo.push(v)}}
    else if(o instanceof P.PDFArray)o.asArray().forEach(visit);else if(o instanceof P.PDFDict)o.values().forEach(visit);else if(o&&o.dict instanceof P.PDFDict)visit(o.dict);
  };
  for(const k of['Root','Info'])visit(C.trailerInfo[k]);while(todo.length)visit(todo.pop());
  for(const[r]of C.enumerateIndirectObjects())if(!seen.has(r.toString()))C.delete(r);
}
function fillForms(doc){
  const F=docs[0].forms,names=Object.keys(F);if(!names.length)return true;const form=doc.getForm();let latin=true;
  for(const nm of names){
    const f=form.getFieldMaybe(nm),v=F[nm],a=docs[0].ftype[nm];if(!f)continue;
    if(a.fieldType==='Btn')f.acroField.setValue(N(v));
    else if(a.fieldType==='Ch'){const show=[].concat(v).filter(x=>x!=='').map(x=>((a.options||[]).find(q=>q.exportValue===x)||{displayValue:x}).displayValue);if(show.length)f.select(show);else f.clear();if(show.some(s=>!WIN.test(s)))latin=false}
    else{f.setText(v||undefined);if(!WIN.test((v||'').replace(/[\r\n\t]/g,'')))latin=false}
  }
  if(!latin)form.acroForm.dict.set(N('NeedAppearances'),PDFLib.PDFBool.True);return latin;
}
async function buildPdf(){
  const P=PDFLib,info={kept:0};let doc;
  try{doc=await P.PDFDocument.load(docs[0].bytes)}catch(e){throw new Error(/encrypt/i.test(e.message)?'Ce PDF est chiffré : il peut être lu et rempli à l\'écran, mais pas réenregistré':'Structure du PDF non prise en charge')}
  doc.registerFontkit(fontkit);
  const latin=fillForms(doc),orig=doc.getPages(),pages=[],used=new Set(),want=new Map(),blocked=new Set();
  st.forEach((p,i)=>{if(p.d===0&&!used.has(p.n)){used.add(p.n);pages[i]=orig[p.n]}else{if(!want.has(p.d))want.set(p.d,[]);want.get(p.d).push(i)}});
  for(const[d,idx]of want){
    let src;try{src=await P.PDFDocument.load(docs[d].bytes)}catch(e){throw new Error('« '+docs[d].name+' » est protégé et ne peut pas être fusionné')}
    (await doc.copyPages(src,idx.map(i=>st[i].n))).forEach((c,j)=>{pages[idx[j]]=c});
  }
  const block=pg=>{const a=pg.node.Annots();if(a)a.asArray().forEach(r=>r instanceof P.PDFRef&&blocked.add(r.toString()))};
  if(pages.length!==orig.length||pages.some((p,i)=>p!==orig[i])){
    for(const pg of orig)for(const k of['Resources','MediaBox','CropBox','Rotate']){const v=pg.node.getInheritableAttribute(N(k));if(v&&!pg.node.get(N(k)))pg.node.set(N(k),v)}
    orig.forEach((pg,n)=>{if(!used.has(n)){blocked.add(pg.ref.toString());block(pg)}});
    for(let k=orig.length-1;k>=0;k--)doc.removePage(k);pages.forEach(p=>doc.addPage(p));
  }
  const rgb=h=>P.rgb(...[1,3,5].map(k=>parseInt(h.substr(k,2),16)/255)),fonts={},imgs=new Map(),S=P.StandardFonts;
  const NM={helv:['Helvetica','HelveticaBold','HelveticaOblique','HelveticaBoldOblique'],times:['TimesRoman','TimesRomanBold','TimesRomanItalic','TimesRomanBoldItalic'],cour:['Courier','CourierBold','CourierOblique','CourierBoldOblique']};
  const std=async(f,b,t)=>{const k=f+!!b+!!t;return fonts[k]||(fonts[k]=await doc.embedFont(S[(NM[f]||NM.helv)[(b?1:0)+(t?2:0)]]))};
  const own=async F=>{const k='e'+F.k;if(fonts[k]===undefined){try{fonts[k]=await doc.embedFont(F.bytes,{subset:!F.pdf})}catch(e){fonts[k]=null}}return fonts[k]};
  const img=async s=>{if(!imgs.has(s))imgs.set(s,await(s.startsWith('data:image/jpeg')?doc.embedJpg(s):doc.embedPng(s)));return imgs.get(s)};
  const inView=async(p,pg,fn)=>{ // repère = page affichée, y vers le haut : exact même si la page est pivotée ou rognée
    const v=p.vt,m=pdfjsLib.Util.inverseTransform([v[0],-v[1],v[2],-v[3],v[4],p.H-v[5]]);
    pg.pushOperators(P.pushGraphicsState(),P.concatTransformationMatrix(...m));await fn();pg.pushOperators(P.popGraphicsState());
  };
  for(let i=0;i<st.length;i++){
    const p=st[i],pg=pages[i],H=p.H;
    if(p.rot)pg.setRotation(P.degrees((p.base+p.rot)%360));
    const removed=p.done.length?await removeText(doc,pg,i):new Set();info.kept+=p.done.length-removed.size;
    const objs=p.objs.filter(o=>o.t!=='red'),masks=p.masks.filter(m=>!(m.exp&&removed.has(m.k)));if(!objs.length&&!masks.length)continue;
    await inView(p,pg,async()=>{
      const pic=async(s,x,y,w,h,op)=>pg.drawImage(await img(s),{x,y:H-y-h,width:w,height:h,opacity:op});
      const line=async(t,o,x,y)=>{ // y = ligne de base, depuis le haut
        if(!t.trim())return;
        const F=FONTS.find(f=>f.k===o.font)||FONTS[0],restyled=F.bytes&&(o.fb?(!!o.bold!==!!o.fb.bold||!!o.italic!==!!o.fb.italic):(o.bold||o.italic));
        const fb=F.bytes?(!restyled&&o.fb||{font:o.fb?o.fb.font:'helv',bold:o.bold,italic:o.italic}):o,emb=F.bytes&&!restyled?await own(F):null,sf=await std(fb.font,fb.bold,fb.italic);
        const chars=[...t],has=c=>emb&&(!F.fk||F.fk.hasGlyphForCodePoint(c.codePointAt(0))),ls=o.ls||0;
        if(chars.some(c=>!has(c)&&!WIN.test(c))){const q=textPng(t,o);await pic(q.src,x,y-q.h+q.up,q.w,q.h,o.op);return}
        const fs=chars.map(c=>has(c)?emb:sf),op={y:H-y,size:o.size,color:rgb(o.color),opacity:o.op};
        // une seule opération par suite de même police : texte sélectionnable et fichier plus léger
        let a=0;while(a<chars.length){let b=a;while(b<chars.length&&fs[b]===fs[a])b++;const run=chars.slice(a,b).join('');
          if(ls)pg.pushOperators(P.setCharacterSpacing(ls));pg.drawText(run,{...op,font:fs[a],x});if(ls)pg.pushOperators(P.setCharacterSpacing(0));
          x+=fs[a].widthOfTextAtSize(run,o.size)+ls*(b-a);a=b}
      };
      for(const m of masks){if(m.src)await pic(m.src,m.x,m.y,m.w,m.h);else pg.drawRectangle({x:m.x,y:H-m.y-m.h,width:m.w,height:m.h,color:rgb(m.c||'#ffffff')})}
      for(const o of objs){
        if(o.t==='img'){await pic(o.src,o.x,o.y,o.w,o.h,o.op);continue}
        if(o.t==='text'){const L=o.text.split('\n');for(let j=0;j<L.length;j++)await line(L[j].replace(/\t/g,'    '),o,o.x,o.y+o.size*(o.lh/2+.3465)+j*o.lh*o.size);continue}
        const b=boxOf(o),k=o.w/b.vw,c=rgb(o.stroke),fill=o.fill===true||o.t==='sig';
        if(o.src)await pic(o.src,o.x+o.ir[0]*k,o.y+o.ir[1]*k,o.ir[2]*k,o.ir[3]*k,o.op);
        if(b.d)pg.drawSvgPath(b.d,{x:o.x,y:H-o.y,scale:k,blendMode:o.blend?P.BlendMode.Multiply:undefined,...(fill?{color:c,opacity:o.op}:{borderColor:c,borderWidth:o.sw,borderOpacity:o.op,borderLineCap:P.LineCapStyle.Round})});
        for(const l of o.cap||[])await line(l.s,{font:'helv',bold:l.bold,size:l.size*k,color:o.stroke,op:o.op},o.x,o.y+l.y*k);
      }
    });
  }
  const opt={updateFieldAppearances:latin},reds=st.map((p,i)=>i).filter(i=>st[i].objs.some(o=>o.t==='red'));
  if(reds.length){
    // Caviardage : la page entière devient une image, plus aucun texte ni objet d'origine n'est conservé
    const tmp=await pdfjsLib.getDocument({worker:engine,data:await doc.save(opt),cMapUrl:'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/cmaps/',cMapPacked:true}).promise;
    for(const i of reds){
      const p=st[i],pg=pages[i],page=await tmp.getPage(i+1),k=Math.min(200/72,Math.sqrt(3e7/(p.W*p.H))),vp=page.getViewport({scale:k,rotation:p.base}),c=document.createElement('canvas');
      c.width=Math.ceil(vp.width);c.height=Math.ceil(vp.height);const x=c.getContext('2d');await page.render({canvasContext:x,viewport:vp}).promise;
      x.setTransform(1,0,0,1,0,0);x.globalAlpha=1;x.fillStyle='#000';p.objs.filter(o=>o.t==='red').forEach(o=>x.fillRect(Math.floor(o.x*k),Math.floor(o.y*k),Math.ceil(o.w*k)+1,Math.ceil(o.h*k)+1));
      const im=await doc.embedJpg(c.toDataURL('image/jpeg',.92));c.width=0;block(pg);
      for(const n of['Annots','Thumb','PieceInfo','StructParents','Metadata','B','AA'])pg.node.delete(N(n));
      // nouvelle page, afin de ne rien hériter de l'ancienne
      const np=P.PDFPage.create(doc);
      const mb=pg.getMediaBox(),cb=pg.getCropBox();np.setMediaBox(mb.x,mb.y,mb.width,mb.height);np.setCropBox(cb.x,cb.y,cb.width,cb.height);np.setRotation(pg.getRotation());
      doc.removePage(i);blocked.add(pg.ref.toString());doc.insertPage(i,np);pages[i]=np;
      await inView(p,np,async()=>np.drawImage(im,{x:0,y:0,width:p.W,height:p.H}));
    }
    tmp.destroy();for(const n of['StructTreeRoot','MarkInfo'])doc.catalog.delete(N(n));
  }
  await doc.flush();sweep(doc,blocked);
  info.doc=doc;info.pages=pages;info.opt=opt;return info;
}
const edited=()=>dirty||st.length!==docs[0].pdf.numPages;
let saving=false;
async function busy(label,fn){
  if(saving||!st.length)return;saving=true;document.body.classList.add('busy');msg(label);if(document.activeElement)document.activeElement.blur();
  await new Promise(r=>setTimeout(r,30));
  try{await fn()}catch(e){console.error(e);msg(e&&e.code==='declined'?'Enregistrement annulé':e&&e.message||'Opération impossible')}finally{saving=false;document.body.classList.remove('busy')}
}
const outName=(suf,ext)=>fname.replace(/\.pdf$/i,'')+suf+(ext||'.pdf');
const save=()=>busy('Export…',async()=>{
  if(docs[0].signed&&edited()&&!confirm('Ce document est déjà signé. L\'enregistrer avec vos modifications invalidera les signatures existantes. Continuer ?')){msg('');return}
  if(!edited()){await saveFile(outName('-copie'),docs[0].bytes);msg('Prêt (aucune modification)');return}
  const r=await buildPdf();await saveFile(outName('-modifie'),await r.doc.save(r.opt));dirty=false;
  msg(r.kept?'Prêt. '+r.kept+' ligne(s) masquée(s) mais encore présentes dans le fichier : caviardez-les si elles sont confidentielles':'Prêt');
});
const exportPng=()=>busy('Image…',async()=>{
  const i=curPage(),r=await buildPdf(),pdf=await pdfjsLib.getDocument({worker:engine,data:await r.doc.save(r.opt)}).promise,page=await pdf.getPage(i+1),vp=page.getViewport({scale:200/72}),c=document.createElement('canvas');
  c.width=vp.width;c.height=vp.height;await page.render({canvasContext:c.getContext('2d'),viewport:vp}).promise;const b=await new Promise(q=>c.toBlob(q,'image/png'));pdf.destroy();await saveFile(outName('-page'+(i+1),'.png'),b,'image/png');msg('Prêt');
});
const exportTxt=()=>busy('Extraction…',async()=>{
  const r=await buildPdf(),pdf=await pdfjsLib.getDocument({worker:engine,data:await r.doc.save(r.opt)}).promise,out=[];
  for(let i=1;i<=pdf.numPages;i++){const t=await(await pdf.getPage(i)).getTextContent();out.push(t.items.map(x=>(x.str||'')+(x.hasEOL?'\n':'')).join(''))}
  pdf.destroy();await saveFile(outName('','.txt'),out.join('\n\n'),'text/plain;charset=utf-8');msg('Prêt');
});
