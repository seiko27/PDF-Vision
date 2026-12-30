// Signature cryptographique PAdES (CMS détaché, RSA + SHA-256) et vérification. Tout se passe dans le navigateur.
'use strict';
const A1=()=>forge.asn1,OID={data:'1.2.840.113549.1.7.1',signed:'1.2.840.113549.1.7.2',ctype:'1.2.840.113549.1.9.3',digest:'1.2.840.113549.1.9.4',scv2:'1.2.840.113549.1.9.16.2.47',sha256:'2.16.840.1.101.3.4.2.1',rsa:'1.2.840.113549.1.1.1'};
let identity=null; // {key,cert,chain} : gardé en mémoire uniquement, le temps de la session
const sha256=async b=>crypto.subtle?lat(new Uint8Array(await crypto.subtle.digest('SHA-256',b))):forge.md.sha256.create().update(lat(b)).digest().getBytes();
const u8dec=s=>{try{return forge.util.decodeUtf8(s)}catch(e){return s}};
const cn=c=>{const f=c.subject.getField('CN')||c.subject.getField('O');return f?u8dec(f.value):'Inconnu'};
const selfSigned=c=>c.subject.hash===c.issuer.hash;

async function createIdentity({name,org,email}){
  let keys;
  if(crypto.subtle){
    const k=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:3072,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
    const key=forge.pki.privateKeyFromAsn1(A1().fromDer(lat(new Uint8Array(await crypto.subtle.exportKey('pkcs8',k.privateKey)))));keys={privateKey:key,publicKey:forge.pki.setRsaPublicKey(key.n,key.e)};
  }else keys=await new Promise((r,j)=>forge.pki.rsa.generateKeyPair({bits:2048,workers:0},(e,k)=>e?j(e):r(k)));
  const c=forge.pki.createCertificate(),U=A1().Type.UTF8;c.publicKey=keys.publicKey;c.serialNumber='01'+forge.util.bytesToHex(forge.random.getBytesSync(15));
  c.validity.notBefore=new Date(Date.now()-60000);c.validity.notAfter=new Date(Date.now()+3*365*864e5);
  const at=[{name:'commonName',value:name,valueTagClass:U}];if(org)at.push({name:'organizationName',value:org,valueTagClass:U});if(email)at.push({name:'emailAddress',value:email});
  c.setSubject(at);c.setIssuer(at);c.setExtensions([{name:'basicConstraints',cA:false},{name:'keyUsage',critical:true,digitalSignature:true,nonRepudiation:true},{name:'subjectKeyIdentifier'}]);
  c.sign(keys.privateKey,forge.md.sha256.create());
  const cert=forge.pki.certificateFromAsn1(A1().fromDer(A1().toDer(forge.pki.certificateToAsn1(c)).getBytes()));
  return{key:keys.privateKey,cert,chain:[cert]};
}
const exportP12=(id,pw)=>unlat(A1().toDer(forge.pkcs12.toPkcs12Asn1(id.key,id.chain,pw,{algorithm:'aes256',count:20000,friendlyName:'PDF-Vision'})).getBytes());
function importP12(bytes,pw){
  let p;try{p=forge.pkcs12.pkcs12FromAsn1(A1().fromDer(lat(bytes)),false,pw)}catch(e){throw new Error(/mac|password|decrypt/i.test(e.message)?'Mot de passe du certificat incorrect':'Fichier de certificat illisible')}
  const O=forge.pki.oids,get=t=>(p.getBags({bagType:t})[t]||[]),kb=[...get(O.pkcs8ShroudedKeyBag),...get(O.keyBag)].find(b=>b.key),certs=get(O.certBag).map(b=>b.cert).filter(Boolean);
  if(!kb||!certs.length)throw new Error('Ce fichier ne contient pas de clé RSA utilisable');
  const cert=certs.find(c=>c.publicKey.n&&c.publicKey.n.equals(kb.key.n));if(!cert)throw new Error('Aucun certificat ne correspond à la clé');
  return{key:kb.key,cert,chain:[cert,...certs.filter(c=>c!==cert)]};
}
function checkDates(c){const n=new Date();if(n<c.validity.notBefore||n>c.validity.notAfter)throw new Error('Certificat expiré ou pas encore valide')}

async function cms(hash,id){
  const a=A1(),T=a.Type,U=a.Class.UNIVERSAL,seq=v=>a.create(U,T.SEQUENCE,true,v),set=v=>a.create(U,T.SET,true,v),oid=o=>a.create(U,T.OID,false,a.oidToDer(o).getBytes()),oct=s=>a.create(U,T.OCTETSTRING,false,s),nul=()=>a.create(U,T.NULL,false,''),int=n=>a.create(U,T.INTEGER,false,a.integerToDer(n).getBytes()),der=x=>a.toDer(x).getBytes();
  const certs=id.chain.map(c=>forge.pki.certificateToAsn1(c)),tbs=certs[0].value[0].value,o=tbs[0].tagClass===a.Class.CONTEXT_SPECIFIC?1:0;
  const attrs=[[OID.ctype,oid(OID.data)],[OID.digest,oct(hash)],[OID.scv2,seq([seq([seq([oct(await sha256(unlat(der(certs[0]))))])])])]].map(([k,v])=>seq([oid(k),set([v])])).map(x=>[der(x),x]).sort((p,q)=>p[0]<q[0]?-1:1).map(x=>x[1]);
  const md=forge.md.sha256.create();md.update(der(set(attrs)));const sig=id.key.sign(md),alg=()=>seq([oid(OID.sha256),nul()]);
  const signer=seq([int(1),seq([tbs[o+2],tbs[o]]),alg(),a.create(a.Class.CONTEXT_SPECIFIC,0,true,attrs),seq([oid(OID.rsa),nul()]),oct(sig)]);
  return der(seq([oid(OID.signed),a.create(a.Class.CONTEXT_SPECIFIC,0,true,[seq([int(1),set([alg()]),seq([oid(OID.data)]),a.create(a.Class.CONTEXT_SPECIFIC,0,true,certs),set([signer])])])]));
}
// Ajoute le champ de signature ; renvoie les références des objets créés ou modifiés
function addSigField(doc,page,rect,id,meta,room){
  const P=PDFLib,C=doc.context,big=()=>P.PDFNumber.of(9999999999),v=C.obj({Type:'Sig',Filter:'Adobe.PPKLite',SubFilter:'ETSI.CAdES.detached',M:P.PDFString.fromDate(new Date()),Name:P.PDFHexString.fromText(cn(id.cert))});
  v.set(N('ByteRange'),C.obj([0,big(),big(),big()]));v.set(N('Contents'),P.PDFHexString.of('0'.repeat(room*2)));if(meta.reason)v.set(N('Reason'),P.PDFHexString.fromText(meta.reason));if(meta.place)v.set(N('Location'),P.PDFHexString.fromText(meta.place));
  const vr=C.register(v),had=doc.catalog.get(N('AcroForm')),acro=doc.catalog.getOrCreateAcroForm(),fields=acro.dict.lookupMaybe(N('Fields'),P.PDFArray)||C.obj([]);
  const names=new Set(fields.asArray().map(r=>{const f=C.lookup(r),t=f instanceof P.PDFDict&&C.lookup(f.get(N('T')));return t&&t.decodeText?t.decodeText():''}));let n=1;while(names.has('Signature'+n))n++;
  const w=C.obj({Type:'Annot',Subtype:'Widget',FT:'Sig',Rect:rect,F:132,P:page.ref,V:vr});w.set(N('T'),P.PDFString.of('Signature'+n));
  const ap=C.register(C.flateStream('',{Type:'XObject',Subtype:'Form',BBox:[0,0,Math.max(0,rect[2]-rect[0]),Math.max(0,rect[3]-rect[1])]}));w.set(N('AP'),C.obj({N:ap}));
  const wr=C.register(w),an=page.node.Annots();page.node.set(N('Annots'),C.obj([...(an?an.asArray():[]),wr]));
  acro.dict.set(N('Fields'),C.obj([...fields.asArray(),wr]));acro.dict.set(N('SigFlags'),P.PDFNumber.of(3));
  const ch=[vr,wr,ap,page.ref];if(had instanceof P.PDFRef)ch.push(had);else{ch.push(C.trailerInfo.Root);const r=doc.catalog.get(N('AcroForm'));if(r instanceof P.PDFRef)ch.push(r)}
  return ch;
}
// pdf-lib ignore les numéros des objets techniques (index compressés) : on les compte pour ne jamais en réutiliser un
async function loadForUpdate(bytes){
  const doc=await PDFLib.PDFDocument.load(bytes,{updateMetadata:false}),s=lat(bytes);let top=doc.context.largestObjectNumber,m;
  for(const re of[/(\d{1,7})\s+\d{1,5}\s+obj\b/g,/\/Size\s+(\d{1,7})\b/g])while((m=re.exec(s)))top=Math.max(top,+m[1]);
  doc.context.largestObjectNumber=top;return doc;
}
// Mise à jour incrémentale : le fichier d'origine est conservé octet pour octet, les signatures précédentes restent valides
function appendUpdate(bytes,doc,refs){
  const C=doc.context,s=lat(bytes),prev=+(/startxref\s+(\d+)\s*%%EOF\s*$/.exec(s.slice(-2048))||[])[1];if(!(prev>=0))throw new Error('Table de références introuvable');
  const table=/^\s*xref/.test(s.substr(prev,20)),off=[];let out=/[\r\n]$/.test(s)?'':'\n';
  for(const r of refs){const o=C.lookup(r),b=new Uint8Array(o.sizeInBytes());o.copyBytesInto(b,0);off.push([r.objectNumber,r.generationNumber,s.length+out.length]);out+=r.objectNumber+' '+r.generationNumber+' obj\n'+lat(b)+'\nendobj\n'}
  const T=C.trailerInfo,num=C.largestObjectNumber+1,x=s.length+out.length,tr='/Size '+(table?num:num+1)+' /Root '+T.Root+(T.Info?' /Info '+T.Info:'')+(T.ID?' /ID '+T.ID:'')+' /Prev '+prev;
  if(!table)off.push([num,0,x]);off.sort((a,b)=>a[0]-b[0]);
  if(table)out+='xref\n'+off.map(([n,g,o])=>n+' 1\n'+String(o).padStart(10,'0')+' '+String(g).padStart(5,'0')+' n\r\n').join('')+'trailer\n<< '+tr+' >>\n';
  else{const h=(v,l)=>{let q='';while(l--){q=String.fromCharCode(v&255)+q;v=Math.floor(v/256)}return q},data=off.map(([n,g,o])=>h(1,1)+h(o,5)+h(g,2)).join('');
    out+=num+' 0 obj\n<< /Type /XRef '+tr+' /W [1 5 2] /Index ['+off.map(q=>q[0]+' 1').join(' ')+'] /Length '+data.length+' >>\nstream\n'+data+'\nendstream\nendobj\n'}
  return unlat(s+out+'startxref\n'+x+'\n%%EOF\n');
}
async function sealBytes(out,id,room){
  const s=lat(out),br='/ByteRange [ 0 9999999999 9999999999 9999999999 ]',b=s.lastIndexOf(br),c=s.lastIndexOf('<'+'0'.repeat(room*2)+'>');if(b<0||c<0)throw new Error('Emplacement de signature introuvable');
  const e=c+room*2+2,v='/ByteRange [ 0 '+c+' '+e+' '+(out.length-e)+' ';out.set(unlat(v.padEnd(br.length-1)+']'),b);
  const part=new Uint8Array(c+out.length-e);part.set(out.subarray(0,c));part.set(out.subarray(e),c);
  const h=forge.util.bytesToHex(await cms(await sha256(part),id));if(h.length>room*2)throw new Error('Chaîne de certificats trop longue');
  out.set(unlat(h),c+1);return out;
}
async function certify(id,meta){
  checkDates(id.cert);const room=4096+2*id.chain.reduce((n,c)=>n+A1().toDer(forge.pki.certificateToAsn1(c)).length(),0),had=docs[0].signed;let out,warn=0;
  if(had&&!edited()){ // contresignature
    const doc=await loadForUpdate(docs[0].bytes),refs=addSigField(doc,doc.getPages()[0],[0,0,0,0],id,meta,room);out=appendUpdate(docs[0].bytes,doc,refs);
  }else{
    const r=await buildPdf();warn=r.kept;let pi=st.findIndex(p=>p.objs.some(o=>o.t==='sig')&&!p.objs.some(o=>o.t==='red')),rect=[0,0,0,0];
    if(pi>=0){const p=st[pi],o=p.objs.find(q=>q.t==='sig'),m=pdfjsLib.Util.inverseTransform(p.vt),a=pdfjsLib.Util.applyTransform([o.x,o.y],m),b=pdfjsLib.Util.applyTransform([o.x+o.w,o.y+o.h],m);rect=[Math.min(a[0],b[0]),Math.min(a[1],b[1]),Math.max(a[0],b[0]),Math.max(a[1],b[1])].map(n2)}
    addSigField(r.doc,r.pages[Math.max(0,pi)],rect,id,meta,room);out=await r.doc.save({...r.opt,useObjectStreams:false});
  }
  return{bytes:await sealBytes(out,id,room),kept:warn};
}

// --- Vérification ---
function findSignatures(bytes){
  const s=lat(bytes),out=[],re=/\/ByteRange\s*\[\s*(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s*\]/g;let m;while((m=re.exec(s)))out.push(m.slice(1).map(Number));return out.filter(b=>b[1]>0&&b[2]>b[1]).sort((a,b)=>a[2]+a[3]-b[2]-b[3]);
}
async function verifyOne(bytes,b){
  const r={ok:false,name:'Inconnu',notes:[]};
  try{
    const a=A1(),s=lat(bytes.subarray(b[1],b[2]));if(b[0]!==0||b[2]+b[3]>bytes.length||!/^<[0-9a-fA-F\s]*>$/.test(s))throw new Error('Plage signée anormale : le fichier a pu être manipulé');
    const top=a.fromDer(forge.util.hexToBytes(s.slice(1,-1).replace(/\s/g,'')),{parseAllBytes:false}),sd=top.value[1].value[0].value,ctx=(l,t)=>l.find(x=>x.tagClass===a.Class.CONTEXT_SPECIFIC&&x.type===t);
    const cs=(ctx(sd,0)||{value:[]}).value,si=sd[sd.length-1].value[0].value,hex=x=>forge.util.bytesToHex(x),sid=si[1],ser=sid.tagClass===a.Class.UNIVERSAL?hex(sid.value[1].value):null;
    const raw=cs.find(c=>{const t=c.value[0].value,o=t[0].tagClass===a.Class.CONTEXT_SPECIFIC?1:0;return !ser||hex(t[o].value)===ser});if(!raw)throw new Error('Certificat du signataire absent');
    let cert;try{cert=forge.pki.certificateFromAsn1(raw)}catch(e){throw new Error('Type de clé non pris en charge par cette vérification (RSA uniquement)')}
    r.name=cn(cert);r.issuer=(f=>f?u8dec(f.value):'')(cert.issuer.getField('CN')||cert.issuer.getField('O'));r.self=selfSigned(cert);
    const HN={'2.16.840.1.101.3.4.2.1':'sha256','2.16.840.1.101.3.4.2.2':'sha384','2.16.840.1.101.3.4.2.3':'sha512','1.3.14.3.2.26':'sha1'}[a.derToOid(si[2].value[0].value)];if(!HN)throw new Error('Algorithme d\'empreinte non pris en charge');
    if(HN==='sha1')r.notes.push('empreinte SHA-1 obsolète');
    const part=new Uint8Array(b[1]+b[3]);part.set(bytes.subarray(0,b[1]));part.set(bytes.subarray(b[2],b[2]+b[3]),b[1]);
    const dg=HN==='sha256'?await sha256(part):forge.md[HN].create().update(lat(part)).digest().getBytes(),at=ctx(si,0);if(!at)throw new Error('Format de signature ancien, non pris en charge');
    const md=at.value.find(x=>a.derToOid(x.value[0].value)===OID.digest);if(!md||md.value[1].value[0].value!==dg)throw new Error('Le contenu signé a été modifié');
    const alg=a.derToOid(si[4].value[0].value);if(alg==='1.2.840.113549.1.1.10')throw new Error('Signature RSA-PSS non prise en charge par cette vérification');
    const h=forge.md[HN].create();h.update(a.toDer(a.create(a.Class.UNIVERSAL,a.Type.SET,true,at.value)).getBytes());let ok=false;try{ok=cert.publicKey.verify(h.digest().getBytes(),si[5].value)}catch(e){}
    if(!ok)throw new Error('Signature cryptographique incorrecte');r.ok=true;
    if(b[2]+b[3]<bytes.length)r.later=true;
  }catch(e){r.error=e.message}
  return r;
}
async function showVerify(){
  if(!st.length){msg('Ouvrez un PDF à vérifier');return}
  const B=docs[0].bytes,S=findSignatures(B);let h='';
  if(!S.length)h='<p>Aucune signature électronique dans le fichier ouvert.</p>';
  for(let i=0;i<S.length;i++){const r=await verifyOne(B,S[i]);
    h+='<div class="vr '+(r.ok?'ok':'ko')+'"><b>'+(r.ok?'✔ Intégrité confirmée':'✖ Non validée')+' : '+esc(r.name)+'</b>'+(r.error?'<p>'+esc(r.error)+'</p>':'')
      +(r.ok?'<p>'+(r.self?'Certificat auto-signé : l\'identité est déclarée par le signataire, sans contrôle d\'un tiers.':'Certificat émis par '+esc(r.issuer)+'. La confiance et la révocation ne sont pas contrôlées ici.')+'</p>':'')
      +(r.later?'<p>'+(i<S.length-1?'Le document a été complété ensuite, notamment par une autre signature.':'Des données ont été ajoutées au fichier après cette signature.')+'</p>':'')+(r.notes.length?'<p>Attention : '+esc(r.notes.join(', '))+'.</p>':'')+'</div>'}
  if(dirty)h+='<p class="hint">La vérification porte sur le fichier ouvert, pas sur vos modifications en cours.</p>';
  $('#verifyout').innerHTML=h;$('#verifydialog').showModal();
}
function idView(){
  $('#idinfo').textContent=identity?'Certificat chargé : '+cn(identity.cert)+' (valable jusqu\'au '+identity.cert.validity.notAfter.toLocaleDateString('fr-FR')+')':'';
  const m=$('#certmode').value;$('#cm-new').hidden=m!=='new'||!!identity;$('#cm-p12').hidden=m!=='p12'||!!identity;$('#certmoder').hidden=!!identity;$('#idreset').hidden=!identity;
}
async function submitCert(e){
  e.preventDefault();const err=t=>{$('#certerr').textContent=t},go=$('#certgo');err('');go.disabled=true;
  try{
    if(!identity){
      if($('#certmode').value==='p12'){const f=$('#p12file').files[0];if(!f)throw new Error('Choisissez votre fichier .p12 ou .pfx');identity=importP12(new Uint8Array(await f.arrayBuffer()),$('#p12pw').value)}
      else{
        const name=$('#certname').value.trim(),pw=$('#newpw').value;if(!name)throw new Error('Indiquez votre nom');if(pw&&pw.length<8)throw new Error('Choisissez un mot de passe d\'au moins 8 caractères');
        err('Création de la clé…');identity=await createIdentity({name,org:$('#certorg').value.trim(),email:$('#certmail').value.trim()});
        if(pw)await saveFile('certificat-'+name.replace(/[^\p{L}\p{N}]+/gu,'-')+'.p12',exportP12(identity,pw),'application/x-pkcs12');err('');
      }
      $('#p12pw').value=$('#newpw').value='';idView();
    }
    if(docs[0].signed&&edited()&&!confirm('Vos modifications invalideront les signatures déjà présentes. Continuer ?'))return;
    let r=null;await busy('Signature…',async()=>{r=await certify(identity,{reason:$('#certreason').value.trim(),place:$('#certplace').value.trim()});
      const S=findSignatures(r.bytes),v=await verifyOne(r.bytes,S[S.length-1]);if(!v.ok)throw new Error('Contrôle après signature échoué : '+v.error);
      await saveFile(outName('-signe'),r.bytes);dirty=false;$('#certdialog').close();msg('Document scellé et vérifié'+(r.kept?'. Attention : '+r.kept+' ligne(s) masquée(s) restent dans le fichier':''))});
    if(!r)err($('#msg').textContent);
  }catch(x){console.error(x);err(x.message)}finally{go.disabled=false}
}
