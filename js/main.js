// Branchement de l'interface
'use strict';
const click=(s,f)=>{$(s).onclick=f},pick=(btn,inp,f)=>{if(btn)click(btn,()=>$(inp).click());$(inp).onchange=async e=>{const l=[...e.target.files];e.target.value='';if(l.length)await f(l)}};
const convertSel=async()=>{$('#fl').hidden=true;const os=await editSel();if(os&&os.length===1)startEdit(sel.i,os[0])};
$('#fl').onmousedown=e=>e.preventDefault();
click('#fe',convertSel);click('#fd',()=>{eraseSel();$('#fl').hidden=true});document.querySelectorAll('[data-mk]').forEach(b=>{b.onclick=()=>markSel(b.dataset.mk)});
addEventListener('pointerup',e=>{if(!(e.target.closest&&e.target.closest('#fl')))setTimeout(flUpdate,0)});
addEventListener('pointerdown',e=>{if(!e.target.closest)return;if(!e.target.closest('#fl'))$('#fl').hidden=true;document.querySelectorAll('details.menu[open]').forEach(d=>{if(!d.contains(e.target))d.open=false})},true);
document.querySelectorAll('details.menu .items').forEach(m=>m.addEventListener('click',e=>{if(e.target.closest('button'))m.parentElement.open=false}));
pick('#open','#f',l=>openFile(l[0]));pick('#img','#fi',l=>addImage(l[0]));pick('#addfont','#ff',l=>addFont(l[0]));pick('#merge','#fm',mergeFiles);
document.querySelectorAll('[data-t]').forEach(b=>{b.onclick=()=>setTool(b.dataset.t)});$('#shape').onchange=()=>setTool('shape');
$('#font').onchange=e=>setProp('font',e.target.value);$('#size').onchange=e=>setProp('size',Math.max(4,+e.target.value||14));$('#color').onchange=e=>setProp('color',e.target.value);$('#opac').onchange=e=>setProp('op',+e.target.value/100);
for(const[id,k]of[['#bold','bold'],['#ital','italic']])click(id,()=>{const b=$(id);if(!setProp(k,!b.classList.contains('on')))b.classList.toggle('on');else props()});
click('#del',()=>{if(sel&&sel.ids.length)delSel();else eraseSel()});click('#dup',dupSel);click('#front',()=>reorder(true));click('#back',()=>reorder(false));
click('#undo',doUndo);click('#redo',doRedo);click('#save',save);click('#png',exportPng);click('#txt',exportTxt);click('#blank',blankPage);
click('#zi',()=>setZoom(zoom*1.2));click('#zo',()=>setZoom(zoom/1.2));click('#zf',()=>fitWidth());
$('#pn').onchange=e=>goPage(+e.target.value-1);
click('#panel',()=>{const s=$('#side');s.hidden=!s.hidden;$('#panel').classList.toggle('on',!s.hidden);buildThumbs();showPos()});
let sf=0;DOC.addEventListener('scroll',()=>{$('#fl').hidden=true;if(!sf)sf=requestAnimationFrame(()=>{sf=0;if(st.length)showPos()})},{passive:true});
DOC.addEventListener('wheel',e=>{if(!e.ctrlKey)return;e.preventDefault();setZoom(zoom*Math.exp(-Math.max(-60,Math.min(60,e.deltaY))/300),e.clientX,e.clientY)},{passive:false});
// recherche
let sd=0;const findBar=on=>{$('#find').hidden=!on;if(on){$('#sq').focus();$('#sq').select()}else{clearSearch();live.forEach(refresh)}};
click('#findb',()=>findBar($('#find').hidden));click('#sx',()=>findBar(false));click('#sp',()=>goHit(-1));click('#ss',()=>goHit(1));
$('#sq').oninput=e=>{clearTimeout(sd);sd=setTimeout(()=>search(e.target.value),200)};$('#sq').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();goHit(e.shiftKey?-1:1)}else if(e.key==='Escape')findBar(false)};
// numérotation et filigrane
click('#num',()=>{if(st.length)$('#numdialog').showModal()});$('#numform').onsubmit=e=>{e.preventDefault();$('#numdialog').close();numberPages($('#numfmt').value,$('#numpos').value)};
click('#wm',()=>{if(st.length)$('#wmdialog').showModal()});$('#wmform').onsubmit=e=>{e.preventDefault();$('#wmdialog').close();watermark($('#wmtext').value.trim(),+$('#wmop').value/100)};
// signature
click('#sign',openSign);$('#signform').onsubmit=submitSign;document.querySelectorAll('[data-sm]').forEach(b=>{b.onclick=()=>{reuse=null;showStored();sigTab(b.dataset.sm)}});
click('#clear-sign',()=>{strokes=[];drawPad()});click('#undo-sign',()=>{strokes.pop();drawPad()});for(const s of['#signcolor','#signw'])$(s).oninput=()=>{if(sigMode==='draw')drawPad();typedPreview()};
$('#signtyped').oninput=typedPreview;$('#signfont').onchange=typedPreview;
$('#signfile').onchange=async e=>{const f=e.target.files[0];if(!f)return;try{sigImg=await importSign(f);$('#signerr').textContent=sigImg?'':'Aucune signature détectée dans cette image';$('#signpreview').innerHTML=sigImg?'<img alt="Aperçu" src="'+sigImg.src+'">':''}catch(x){$('#signerr').textContent='Image illisible'}};
click('#seal',()=>{if(!st.length){msg('Ouvrez un PDF avant de le sceller');return}$('#certerr').textContent='';if(!$('#certname').value)$('#certname').value=$('#signname').value;idView();$('#certdialog').showModal()});
$('#certmode').onchange=idView;click('#idreset',()=>{identity=null;idView()});$('#certform').onsubmit=submitCert;click('#verify',showVerify);
document.querySelectorAll('[data-close]').forEach(b=>{b.onclick=()=>b.closest('dialog').close()});

addEventListener('keydown',e=>{
  const t=e.target,m=e.ctrlKey||e.metaKey,k=e.key.toLowerCase();if(document.querySelector('dialog[open]'))return;
  if(m&&k==='f'&&st.length){e.preventDefault();findBar(true);return}
  if(m&&k==='s'){e.preventDefault();save();return}
  if(m&&k==='o'){e.preventDefault();$('#f').click();return}
  if(/^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName)||t.isContentEditable)return;
  const has=sel&&sel.ids.length;
  if(m&&k==='z'){e.preventDefault();e.shiftKey?doRedo():doUndo()}else if(m&&k==='y'){e.preventDefault();doRedo()}
  else if(m&&k==='d'){e.preventDefault();dupSel()}
  else if(m&&(k==='+'||k==='=')){e.preventDefault();setZoom(zoom*1.2)}else if(m&&k==='-'){e.preventDefault();setZoom(zoom/1.2)}else if(m&&k==='0'){e.preventDefault();fitWidth()}
  else if(k==='delete'||k==='backspace'){if(has)delSel();else{e.preventDefault();eraseSel()}}
  else if(k==='enter'&&t.tagName!=='BUTTON'&&!has&&selLines()){e.preventDefault();convertSel()}
  else if(k==='escape'){pendingSign=null;setTool('sel');sel=null;mark();getSelection().removeAllRanges()}
  else if(e.key.startsWith('Arrow')&&has){e.preventDefault();const s=e.shiftKey?10:1;nudge(k==='arrowleft'?-s:k==='arrowright'?s:0,k==='arrowup'?-s:k==='arrowdown'?s:0)}
});
addEventListener('dragover',e=>e.preventDefault());
addEventListener('drop',e=>{e.preventDefault();const l=[...e.dataTransfer.files],p=l.filter(f=>/pdf/i.test(f.type)||/\.pdf$/i.test(f.name));if(p.length){if(st.length&&$('#side').contains(e.target))mergeFiles(p);else openFile(p[0])}else if(l[0]&&/^image\//.test(l[0].type))addImage(l[0])});
addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue=''}});
