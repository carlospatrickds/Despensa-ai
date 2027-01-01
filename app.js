// Despensa-ai v1.9.0 — redesign: gastos em forma de cupom fiscal
// Script clássico com defer: permite abrir por Live Server e também evita
// o bloqueio de módulos ES quando o usuário abre index.html diretamente.
window.addEventListener('error', (event) => {
  const box = document.querySelector('#settingsFeedback');
  if (box) box.textContent = 'Erro interno do aplicativo: ' + (event.message || 'falha JavaScript') + '. Recarregue a página; se persistir, envie esta mensagem ao suporte.';
});
window.addEventListener('unhandledrejection', (event) => {
  const box = document.querySelector('#settingsFeedback');
  if (box) box.textContent = 'Falha em uma operação: ' + (event.reason?.message || String(event.reason || 'erro desconhecido'));
});
// Evita que um service worker antigo entregue arquivos JS/HTML de outra versão.
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  navigator.serviceWorker.getRegistrations().then(regs => regs.forEach(reg => reg.unregister())).catch(() => {});
  if ('caches' in window) caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('despensa-')).map(k => caches.delete(k)))).catch(() => {});
}
// O SDK do Supabase é carregado sob demanda. Assim, falha de rede no CDN
// não impede a navegação local nem a abertura da tela de Configurações.
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const KEY='despensa_v01';
// Conexão padrão do app. A chave publicável é feita para ficar no navegador; o acesso é protegido por login e RLS.
// Nunca coloque aqui a service_role nem a chave da OpenAI.
const DEFAULT_SETTINGS={url:'https://nwguwnrorwmitqhdhecb.supabase.co',key:'sb_publishable_rham2BnT7qu863PckeJMug_ArofoAqF',aiEndpoint:''};
// Só usa o padrão quando não há conexão completa salva neste navegador.
function withDefaultSettings(s){return s?.url&&s?.key?s:{...DEFAULT_SETTINGS}}
// Data do aparelho. toISOString() usa UTC e, no Brasil, vira o dia às 21h.
const today=()=>{const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`};
let db=load();db.settings=withDefaultSettings(db.settings);
function load(){const empty={products:[],movements:[],purchases:[],settings:{}};try{const saved=JSON.parse(localStorage.getItem(KEY))||{};return {...empty,...saved,products:Array.isArray(saved.products)?saved.products:[],movements:Array.isArray(saved.movements)?saved.movements:[],purchases:Array.isArray(saved.purchases)?saved.purchases:[],settings:saved.settings&&typeof saved.settings==='object'?saved.settings:{}}}catch{return empty}}
function save(){localStorage.setItem(KEY,JSON.stringify(db));render()}
function id(){return crypto.randomUUID?crypto.randomUUID():String(Date.now()+Math.random())}
function money(v){return Number(v||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})}
function num(v){return Number(v||0)}
function toast(s, duration=5000, action=null){let t=$('#toast');t.textContent=s;t.classList.toggle('with-action',!!action);if(action){const b=document.createElement('button');b.type='button';b.textContent=action.label;b.onclick=()=>{b.disabled=true;t.classList.remove('show');action.run()};t.append(b)}t.classList.add('show');clearTimeout(window.__toastTimer);window.__toastTimer=setTimeout(()=>t.classList.remove('show'),duration)}
function norm(q,u){q=num(q);if(u==='g')return q/1000;if(u==='ml')return q/1000;return q}
function displayQty(q,u){return `${Number(q.toFixed(3)).toLocaleString('pt-BR')} ${u}`}
// function: usada em render(), que roda antes do fim do arquivo.
function qtyText(q,unit){return `${Number(num(q).toFixed(3)).toLocaleString('pt-BR')} ${unit}`}
const round2=v=>Math.round((num(v)+Number.EPSILON)*100)/100;
// Converte a compra para a unidade-base do produto. Retorna null quando as unidades não têm conversão (ex.: kg e ml).
function normalizedQuantity(p,count,pack,unit){
 if(p.unit==='un')return count; // 1 frasco de 500 ml continua sendo 1 unidade em estoque.
 if(unit===p.unit)return count*pack;
 if((p.unit==='kg'&&unit==='g')||(p.unit==='L'&&unit==='ml'))return count*pack/1000;
 if((p.unit==='g'&&unit==='kg')||(p.unit==='ml'&&unit==='L'))return count*pack*1000;
 return null;
}
function unitMessage(p,unit){const ok=['kg','g'].includes(p.unit)?'kg ou g':'L ou ml';return `${p.name} é controlado em ${p.unit}, mas o item está em ${unit}. Informe o conteúdo da embalagem em ${ok}.`}
// Mínimo 0 significa "sem controle de reposição".
function isLow(p){return num(p.min)>0&&productBalance(p.id)<=num(p.min)+1e-9}
function productBalance(pid){return db.movements.filter(m=>m.product_id===pid).reduce((a,m)=>a+num(m.delta),0)}
function product(pid){return db.products.find(p=>p.id===pid)}
function activeProducts(){return db.products.filter(p=>!p.archived)}
const PRODUCT_DICTIONARY=window.DESPENSA_DICTIONARY||{categories:[]};
function dictionaryCategoryOptions(selected=''){
 return PRODUCT_DICTIONARY.categories.map(c=>`<option value="${esc(c.id)}" ${selected===c.id?'selected':''}>${esc(c.name)}</option>`).join('');
}
function dictionaryCategory(id){return PRODUCT_DICTIONARY.categories.find(c=>c.id===id)||null}
function dictionarySubcategoryOptions(categoryId,selected=''){
 const c=dictionaryCategory(categoryId);return '<option value="">Selecione...</option>'+(c?.subcategories||[]).map(x=>`<option value="${esc(x.id)}" ${selected===x.id?'selected':''}>${esc(x.name)}</option>`).join('');
}
function dictionaryCategoryName(id){return dictionaryCategory(id)?.name||'Outros'}
function dictionarySubcategoryName(categoryId,subId){return dictionaryCategory(categoryId)?.subcategories.find(x=>x.id===subId)?.name||''}
function dictionarySuggest(text){
 const clean=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
 // Abreviações comuns em cupom fiscal.
 const source=clean(text).replace(/\bdeterg\b/g,'detergente').replace(/\blimp\b/g,'limpador').replace(/\blv roupas?\b/g,'sabao liquido').replace(/\bbisc\b/g,'biscoito').replace(/\bref(rig)?\b/g,'refrigerante').replace(/\bsab po\b/g,'sabao em po');if(!source)return null;const matches=[];
 for(const c of PRODUCT_DICTIONARY.categories)for(const sub of c.subcategories||[])for(const alias of sub.aliases||[]){const a=clean(alias);const at=a?(` ${source} `).indexOf(` ${a} `):-1;if(at>=0)matches.push({category:c,subcategory:sub,alias:a,at});}
 // No cupom, o tipo do produto vem antes de marca, sabor ou perfume: vale o termo que aparece primeiro (e o mais específico).
 matches.sort((x,y)=>x.at-y.at||y.alias.length-x.alias.length);
 const best=matches.filter(x=>x.at===matches[0].at&&x.alias.length===matches[0].alias.length);
 const unique=[...new Map(best.map(x=>[x.category.id+'/'+x.subcategory.id,x])).values()];return unique.length===1?unique[0]:null;
}
// Sem correspondência segura, usa “Outros” em vez da primeira categoria da lista.
function defaultCategory(text){const hit=dictionarySuggest(text);return hit?{cat:hit.category.id,sub:hit.subcategory.id}:{cat:dictionaryCategory('outros')?'outros':PRODUCT_DICTIONARY.categories[0]?.id||'',sub:''}}
function cleanProductName(text){return String(text||'').replace(/\s*\(?\s*c[oó]d(?:igo)?\.?\s*:?\s*\d+\s*\)?/gi,' ').replace(/\s+/g,' ').trim()}
function initDictionaryForm(){
 const cat=$('#pCategory'),sub=$('#pSubcategory');if(!cat||!sub)return;
 cat.innerHTML=dictionaryCategoryOptions('outros');
 const refresh=()=>{sub.innerHTML=dictionarySubcategoryOptions(cat.value);};
 cat.addEventListener('change',refresh);refresh();
 // Sugere a categoria pelo nome; o usuário pode trocar.
 $('#pName')?.addEventListener('change',()=>{const hit=dictionarySuggest($('#pName').value);if(hit){cat.value=hit.category.id;sub.innerHTML=dictionarySubcategoryOptions(hit.category.id,hit.subcategory.id)}});
} 
initDictionaryForm();
function addMovement(pid,delta,type,date,note,price=0,market=''){db.movements.unshift({id:id(),product_id:pid,delta,type,date:date||today(),note:note||'',price,market})}
function closeMobileMenu(){const sidebar=$('#sidebar'),toggle=$('#mobileMenuToggle');document.body.classList.remove('menu-open');sidebar?.classList.remove('mobile-open');toggle?.setAttribute('aria-expanded','false');toggle?.setAttribute('aria-label','Abrir menu de navegação');}
function page(name){$$('.page').forEach(x=>x.classList.toggle('active',x.id==='page-'+name));$$('.nav-item').forEach(x=>x.classList.toggle('active',x.dataset.page===name));closeMobileMenu();document.body.dataset.page=name;recognition?.abort();if(name!=='silvinho')window.speechSynthesis?.cancel();if(name!=='tutorial')$('#tutorialVideo').pause();if(name==='lista')refreshList();if(name==='settings')$('#settingsBtn').blur();window.scrollTo(0,0);render()}
$$('.nav-item').forEach(b=>b.onclick=()=>page(b.dataset.page));
$('#mobileMenuToggle')?.addEventListener('click',()=>{const sidebar=$('#sidebar'),toggle=$('#mobileMenuToggle'),open=!sidebar.classList.contains('mobile-open');sidebar.classList.toggle('mobile-open',open);document.body.classList.toggle('menu-open',open);toggle.setAttribute('aria-expanded',String(open));toggle.setAttribute('aria-label',open?'Fechar menu de navegação':'Abrir menu de navegação');});
document.addEventListener('keydown',e=>{if(e.key==='Escape')closeMobileMenu();});
document.addEventListener('click',e=>{if(window.matchMedia('(max-width: 760px)').matches&&!e.target.closest('#sidebar')&&!e.target.closest('#mobileMenuToggle'))closeMobileMenu();});
$$('[data-go]').forEach(b=>b.onclick=()=>page(b.dataset.go));
$('#settingsBtn').onclick=()=>page('settings');
$('#purchaseDate').value=today();$('#moveDate').value=today();
function render(){
 renderSpending();renderBars($('#reportCategories'),categoryTotalsForPeriod($('#reportPeriod')?.value||'month'));renderPurchaseBoard();
 $('#mStock').textContent=activeProducts().filter(p=>productBalance(p.id)>0).length;
 const missing=activeProducts().filter(isMissing);$('#mLow').textContent=missing.length;
 $('#lowList').innerHTML=missing.length?missing.map(p=>`<div class="list-row"><span>${esc(cleanProductName(p.name))}</span><strong>${productBalance(p.id)<=1e-9?'Acabou':displayQty(productBalance(p.id),p.unit)}</strong></div>`).join(''):'<div class="empty">Nada em falta. Registre o consumo para o app saber o que acabou.</div>';
 renderList();renderStock();renderProductList();renderClassify();renderHistory();renderMoveSelect();refreshItemRows();renderReports();updateConnection();
}
// Em falta: abaixo do mínimo, ou já passou pela despensa e zerou.
function isMissing(p){return isLow(p)||(productBalance(p.id)<=1e-9&&db.movements.some(m=>m.product_id===p.id))}
// Tamanho impresso no nome: "500ML", "5L", "600GR", "12X200ML". Retorna em kg ou L.
function parseSize(text){
 const m=String(text||'').match(/(?:(\d+)\s*x\s*)?(\d+(?:[.,]\d+)?)\s*(kgs?|grs?|g|mls?|lts?|litros?|l)\b/i);if(!m)return null;
 const value=Number(m[2].replace(',','.'))*(m[1]?Number(m[1]):1),u=m[3].toLowerCase();if(!(value>0))return null;
 const size=u.startsWith('kg')?{kg:value}:u.startsWith('g')?{kg:value/1000}:u.startsWith('m')?{L:value/1000}:{L:value};
 return {...size,raw:Number(m[2].replace(',','.')),unit:u.startsWith('kg')?'kg':u.startsWith('g')?'g':u.startsWith('m')?'ml':'L',multi:!!m[1]};
}
// Quanto foi comprado: unidades e, quando dá para saber, peso ou volume.
function itemAmount(i,p){
 const count=num(i.count??i.quantity),content=num(i.content??1)||1,unit=i.content_unit||i.unit||'un',size=parseSize(i.description)||parseSize(p?.name);
 if(unit==='un'){const units=count*content;return {units,kg:units*(size?.kg||0),L:units*(size?.L||0),bulk:false,unsized:!size}}
 const total=count*content,kg=unit==='kg'?total:unit==='g'?total/1000:0,L=unit==='L'?total:unit==='ml'?total/1000:0;
 const bulk=content===1&&(unit==='kg'||unit==='g')&&!size; // vendido a peso: não há "unidades"
 return {units:bulk?0:count,kg,L,bulk,unsized:false};
}
const HOME_SEGMENTS=['limpeza','higiene_pessoal'];
function segmentId(name){const c=PRODUCT_DICTIONARY.categories.find(x=>x.name===name);return c?c.id:/limpeza/i.test(name||'')?'limpeza':/higiene/i.test(name||'')?'higiene_pessoal':!name||/^outros/i.test(name)?'outros':name}
function segmentKind(id){return HOME_SEGMENTS.includes(id)?'home':id==='outros'?'other':'food'}
let period='month';
const dateKey=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
const shortDate=k=>k.split('-').reverse().join('/');
function monthRange(first,last){const [y,m]=last.split('-').map(Number);return {from:first+'-01',to:dateKey(new Date(y,m,0))}}
// Intervalo escolhido e o intervalo anterior equivalente, para comparação.
function currentRange(){
 const key=$('#dashboardMonth').value||today().slice(0,7),short=k=>monthLabel(k).replace(' de ',' ');
 if(period==='quarter')return {...monthRange(shiftMonthKey(key,-2),key),label:`${short(shiftMonthKey(key,-2))} a ${short(key)}`,before:monthRange(shiftMonthKey(key,-5),shiftMonthKey(key,-3)),beforeLabel:'nos 3 meses anteriores'};
 if(period==='year'){const y=Number(key.slice(0,4));return {...monthRange(`${y}-01`,`${y}-12`),label:String(y),before:monthRange(`${y-1}-01`,`${y-1}-12`),beforeLabel:`em ${y-1}`}}
 if(period==='custom'){
  let from=$('#rangeFrom').value||today().slice(0,8)+'01',to=$('#rangeTo').value||today();if(from>to)[from,to]=[to,from];
  const a=new Date(from+'T12:00:00'),b=new Date(to+'T12:00:00'),days=Math.round((b-a)/864e5)+1,shift=(d,n)=>{const x=new Date(d);x.setDate(x.getDate()+n);return dateKey(x)};
  return {from,to,label:`${shortDate(from)} a ${shortDate(to)}`,before:{from:shift(a,-days),to:shift(a,-1)},beforeLabel:`nos ${days} dias anteriores`};
 }
 return {...monthRange(key,key),label:monthLabel(key),before:monthRange(shiftMonthKey(key,-1),shiftMonthKey(key,-1)),beforeLabel:'no mês anterior'};
}
function rangePurchases(range){return db.purchases.filter(p=>{const d=String(p.date||'').slice(0,10);return d>=range.from&&d<=range.to})}
function renderMonthly(range,purchases){
 const months=[];for(let k=range.from.slice(0,7);k<=range.to.slice(0,7)&&months.length<120;k=shiftMonthKey(k,1))months.push(k);
 const rows=months.map(k=>[k,purchases.filter(p=>String(p.date).startsWith(k)).reduce((a,p)=>a+num(p.total),0)]),max=Math.max(...rows.map(x=>x[1]),0.01);
 $('#monthlyPanel').hidden=months.length<2||!purchases.length;
 $('#monthlyBars').innerHTML=rows.map(([k,v])=>`<div class="bar-line"><span>${esc(monthLabel(k).replace(' de ',' '))}</span><div class="bar-track"><div class="bar-fill" style="width:${v/max*100}%"></div></div><span class="bar-value">${money(v)}</span></div>`).join('');
}
function spendingFor(range){
 const segments=new Map(),purchases=rangePurchases(range);let itemsTotal=0;
 for(const buy of purchases)for(const i of buy.items||[]){
  // Categoria sem subcategoria era só o padrão da lista, não uma escolha: fica em “Sem segmento”.
  const p=product(i.product_id),sid=p&&needsSegment(p)?'outros':segmentId(p?.category),spent=num(i.total);itemsTotal+=spent;
  if(!segments.has(sid))segments.set(sid,{id:sid,name:sid==='outros'?'Sem segmento':dictionaryCategory(sid)?.name||p.category,kind:segmentKind(sid),spent:0,groups:new Map()});
  const seg=segments.get(sid),name=p?.subcategory||cleanProductName(p?.name)||'Produto removido';seg.spent+=spent;
  if(!seg.groups.has(name))seg.groups.set(name,{name,kind:seg.kind,segment:seg.name,spent:0,units:0,kg:0,L:0,bulkKg:0,unsized:false,products:new Set()});
  const g=seg.groups.get(name),a=itemAmount(i,p);g.spent+=spent;g.units+=a.units;if(a.bulk)g.bulkKg+=a.kg;else{g.kg+=a.kg;g.L+=a.L}g.unsized=g.unsized||a.unsized;if(p?.subcategory)g.products.add(cleanProductName(p.name));
 }
 const list=[...segments.values()].map(x=>({...x,groups:[...x.groups.values()].sort((a,b)=>b.spent-a.spent)})).sort((a,b)=>b.spent-a.spent);
 return {segments:list,itemsTotal,fees:round2(purchases.reduce((a,p)=>a+num(p.fees),0)),discount:round2(purchases.reduce((a,p)=>a+num(p.discount),0)),total:purchases.reduce((a,p)=>a+num(p.total),0),purchases};
}
function amountText(g){
 const f=v=>Number(v.toFixed(2)).toLocaleString('pt-BR'),units=g.units>0?`${f(g.units)} un`:'',size=[];
 // Se algum item não informa o tamanho, não mostra um peso/volume incompleto.
 const kg=(g.unsized?0:g.kg)+g.bulkKg,L=g.unsized?0:g.L;if(L>0)size.push(`${f(L)} L`);if(kg>0)size.push(`${f(kg)} kg`);
 const [main,...rest]=(g.kind==='food'?[...size,units]:[units,...size]).filter(Boolean);return rest.length?`${main} (${rest.join(', ')})`:main||'';
}
let spendView='segment';const openSegments=new Set();
function groupRow(g,showSegment){return `<div class="spend-item"><div><strong>${esc(g.name)}</strong><small>${esc(showSegment?g.segment:[...g.products].join(', '))}</small></div><div class="spend-amount"><b>${amountText(g)}</b><span>${money(g.spent)}</span></div></div>`}
function shiftMonthKey(key,delta){const [y,m]=key.split('-').map(Number),d=new Date(y,m-1+delta,1);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`}
function setDashboardMonth(key){$('#dashboardMonth').value=key;$('#boardMonth').value=key;render()}
function renderSpending(){
 const range=currentRange(),data=spendingFor(range),prev=rangePurchases(range.before).reduce((a,p)=>a+num(p.total),0);
 $$('[data-period]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.period===period)));
 $('#monthNav').hidden=period==='custom';$('#dateRange').hidden=period!=='custom';renderMonthly(range,data.purchases);
 $('#monthName').textContent=range.label;$('#mPurchases').textContent=money(data.total);
 const diff=data.total-prev,notes=`${data.purchases.length} ${data.purchases.length===1?'nota':'notas'}`;
 $('#monthContext').textContent=prev&&data.total?`${notes}. ${money(Math.abs(diff))} a ${diff>=0?'mais':'menos'} que ${range.beforeLabel}.`:notes;
 $('#spendSplit').hidden=$('#receiptToggle').hidden=!data.segments.length;
 const sum=k=>data.segments.filter(s=>s.kind===k).reduce((a,s)=>a+s.spent,0);
 for(const k of ['food','home','other']){const v=sum(k);$('#spendSplit .split-bar .'+k).style.flexGrow=v;$('#spendSplit dl .'+k).hidden=k==='other'&&!v}
 $('#mFood').textContent=money(sum('food'));$('#mHome').textContent=money(sum('home'));$('#mOther').textContent=money(sum('other'));
 const pending=activeProducts().filter(needsSegment).length,alert=$('#openClassify');alert.hidden=!pending;alert.innerHTML=`${pending} ${pending===1?'produto está':'produtos estão'} sem segmento, e o gasto não cai no lugar certo. <u>Definir segmentos</u>`;
 $$('[data-spend-view]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.spendView===spendView)));
 const box=$('#spendList');
 if(!data.segments.length){
  const last=db.purchases.map(p=>String(p.date||'').slice(0,7)).filter(Boolean).sort().at(-1);
  box.innerHTML=`<div class="receipt-empty"><img src="assets/silvinho.webp" alt=""><p>Nenhuma compra em ${esc(range.label)}. Leia uma nota fiscal para ver seus gastos aqui.</p>${db.purchases.length?'':'<button type="button" class="secondary" id="openTutorial">Ver o tutorial</button>'}</div>`+(last?`<button type="button" class="secondary" id="goLastMonth">Ver ${esc(monthLabel(last))}</button>`:'');
  if($('#openTutorial'))$('#openTutorial').onclick=()=>page('tutorial');
  if($('#goLastMonth'))$('#goLastMonth').onclick=()=>{period='month';setDashboardMonth(last)};return;
 }
 const gap=round2(data.total-data.itemsTotal-data.fees+data.discount),extra=(name,hint,value)=>Math.abs(value)>=0.01?`<div class="spend-item"><div><strong>${name}</strong><small>${hint}</small></div><div class="spend-amount"><span>${value<0?'− ':''}${money(Math.abs(value))}</span></div></div>`:'';
 const gapRow=extra('Taxas','Entrega, serviço e outras',data.fees)+extra('Descontos','Cupons e promoções do pedido',-data.discount)+(Math.abs(gap)>0.02*data.purchases.length+0.005?extra('Diferença entre o valor pago e os itens','Desconto, taxa ou item não lançado',gap):'');
 if(spendView==='item'){box.innerHTML=data.segments.flatMap(s=>s.groups).sort((a,b)=>b.spent-a.spent).map(g=>groupRow(g,true)).join('')+gapRow;return;}
 const max=Math.max(data.segments[0].spent,0.01);
 box.innerHTML=data.segments.map((s,n)=>`<details class="spend-segment" data-segment="${esc(s.id)}" ${openSegments.has(s.id)||(n===0&&!openSegments.size)?'open':''}><summary><span class="spend-name">${esc(s.name)}</span><span class="spend-value">${money(s.spent)} <small>${Math.round(s.spent/(data.itemsTotal||1)*100)}%</small></span><span class="bar-track"><span class="bar-fill" style="width:${s.spent/max*100}%"></span></span></summary>${s.groups.map(g=>groupRow(g,false)).join('')}</details>`).join('')+gapRow;
 $$('#spendList details').forEach(d=>d.querySelector('summary').onclick=()=>{const id=d.dataset.segment;if(!openSegments.size)$$('#spendList details[open]').forEach(x=>openSegments.add(x.dataset.segment));if(d.open)openSegments.delete(id);else openSegments.add(id);if(!openSegments.size)openSegments.add('')});
}
// ===== Editar produto =====
const SIZE_IN_NAME=/\s*(?:\d+\s*x\s*)?\d+(?:[.,]\d+)?\s*(?:kgs?|grs?|g|mls?|lts?|litros?|l)\b/i;
let editingProduct=null;
function openProductEditor(pid){
 const p=product(pid);if(!p)return;editingProduct=pid;const size=parseSize(p.name),cat=PRODUCT_DICTIONARY.categories.find(c=>c.name===p.category),sub=cat?.subcategories.find(x=>x.name===p.subcategory);
 $('#editName').value=cleanProductName(p.name);$('#editSegment').innerHTML=segmentOptions(sub?`${cat.id}/${sub.id}`:'');segmentButton($('#editSegment'),{name:()=>$('#editName').value});
 $('#editSize').value=size&&!size.multi?size.raw:'';$('#editSizeUnit').value=size&&!size.multi?size.unit:['L','ml'].includes(p.unit)?'ml':'g';$('#editMin').value=num(p.min);$('#editMinUnit').textContent=`(${p.unit})`;
 $('#editFeedback').textContent='';$('#productEditor').showModal();
}
// O tamanho fica no nome (ex.: "AGUA CRYSTAL 500ML"): é dele que saem os litros e quilos dos Gastos e do Silvinho.
function nameWithSize(name,size,unit){
 const base=name.replace(/\s+/g,' ').trim();if(!(size>0))return base;const label=`${String(size).replace('.',',')}${unit.toUpperCase()}`;
 return parseSize(base)?base.replace(SIZE_IN_NAME,' '+label).replace(/\s+/g,' ').trim():`${base} ${label}`;
}
async function saveProductEdit(){
 const p=product(editingProduct);if(!p)return;const say=t=>$('#editFeedback').textContent=t;
 if(!cloudReady||!supabaseClient)return say('Entre na sua conta antes de salvar.');
 const typed=$('#editName').value.trim(),size=num($('#editSize').value),unit=$('#editSizeUnit').value,min=num($('#editMin').value),segment=$('#editSegment').value;
 if(!typed)return say('Informe o nome.');if(size<0||min<0)return say('Use números positivos.');
 if(size>0&&p.unit!=='un'&&normalizedQuantity(p,1,size,unit)===null)return say(`Este produto é controlado em ${p.unit}. Informe o tamanho em ${['kg','g'].includes(p.unit)?'kg ou g':'L ou ml'}.`);
 const name=nameWithSize(typed,size,unit).slice(0,120),twin=activeProducts().find(x=>x.id!==p.id&&receiptText(x.name)===receiptText(name));
 if(twin)return say(`Já existe “${cleanProductName(twin.name)}”. Para juntar os dois, use Unificar.`);
 const change={name,min_stock:min};
 if(segment){const [cid,sid]=segment.split('/');Object.assign(change,{category:dictionaryCategory(cid).name,subcategory:dictionarySubcategoryName(cid,sid),category_status:'confirmed',category_source:'manual'})}
 if(size>0&&p.unit!=='un')Object.assign(change,{pack_size:size,pack_unit:unit});
 const button=$('#saveEdit');button.disabled=true;
 try{
  const {error}=await supabaseClient.from('products').update(change).eq('id',p.id).eq('household_id',activeHousehold);if(error)throw error;
  p.name=name;p.min=min;if(segment){p.category=change.category;p.subcategory=change.subcategory;p.categoryStatus='confirmed'}if(change.pack_size){p.pack_size=size;p.pack_unit=unit}
  localStorage.setItem(KEY,JSON.stringify(db));$('#productEditor').close();render();toast('Produto atualizado.');
 }catch(err){console.error(err);say('Não consegui salvar: '+err.message)}finally{button.disabled=false}
}
$('#productEditorForm').onsubmit=e=>{e.preventDefault();saveProductEdit()};
$('#cancelEdit').onclick=()=>$('#productEditor').close();
// Segmentos: produtos sem subcategoria ainda não foram classificados de verdade.
const classifyExtra=new Set();
function needsSegment(p){return !p.subcategory||segmentId(p.category)==='outros'}
function segmentOptions(selected){return '<option value="">Escolha...</option>'+PRODUCT_DICTIONARY.categories.filter(c=>c.id!=='outros').map(c=>`<optgroup label="${esc(c.name)}">${c.subcategories.map(x=>`<option value="${esc(c.id+'/'+x.id)}" ${selected===c.id+'/'+x.id?'selected':''}>${esc(x.name)}</option>`).join('')}</optgroup>`).join('')}
// ===== Busca de segmento =====
// O campo continua sendo um <select> (guarda o valor); a pessoa toca num botão e escolhe digitando.
const SEGMENTS=PRODUCT_DICTIONARY.categories.filter(c=>c.id!=='outros').flatMap(c=>c.subcategories.map(x=>({value:`${c.id}/${x.id}`,name:x.name,category:c.name,aliases:(x.aliases||[]).map(a=>a.trim())})));
const searchWords=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim().split(' ').filter(w=>w&&!['de','do','da','dos','das','e','em','com'].includes(w));
function searchSegments(text){
 const plain=String(text||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim(),typed=searchWords(plain).length?searchWords(plain):plain?[plain]:[];
 if(!typed.length)return SEGMENTS.map(s=>({...s}));
 const starts=t=>{const w=searchWords(t);return typed.every(k=>w.some(x=>x.startsWith(k)))},near=t=>typed.every(k=>k.length>=4&&searchWords(t).some(x=>editDistance(x.slice(0,k.length),k)<=1||editDistance(x.slice(0,k.length+1),k)<=1));
 const out=[];
 for(const s of SEGMENTS){
  const first=searchWords(s.name)[0]||'',alias=s.aliases.find(a=>searchWords(a)[0]?.startsWith(typed[0])&&starts(a))||s.aliases.find(starts);
  const rank=typed.length===1&&first.startsWith(typed[0])?0:starts(s.name)?1:alias?searchWords(alias)[0].startsWith(typed[0])?2:3:plain.length>2&&starts(s.category)?4:near(s.name)?5:s.aliases.some(near)?6:9;
  if(rank<9)out.push({...s,rank,hint:rank===2||rank===3?alias:rank===6?s.aliases.find(near):''});
 }
 if(!out.length&&typed.length>1)return searchSegments(typed[0]);
 const best=out.filter(s=>s.rank<5);return (best.length?best:out).sort((a,b)=>a.rank-b.rank);
}
let segmentPick=null;
function openSegmentPicker({title,current,suggestion,done}){
 segmentPick=done;$('#segmentTitle').textContent=title?`Segmento de ${title}`:'Escolher segmento';const input=$('#segmentSearch');input.value='';
 const draw=()=>{
  const typed=input.value.trim(),found=searchSegments(typed),option=s=>`<button type="button" role="option" data-segment="${esc(s.value)}" aria-selected="${s.value===current}"><strong>${esc(s.name)}</strong><small>${esc(s.hint&&!plainText(s.name).includes(plainText(s.hint))?`Inclui ${s.hint}. ${s.category}`:s.category)}</small></button>`;
  let html='';
  if(typed)html=found.map(option).join('')||`<p class="empty">Nada parecido com “${esc(typed)}”. Tente outra palavra, como o tipo do produto.</p>`;
  else{const hint=SEGMENTS.find(s=>s.value===suggestion);html=(hint&&hint.value!==current?`<h3>Sugestão</h3>${option(hint)}`:'')+PRODUCT_DICTIONARY.categories.filter(c=>c.id!=='outros').map(c=>`<h3>${esc(c.name)}</h3>${found.filter(s=>s.category===c.name).map(s=>option({...s,category:''})).join('')}`).join('')}
  $('#segmentResults').innerHTML=html;$('#segmentResults').scrollTop=0;
  $$('#segmentResults [data-segment]').forEach(b=>b.onclick=()=>{const pick=segmentPick;$('#segmentPicker').close();pick?.(b.dataset.segment)});
 };
 input.oninput=draw;draw();$('#segmentPicker').showModal();input.focus();
}
$('#segmentForm').onsubmit=e=>{e.preventDefault();$('#segmentResults [data-segment]')?.click()};
$('#closeSegment').onclick=()=>$('#segmentPicker').close();$('#segmentPicker').addEventListener('close',()=>{segmentPick=null});
// Troca o <select> (ou o par categoria + subcategoria) pelo botão de busca.
function segmentButton(select,{sub=null,name=()=>''}={}){
 let b=select.previousElementSibling;if(!b?.matches?.('.segment-button')){b=document.createElement('button');b.type='button';b.className='segment-button';select.before(b);select.hidden=true}
 const value=()=>sub?(select.value&&sub.value&&select.value!=='outros'?`${select.value}/${sub.value}`:''):select.value;
 const show=()=>{const s=SEGMENTS.find(x=>x.value===value());b.textContent=s?s.name:'Buscar segmento';b.classList.toggle('blank',!s)};
 b.onclick=()=>{const hit=dictionarySuggest(name());openSegmentPicker({title:cleanProductName(name()),current:value(),suggestion:hit?`${hit.category.id}/${hit.subcategory.id}`:'',done:v=>{
  if(sub){const [cid,sid]=v.split('/');select.value=cid;select.dispatchEvent(new Event('change'));sub.value=sid}else select.value=v;
  select.dispatchEvent(new Event('segment'));show();b.focus();
 }})};
 show();return show;
}
const syncProductSegment=segmentButton($('#pCategory'),{sub:$('#pSubcategory'),name:()=>$('#pName').value});
$('#pName').addEventListener('change',syncProductSegment);$('#productForm').addEventListener('reset',()=>setTimeout(()=>{$('#pCategory').dispatchEvent(new Event('change'));syncProductSegment()}));
function renderClassify(){
 const list=activeProducts().filter(p=>needsSegment(p)||classifyExtra.has(p.id)),chosen=new Map($$('#classifyList select').map(x=>[x.dataset.classify,x.value]));
 $('#classifyPanel').hidden=!list.length;
 $('#classifyList').innerHTML=list.map(p=>{
  const cat=PRODUCT_DICTIONARY.categories.find(c=>c.name===p.category),sub=cat?.subcategories.find(x=>x.name===p.subcategory),hit=dictionarySuggest(p.name);
  const value=chosen.get(p.id)||(sub&&cat.id!=='outros'?`${cat.id}/${sub.id}`:hit&&hit.category.id!=='outros'?`${hit.category.id}/${hit.subcategory.id}`:'');
  return `<label>${esc(cleanProductName(p.name))}<select data-classify="${p.id}">${segmentOptions(value)}</select></label>`}).join('');
 $$('#classifyList select').forEach(x=>segmentButton(x,{name:()=>product(x.dataset.classify)?.name||''}));
}
async function saveClassify(){
 if(!cloudReady||!supabaseClient)return toast('Entre na residência antes de salvar.');
 const changes=$$('#classifyList select').filter(x=>x.value);if(!changes.length)return toast('Escolha o segmento de pelo menos um produto.');
 const button=$('#saveClassify');button.disabled=true;let saved=0;
 try{
  for(const x of changes){
   const [cid,sid]=x.value.split('/'),cat=dictionaryCategory(cid),sub=dictionarySubcategoryName(cid,sid),p=product(x.dataset.classify);if(!p)continue;
   const {error}=await supabaseClient.from('products').update({category:cat.name,subcategory:sub,category_status:'confirmed',category_source:'manual'}).eq('id',p.id).eq('household_id',activeHousehold);
   if(error)throw error;
   p.category=cat.name;p.subcategory=sub;p.categoryStatus='confirmed';classifyExtra.delete(p.id);saved++;
  }
  toast(`${saved} ${saved===1?'produto classificado':'produtos classificados'}. Os gastos já foram atualizados.`);
 }catch(err){console.error(err);toast(`Salvei ${saved}, mas houve falha: ${err.message}`);}
 finally{button.disabled=false;localStorage.setItem(KEY,JSON.stringify(db));render();}
}
function monthLabel(key){if(!key)return '';const [y,m]=key.split('-').map(Number);return new Date(y,m-1,1).toLocaleDateString('pt-BR',{month:'long',year:'numeric'});}
function monthPurchases(key){return db.purchases.filter(p=>String(p.date||'').slice(0,7)===key).sort((a,b)=>String(b.date).localeCompare(String(a.date)));}
function renderPurchaseBoard(){const input=$('#boardMonth');if(!input)return;const key=input.value||$('#dashboardMonth')?.value||today().slice(0,7);if(input.value!==key)input.value=key;const purchases=monthPurchases(key),total=purchases.reduce((a,p)=>a+num(p.total),0);$('#boardTotal').textContent=money(total);$('#boardCount').textContent=purchases.length;$('#boardMarkets').textContent=new Set(purchases.map(p=>p.market||'Não informado')).size;$('#boardSummary').textContent=purchases.length?'':'Nenhuma compra neste mês.';const weeks=Array.from({length:5},(_,i)=>[]);purchases.forEach(p=>{const day=Number(String(p.date||'').slice(8,10))||1;weeks[Math.min(4,Math.floor((day-1)/7))].push(p)});$('#purchaseKanban').innerHTML=weeks.map((items,i)=>`<section class="kanban-column"><header><strong>Semana ${i+1}</strong><span>${money(items.reduce((a,p)=>a+num(p.total),0))}</span></header><div class="kanban-cards">${items.length?items.map(p=>`<article class="purchase-card"><div class="purchase-card-top"><strong>${esc(p.market||'Estabelecimento não informado')}</strong><span>${String(p.date||'').split('-').reverse().join('/')}</span></div><b>${money(p.total)}</b><small>${(p.items||[]).length} ${(p.items||[]).length===1?'item':'itens'}</small>${num(p.fees)||num(p.discount)?`<small>Itens ${money(purchaseItemsSum(p))} ${adjustText(p.fees,p.discount)}</small>`:''}${p.note?`<small>${esc(p.note)}</small>`:''}<button type="button" class="text-btn adjust" data-adjust-purchase="${esc(p.id)}">Ajustar valor pago</button><button type="button" class="text-btn" data-delete-purchase="${esc(p.id)}">Excluir compra</button></article>`).join(''):'<p class="kanban-empty">Nenhuma compra nesta semana.</p>'}</div></section>`).join('');$$('[data-adjust-purchase]').forEach(b=>b.onclick=()=>openPaidEditor(b.dataset.adjustPurchase));$$('[data-delete-purchase]').forEach(b=>b.onclick=()=>deletePurchase(b.dataset.deletePurchase));}
async function deletePurchase(purchaseId){
 const p=db.purchases.find(x=>x.id===purchaseId);if(!p)return;
 if(!cloudReady||!supabaseClient)return toast('Conecte-se ao Supabase antes de excluir.');
 if(!confirm(`Excluir a compra de ${money(p.total)} em “${p.market}” (${String(p.date).split('-').reverse().join('/')})?\n\nAs entradas de estoque dela também serão removidas. Se parte já foi consumida, o saldo pode ficar negativo. Esta ação não pode ser desfeita.`))return;
 const {error}=await supabaseClient.rpc('delete_purchase_with_stock',{p_purchase_id:purchaseId});
 if(error){console.error(error);return toast('Não foi possível excluir: '+error.message+'. Verifique se a migração v0.9.4 foi executada no Supabase.');}
 await loadCloudData();toast('Compra excluída e estoque ajustado.');
}
function categoryTotalsForPeriod(period){let out={};const now=new Date();db.purchases.filter(p=>{let d=new Date(p.date+'T12:00:00');if(period==='all')return true;if(period==='year')return d.getFullYear()===now.getFullYear();if(period==='quarter')return d.getFullYear()===now.getFullYear()&&Math.floor(d.getMonth()/3)===Math.floor(now.getMonth()/3);return p.date?.startsWith(today().slice(0,7))}).forEach(p=>(p.items||[]).forEach(i=>{let pr=product(i.product_id);if(pr)out[pr.category]=(out[pr.category]||0)+num(i.total)}));return out}
function renderBars(el,obj){if(!el)return;let entries=Object.entries(obj).sort((a,b)=>b[1]-a[1]);if(!entries.length){el.classList.add('empty');el.textContent='Sem dados para o período selecionado.';return}el.classList.remove('empty');let max=Math.max(...entries.map(x=>x[1]),1);el.innerHTML=entries.map(([k,v])=>`<div class="bar-line"><span>${esc(k)}</span><div class="bar-track"><div class="bar-fill" style="width:${v/max*100}%"></div></div><span class="bar-value">${money(v)}</span></div>`).join('')}
// 'food', 'home' ou 'other'. Produto sem segmento usa a sugestão do dicionário, se houver uma só.
function productKind(p){const id=segmentId(p.category);return segmentKind(id==='outros'?dictionarySuggest(p.name)?.category.id||'outros':id)}
// Arquivo que a despensa da Calculadora de Déficit Calórico sabe ler. Só leva o que tem saldo.
function pantryExport(){
 const items=activeProducts().filter(p=>productBalance(p.id)>1e-9&&productKind(p)!=='home').map(p=>({name:cleanProductName(p.name),brand:p.brand||'',quantity:Number(productBalance(p.id).toFixed(3)),unit:p.unit,category:p.category||'',subcategory:p.subcategory||'',classified:productKind(p)==='food'}));
 return{app:'despensa-ai',type:'pantry',version:1,generated_at:new Date().toISOString(),items};
}
function exportPantryJson(){
 const data=pantryExport(),loose=data.items.filter(i=>!i.classified).length;
 if(!data.items.length)return toast('Não há alimentos com saldo na despensa.');
 download(JSON.stringify(data,null,1),`despensa-alimentos-${today()}.json`,'application/json');
 toast(`Arquivo gerado com ${data.items.length} ${data.items.length===1?'item':'itens'}.${loose?` ${loose} sem segmento: confira ao carregar.`:''}`);
}
function renderStock(){let q=($('#stockSearch')?.value||'').toLowerCase(),f=$('#stockFilter')?.value||'all';let arr=activeProducts().filter(p=>p.name.toLowerCase().includes(q));arr=arr.filter(p=>f==='low'?isLow(p):f==='positive'?productBalance(p.id)>0:f==='food'?productKind(p)==='food':true);$('#stockRows').innerHTML=arr.map(p=>{let bal=productBalance(p.id),low=isLow(p);return `<tr><td><strong>${esc(cleanProductName(p.name))}</strong><br><small>${esc(p.brand||'')}</small></td><td>${esc(p.category)}</td><td>${displayQty(bal,p.unit)}</td><td>${displayQty(num(p.min),p.unit)}</td><td>${p.unit}</td><td><span class="pill ${low||bal<=0?'warn':''}">${low?'Repor':bal<=0?'Sem estoque':'Em estoque'}</span></td><td>${bal>1e-9?`<button class="text-btn" data-out="${p.id}">Dar baixa</button>`:''} ${listItemOf(p.id)?'<small>Na lista</small>':`<button class="text-btn" data-to-list="${p.id}">Pôr na lista</button>`}</td></tr>`}).join('')||'<tr><td colspan="7">Nenhum produto encontrado.</td></tr>';$$('[data-to-list]').forEach(b=>b.onclick=()=>addProductsToList([product(b.dataset.toList)]));$$('[data-out]').forEach(b=>b.onclick=()=>{page('consumo');$('#moveType').value='consumption';renderMoveSelect();$('#moveProduct').value=b.dataset.out;resetMoveAmount()})}
function productSimilarity(a,b){
 const clean=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\b(codigo|cod|ref)\s*:?\s*[a-z0-9-]+/g,' ').replace(/\b\d+(?:[.,]\d+)?\s*(?:g|kg|ml|l)\b/g,' ').replace(/[^a-z0-9]+/g,' ').trim();
 const ta=clean(a).split(/\s+/).filter(x=>x.length>=3),tb=clean(b).split(/\s+/).filter(x=>x.length>=3);if(!ta.length||!tb.length)return 0;
 const hit=ta.filter(x=>tb.some(y=>x===y||(x.length>=4&&y.length>=4&&(x.startsWith(y)||y.startsWith(x))))).length;
 return hit/ta.length;
}
async function mergeCatalogProduct(sourceId){
 const source=product(sourceId);if(!source||source.archived)return;
 const choices=activeProducts().filter(p=>p.id!==sourceId&&p.unit===source.unit);
 if(!choices.length)return toast('Não há outro produto ativo com a mesma unidade-base para unificar.');
 const menu=choices.map((p,i)=>`${i+1}. ${p.name} — ${p.unit} — saldo ${displayQty(productBalance(p.id),p.unit)}`).join('\n');
 const answer=prompt(`Unificar “${source.name}” com qual produto?\n\n${menu}\n\nDigite o número do cadastro que será mantido:`);
 if(answer===null)return;const index=Number(answer)-1;if(!Number.isInteger(index)||index<0||index>=choices.length)return toast('Seleção inválida. Nenhuma alteração foi feita.');
 const target=choices[index];if(!confirm(`Confirma unificar “${source.name}” em “${target.name}”? Compras e movimentações serão vinculadas ao produto mantido. O histórico será preservado e o cadastro antigo ficará arquivado.`))return;
 if(!cloudReady||!supabaseClient)return toast('Conecte-se ao Supabase antes de unificar produtos.');
 const {error}=await supabaseClient.rpc('merge_catalog_products',{p_source_id:source.id,p_target_id:target.id});
 if(error){console.error(error);return toast('Não foi possível unificar: '+error.message+'. Verifique se a migração v0.8.3 foi executada no Supabase.');}
 await loadCloudData();toast('Produtos unificados. Histórico e movimentações preservados.');
}
async function archiveCatalogProduct(pid){
 const p=product(pid);if(!p||p.archived)return;
 const balance=productBalance(pid);if(Math.abs(balance)>0.000001)return toast('Este produto possui saldo de '+displayQty(balance,p.unit)+'. Para não ocultar estoque, unifique-o com outro produto antes de arquivar.');
 if(!cloudReady||!supabaseClient)return toast('Conecte-se ao Supabase antes de arquivar.');if(!confirm(`Arquivar “${p.name}”? O cadastro sairá das novas compras e do estoque ativo. O histórico será preservado.`))return;
 const {error}=await supabaseClient.from('products').update({archived_at:new Date().toISOString()}).eq('id',pid).eq('household_id',activeHousehold);
 if(error){console.error(error);return toast('Falha ao arquivar: '+error.message+'. Verifique a migração v0.8.3.');}
 p.archived=true;p.archived_at=new Date().toISOString();localStorage.setItem(KEY,JSON.stringify(db));render();toast('Produto arquivado; histórico preservado.');
}
async function restoreCatalogProduct(pid){
 const p=product(pid);if(!p||p.merged_into_id)return;if(!cloudReady||!supabaseClient)return toast('Conecte-se ao Supabase antes de reativar.');
 const {error}=await supabaseClient.from('products').update({archived_at:null}).eq('id',pid).eq('household_id',activeHousehold);
 if(error)return toast('Falha ao reativar produto: '+error.message);
 p.archived=false;p.archived_at=null;localStorage.setItem(KEY,JSON.stringify(db));render();toast('Produto reativado.');
}
function renderProductList(){
 const active=activeProducts(),archived=db.products.filter(p=>p.archived);
 $('#productCount').textContent=`${active.length} ativos`;
 const rows=active.map(p=>{
  const candidates=active.filter(x=>x.id!==p.id&&x.unit===p.unit).map(x=>({p:x,score:Math.max(productSimilarity(p.name,x.name),productSimilarity((p.name+' '+p.brand),(x.name+' '+x.brand)))})).filter(x=>x.score>=.72).sort((a,b)=>b.score-a.score);
  const hint=candidates.length?`<small class="duplicate-hint">Possível duplicidade: ${esc(candidates[0].p.name)} (${Math.round(candidates[0].score*100)}% de semelhança)</small>`:'';
  return `<div class="product-manager-row"><div class="product-manager-main"><strong>${esc(cleanProductName(p.name))}</strong><small>${esc(needsSegment(p)?'Sem segmento':p.subcategory+', '+p.category)}${p.brand?'. '+esc(p.brand):''}</small><small>Em estoque: ${displayQty(productBalance(p.id),p.unit)}</small>${hint}</div><div class="product-manager-actions"><button type="button" class="secondary" data-edit="${p.id}">Editar</button><button type="button" class="secondary" data-merge="${p.id}">Unificar</button><button type="button" class="danger-outline" data-archive="${p.id}">Arquivar</button></div></div>`;
 }).join('');
 const old=archived.map(p=>`<div class="product-manager-row archived-product"><div class="product-manager-main"><strong>${esc(p.name)}</strong><small>Arquivado${p.merged_into_id?' · unificado com '+esc(product(p.merged_into_id)?.name||'produto ativo'):''}</small></div><div class="product-manager-actions"><button type="button" class="secondary" data-restore="${p.id}" ${p.merged_into_id?'disabled':''}>Reativar</button></div></div>`).join('');
 $('#productList').innerHTML=(rows||'<div class="empty">Nenhum produto ativo.</div>')+(archived.length?`<details class="archived-products"><summary>Produtos arquivados (${archived.length})</summary>${old}</details>`:'');
 $$('[data-edit]').forEach(b=>b.onclick=()=>openProductEditor(b.dataset.edit));
 $$('[data-merge]').forEach(b=>b.onclick=()=>mergeCatalogProduct(b.dataset.merge));
 $$('[data-archive]').forEach(b=>b.onclick=()=>archiveCatalogProduct(b.dataset.archive));
 $$('[data-restore]').forEach(b=>b.onclick=()=>restoreCatalogProduct(b.dataset.restore));
}
// Nas saídas, lista só o que tem em estoque, com o saldo ao lado.
function renderMoveSelect(){
 const s=$('#moveProduct'),old=s.value,adding=$('#moveType').value==='adjustment_in',list=activeProducts().filter(p=>adding||productBalance(p.id)>1e-9).sort((a,b)=>cleanProductName(a.name).localeCompare(cleanProductName(b.name),'pt-BR'));
 s.innerHTML=`<option value="">${list.length?'Selecione...':'Nada em estoque'}</option>`+list.map(p=>`<option value="${p.id}">${esc(cleanProductName(p.name))} (${qtyText(productBalance(p.id),p.unit)})</option>`).join('');
 if(list.some(p=>p.id===old))s.value=old;updateMovePreview();
}
// Uma embalagem, na unidade do estoque. Produto vendido a peso não tem embalagem.
function onePackage(p){
 if(p.unit==='un')return 1;
 const size=parseSize(p.name),value=size&&!size.multi?normalizedQuantity(p,1,size.raw,size.unit):null;if(value>0)return value;
 const pack=num(p.pack_size);if(!(pack>0)||(p.pack_unit==='kg'&&!Number.isInteger(pack)))return null;
 return normalizedQuantity(p,1,pack,p.pack_unit);
}
// Base da fração: 1 embalagem quando há mais de uma; senão, o que resta.
function fractionBases(p){const all=productBalance(p.id),pack=onePackage(p);return {all,pack:pack&&all>pack+1e-9?pack:null}}
function fractionOf(p,fraction,useAll=false){
 const b=fractionBases(p),base=!useAll&&b.pack?b.pack:b.all;
 return base===b.all&&fraction===1?b.all:Number((base*fraction).toFixed(3));
}
let moveFraction=null,moveBaseAll=false;
function resetMoveAmount(){moveFraction=null;moveBaseAll=false;$('#moveQty').value='';updateMovePreview()}
function moveQuantity(){
 const p=product($('#moveProduct').value);if(!p)return 0;
 return $('#moveType').value==='adjustment_in'||moveFraction==='other'?num($('#moveQty').value):moveFraction?fractionOf(p,moveFraction,moveBaseAll):0;
}
function updateMovePreview(){
 const p=product($('#moveProduct').value),adding=$('#moveType').value==='adjustment_in',typed=adding||moveFraction==='other';
 $('#fractionField').hidden=!p||adding;$('#moveQtyLabel').hidden=!p||!typed;$('#moveUnitText').textContent=p?`(${p.unit})`:'';
 $$('[data-fraction]').forEach(b=>b.setAttribute('aria-pressed',String(String(moveFraction)===String(b.dataset.fraction==='other'?'other':Number(b.dataset.fraction)))));
 const bases=p?fractionBases(p):null;$('#fractionBase').hidden=!bases?.pack||moveFraction==='other';
 if(bases?.pack){const [a,b]=$$('[data-base]');a.textContent=`De 1 ${p.unit==='un'?'unidade':'embalagem'}${p.unit==='un'?'':` (${qtyText(bases.pack,p.unit)})`}`;b.textContent=`De tudo (${qtyText(bases.all,p.unit)})`;a.setAttribute('aria-pressed',String(!moveBaseAll));b.setAttribute('aria-pressed',String(moveBaseAll))}
 const q=moveQuantity(),box=$('#movePreview');box.hidden=!p||!(q>0);if(box.hidden)return;
 const left=productBalance(p.id)+(adding?q:-q);
 box.innerHTML=left<-1e-9?`Só tem <b>${qtyText(productBalance(p.id),p.unit)}</b> em estoque.`:`${adding?'Entram':'Saem'} <b>${qtyText(q,p.unit)}</b>. ${left<=1e-9?'Acaba.':`Ficam <b>${qtyText(left,p.unit)}</b>.`}`;
}
function renderHistory(){$('#movementHistory').innerHTML=tableMoves(db.movements)}
function tableMoves(arr){return `<table><thead><tr><th>Data</th><th>Produto</th><th>Tipo</th><th>Quantidade</th><th>Observação</th></tr></thead><tbody>${arr.map(m=>{let p=product(m.product_id);return `<tr><td>${m.date?shortDate(m.date):''}</td><td>${esc(cleanProductName(p?.name)||'Produto removido')}</td><td>${typeName(m.type)}</td><td>${m.delta>0?'+':''}${displayQty(m.delta,p?.unit||'un')}</td><td>${esc(m.note||m.market||'—')}</td></tr>`}).join('')||'<tr><td colspan="5">Nenhuma movimentação registrada.</td></tr>'}</tbody></table>`}
function typeName(t){return ({purchase:'Compra',consumption:'Consumo',loss:'Perda / descarte',adjustment:'Ajuste'})[t]||t}
function renderReports(){let period=$('#reportPeriod')?.value||'month',purchases=db.purchases.filter(p=>{let d=new Date(p.date+'T12:00:00'),n=new Date();if(period==='all')return true;if(period==='year')return d.getFullYear()===n.getFullYear();if(period==='quarter')return d.getFullYear()===n.getFullYear()&&Math.floor(d.getMonth()/3)===Math.floor(n.getMonth()/3);return p.date?.startsWith(today().slice(0,7))});$('#rPurchases').textContent=money(purchases.reduce((a,p)=>a+num(p.total),0));$('#rConsumed').textContent=db.movements.filter(m=>m.type==='consumption'&&inPeriod(m.date,period)).length;$('#rMarkets').textContent=new Set(purchases.map(p=>p.market)).size;let mk={};purchases.forEach(p=>mk[p.market]=(mk[p.market]||0)+num(p.total));$('#reportMarkets').innerHTML=Object.entries(mk).sort((a,b)=>b[1]-a[1]).map(([k,v])=>`<div class="list-row"><span>${esc(k)}</span><strong>${money(v)}</strong></div>`).join('')||'<div class="empty">Sem compras no período.</div>'}
function inPeriod(date,period){let d=new Date(date+'T12:00:00'),n=new Date();return period==='all'||(period==='year'?d.getFullYear()===n.getFullYear():period==='quarter'?d.getFullYear()===n.getFullYear()&&Math.floor(d.getMonth()/3)===Math.floor(n.getMonth()/3):date?.startsWith(today().slice(0,7)))}
function esc(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
$('#productForm').onsubmit=async e=>{e.preventDefault();let name=$('#pName').value.trim();if(!name)return;if(!cloudReady||!activeHousehold)return toast('Nuvem indisponível: entre na conta e confirme a residência antes de cadastrar.');if(activeProducts().some(p=>p.name.toLowerCase()===name.toLowerCase()))return toast('Esse produto já está cadastrado.');const near=activeProducts().map(p=>({p,score:productSimilarity(name,p.name)})).filter(x=>x.score>=.72).sort((a,b)=>b.score-a.score)[0];if(near&&!confirm(`Possível duplicidade: “${near.p.name}” (${Math.round(near.score*100)}% de semelhança). Deseja cadastrar outro produto mesmo assim?`))return;let unit=$('#pUnit').value,pu=$('#pPackUnit').value;const categoryId=$('#pCategory').value,subcategoryId=$('#pSubcategory').value,category=dictionaryCategory(categoryId);if(!category)return toast('Selecione uma categoria válida.');const subcategory=dictionarySubcategoryName(categoryId,subcategoryId);let p={id:id(),name,brand:$('#pBrand').value,category:category.name,subcategory,categoryId,subcategoryId,categoryStatus:subcategory?'confirmed':'pending',categorySource:'manual',unit,pack_size:num($('#pPack').value),pack_unit:pu,min:num($('#pMin').value),barcode:$('#pBarcode').value};let {error}=await supabaseClient.from('products').insert({id:p.id,household_id:activeHousehold,name:p.name,brand:p.brand||null,category:p.category,subcategory:p.subcategory||null,category_status:p.categoryStatus,category_source:'manual',base_unit:p.unit,pack_size:p.pack_size,pack_unit:p.pack_unit,min_stock:p.min,barcode:p.barcode||null});if(error){console.error(error);return toast('Não foi possível salvar na nuvem: '+error.message);}db.products.push(p);localStorage.setItem(KEY,JSON.stringify(db));render();e.target.reset();$('#pPack').value=1;$('#pMin').value=0;$('#pSubcategory').innerHTML=dictionarySubcategoryOptions($('#pCategory').value);toast('Produto salvo no Supabase.');};
$('#moveProduct').onchange=resetMoveAmount;
$('#moveType').onchange=()=>{renderMoveSelect();resetMoveAmount()};
$('#moveQty').oninput=updateMovePreview;
$$('[data-fraction]').forEach(b=>b.onclick=()=>{moveFraction=b.dataset.fraction==='other'?'other':Number(b.dataset.fraction);updateMovePreview();if(moveFraction==='other')$('#moveQty').focus()});
$$('[data-base]').forEach(b=>b.onclick=()=>{moveBaseAll=b.dataset.base==='all';updateMovePreview()});
$('#movementForm').onsubmit=async e=>{e.preventDefault();let pid=$('#moveProduct').value,p=product(pid),q=moveQuantity(),choice=$('#moveType').value,out=choice!=='adjustment_in',t=choice.startsWith('adjustment')?'adjustment':choice;if(!p)return;if(q<=0)return $('#moveFeedback').textContent='Escolha quanto saiu ou informe a quantidade.';const sendButton=e.target.querySelector('[type=submit]');if(sendButton.disabled)return;const wasListed=!!listItemOf(pid);if(!cloudReady||!activeHousehold)return $('#moveFeedback').textContent='Nuvem indisponível. Faça login e confirme a residência.';if(out&&q>productBalance(pid)+1e-9)return $('#moveFeedback').textContent='Saldo insuficiente. Confira o estoque antes de registrar a saída.';let delta=out?-q:q;let row={household_id:activeHousehold,product_id:pid,movement_type:t,quantity_delta:delta,unit:p.unit,note:$('#moveNote').value||null,moved_at:$('#moveDate').value||today(),created_by:(await supabaseClient.auth.getUser()).data.user.id};sendButton.disabled=true;let error;try{({error}=await supabaseClient.from('stock_movements').insert(row))}catch(err){error=err}finally{sendButton.disabled=false}if(error)return $('#moveFeedback').textContent='Falha ao gravar na nuvem: '+error.message;addMovement(pid,delta,t,$('#moveDate').value,$('#moveNote').value);localStorage.setItem(KEY,JSON.stringify(db));e.target.reset();$('#moveDate').value=today();render();resetMoveAmount();$('#moveFeedback').textContent=`${out?'Saíram':'Entraram'} ${qtyText(q,p.unit)} de ${cleanProductName(p.name)}. ${productBalance(pid)<=1e-9?'Acabou.':`Ficam ${qtyText(productBalance(pid),p.unit)}.`}`;toast('Estoque atualizado.');await loadList();render();offerNoRestock($('#moveFeedback'),pid,wasListed)};
// Mantém a lista de produtos das linhas já abertas igual ao catálogo atual.
function refreshItemRows(){$$('#purchaseItems .it-product').forEach(s=>{const old=s.value;s.innerHTML='<option value="">Produto...</option>'+activeProducts().map(p=>`<option value="${p.id}">${esc(p.name)}</option>`).join('');if(old&&product(old)&&!product(old).archived)s.value=old})}
function itemRow(){
 const opts=activeProducts().map(p=>`<option value="${p.id}">${esc(p.name)}</option>`).join('');
 const row=document.createElement('article');row.className='purchase-item';
 row.innerHTML=`<label class="wide">Produto<select class="it-product"><option value="">Produto...</option>${opts}</select></label><label>Quantidade<input class="it-count" type="number" inputmode="decimal" min=".001" step=".001" value="1"></label><label>Conteúdo<input class="it-pack" type="number" inputmode="decimal" min=".001" step=".001" value="1"></label><label>Unidade<select class="it-unit"><option>kg</option><option>g</option><option>L</option><option>ml</option><option>un</option></select></label><label>Preço unit. (R$)<input class="it-price" type="number" inputmode="decimal" min="0" step=".01" placeholder="0,00"></label><label>Total pago (R$)<input class="it-total" type="number" inputmode="decimal" min="0" step=".01" placeholder="0,00" title="Total pago, já com desconto"></label><button type="button" class="text-btn remove-item">Remover</button>`;
 const q=c=>row.querySelector(c);
 q('.it-product').onchange=()=>{const p=product(q('.it-product').value);if(p){q('.it-pack').value=p.pack_size;q('.it-unit').value=p.pack_unit}};
 const recalc=()=>{q('.it-total').value=round2(num(q('.it-count').value)*num(q('.it-price').value)).toFixed(2);updatePurchaseSum()};
 q('.it-count').oninput=recalc;q('.it-price').oninput=recalc;q('.it-total').oninput=updatePurchaseSum;
 q('.remove-item').onclick=()=>{row.remove();addItemIfEmpty();updatePurchaseSum()};
 return row;
}
// ===== Taxas, descontos e valor pago =====
// Conta do pedido: itens + taxas − descontos. Se a pessoa digitar o valor pago, ele manda, e a sobra vira aviso.
function paidMath(sum,fees,discount,typed){
 const auto=round2(num(sum)+num(fees)-num(discount)),given=String(typed??'').trim()!=='',paid=given?round2(typed):auto;
 return {sum:round2(sum),fees:round2(fees),discount:round2(discount),paid,gap:round2(paid-auto)};
}
// O iFood arredonda 1 centavo de vez em quando: isso não conta como diferença.
function hasGap(gap){return Math.abs(gap)>0.025}
function paidError(m){return m.fees<0||m.discount<0?'Taxas e descontos não podem ser negativos.':m.paid<0?'O desconto está maior que a compra. Confira os valores.':''}
function adjustText(fees,discount){return [num(fees)>0?`+ ${money(fees)} de taxas`:'',num(discount)>0?`− ${money(discount)} de desconto`:''].filter(Boolean).join(' ')}
// Liga os três campos de uma tela à conta. sumOf devolve a soma dos itens.
function paidFields({fees,discount,paid,gap,sumOf,show}){
 const read=()=>paidMath(sumOf(),$(fees).value,$(discount).value,$(paid).value);
 const update=()=>{
  const m=read(),box=$(gap);show(m);box.hidden=!hasGap(m.gap);if(box.hidden)return m;
  const less=m.gap<0,value=money(Math.abs(m.gap));
  box.querySelector('p').textContent=`Você pagou ${value} a ${less?'menos':'mais'} do que a conta dos itens${m.fees||m.discount?', taxas e descontos':''}.`;
  const button=box.querySelector('button');button.textContent=`Lançar ${value} como ${less?'desconto':'taxa'}`;
  button.onclick=()=>{const field=$(less?discount:fees);field.value=round2(num(field.value)+Math.abs(m.gap)).toFixed(2);update()};
  return m;
 };
 for(const f of [fees,discount,paid])$(f).addEventListener('input',update);
 return {read,update};
}
const itemsSum=()=>round2($$('#purchaseItems .it-total').reduce((a,x)=>a+num(x.value),0));
const purchasePaid=paidFields({fees:'#purchaseFees',discount:'#purchaseDiscount',paid:'#invoiceTotal',gap:'#purchaseGap',sumOf:itemsSum,show:m=>{$('#purchaseSum').textContent=money(m.paid);$('#purchaseMath').textContent=m.fees||m.discount?`Itens ${money(m.sum)} ${adjustText(m.fees,m.discount)}`:'Valor pago'}});
function updatePurchaseSum(){purchasePaid.update()}
// Corrige taxas, descontos e valor pago de uma compra já lançada. Itens e estoque não mudam.
let paidPurchase=null;
const purchaseItemsSum=p=>round2((p?.items||[]).reduce((a,i)=>a+num(i.total),0));
const editPaid=paidFields({fees:'#paidFees',discount:'#paidDiscount',paid:'#paidTotal',gap:'#paidGap',sumOf:()=>purchaseItemsSum(paidPurchase),show:m=>{$('#paidSum').textContent=money(m.paid)}});
function openPaidEditor(pid){
 const p=db.purchases.find(x=>x.id===pid);if(!p)return;paidPurchase=p;const m=paidMath(purchaseItemsSum(p),p.fees,p.discount,p.total);
 $('#paidInfo').textContent=`${p.market}, ${shortDate(String(p.date))}. Soma dos itens: ${money(m.sum)}.`;
 $('#paidFees').value=m.fees?m.fees.toFixed(2):'';$('#paidDiscount').value=m.discount?m.discount.toFixed(2):'';$('#paidTotal').value=Math.abs(m.gap)>=0.01?m.paid.toFixed(2):'';$('#paidNote').value=p.note||'';
 $('#paidFeedback').textContent='';editPaid.update();$('#paidEditor').showModal();
}
$('#cancelPaid').onclick=()=>$('#paidEditor').close();
$('#paidForm').onsubmit=async e=>{
 e.preventDefault();const p=paidPurchase,m=editPaid.read(),say=t=>$('#paidFeedback').textContent=t,button=$('#savePaid');if(!p||button.disabled)return;
 if(!cloudReady||!supabaseClient)return say('Entre na sua conta antes de salvar.');if(paidError(m))return say(paidError(m));
 const note=$('#paidNote').value.trim();button.disabled=true;
 try{
  const {data,error}=await supabaseClient.from('purchases').update({invoice_total:m.paid,fees:m.fees,discount:m.discount,note:note||null}).eq('id',p.id).eq('household_id',activeHousehold).select('id');
  if(error)throw error;if(!data?.length)throw new Error('compra não encontrada');
  Object.assign(p,{total:m.paid,fees:m.fees,discount:m.discount,note});localStorage.setItem(KEY,JSON.stringify(db));$('#paidEditor').close();render();toast('Valor pago atualizado.');
 }catch(err){console.error(err);say('Não consegui salvar: '+err.message)}finally{button.disabled=false}
};
// Durante a revisão da IA, o formulário de compra fica escondido: só uma etapa por vez.
function showPurchaseForm(fromAi=false){$('#purchasePanel').hidden=false;$('#purchaseTitle').textContent=fromAi?'Última etapa: lançar a compra':'Compra manual';$('#purchaseHint').textContent=fromAi?'Confira os dados e toque em “Lançar compra no estoque”. A compra ainda não foi gravada.':'Fale, escreva ou preencha os itens um a um.';$('#dictation').hidden=fromAi}
$('#addPurchaseItem').onclick=()=>$('#purchaseItems').append(itemRow());
function addItemIfEmpty(){if(!$('#purchaseItems').children.length)$('#purchaseItems').append(itemRow())}addItemIfEmpty();
$('#postPurchase').onclick=async()=>{
 if(!cloudReady||!activeHousehold||!supabaseClient)return toast('Nuvem indisponível. Faça login e confirme a residência.');
 const market=$('#market').value.trim(),date=$('#purchaseDate').value;
 if(!market||!date){const field=$(!market?'#market':'#purchaseDate');field.scrollIntoView({block:'center'});field.focus({preventScroll:true});return toast(!market?'Informe o mercado para lançar a compra.':'Informe a data da compra.');}
 if(dateDoubt(date)&&!pendingAiExtraction&&!confirm(`${dateDoubt(date)} A data da compra está certa?`)){$('#purchaseDate').focus();return}
 const rows=$$('#purchaseItems .purchase-item'),items=[];let sum=0;
 for(const tr of rows){
  const pid=tr.querySelector('.it-product').value,p=product(pid);
  const count=num(tr.querySelector('.it-count').value),pack=num(tr.querySelector('.it-pack').value),u=tr.querySelector('.it-unit').value,price=num(tr.querySelector('.it-price').value),totalField=tr.querySelector('.it-total').value;
  if(!pid)continue;
  if(!p||count<=0||pack<=0||price<0)return toast('Confira produto, quantidade, conteúdo e preço de cada item.');
  // Nunca reescreve a unidade-base do catálogo; unidades sem conversão são recusadas.
  const content=pack,quantity=normalizedQuantity(p,count,pack,u);
  if(quantity===null)return toast(unitMessage(p,u));
  // O total pago (já com desconto) vale mais que quantidade × preço.
  const total=round2(totalField===''?count*price:totalField);if(total<0)return toast('O total do item não pode ser negativo.');sum+=total;
  items.push({product_id:pid,description_original:tr.dataset.originalDescription||p.name,package_count:count,content_per_package:content,content_unit:u,normalized_quantity:quantity,base_unit:p.unit,unit_price:price,line_total:total,reviewed:true});
 }
 if(!items.length)return toast('Adicione ao menos um item válido.');
 const paid=paidMath(sum,$('#purchaseFees').value,$('#purchaseDiscount').value,$('#invoiceTotal').value),invoiceTotal=paid.paid;if(paidError(paid))return toast(paidError(paid));
 if(db.purchases.some(x=>x.date===date&&Math.abs(num(x.total)-invoiceTotal)<0.005&&String(x.market).trim().toLowerCase()===market.toLowerCase())&&!confirm(`Já existe uma compra em “${market}” nesta data, no valor de ${money(invoiceTotal)}. Deseja registrar outra igual?`))return;
 if(hasGap(paid.gap)&&!confirm(`O valor pago (${money(invoiceTotal)}) não bate com a conta: itens ${money(paid.sum)} ${adjustText(paid.fees,paid.discount)}. Deseja prosseguir mesmo assim?`))return;
 const button=$('#postPurchase');button.disabled=true;button.textContent='Gravando compra…';
 try{
  const {data:purchaseId,error}=await supabaseClient.rpc('register_purchase_with_adjustments',{p_household_id:activeHousehold,p_market_name:market,p_purchased_at:date,p_invoice_total:invoiceTotal,p_items:items,p_fees:paid.fees,p_discount:paid.discount,p_note:$('#purchaseNote').value.trim()||null});
  if(error)throw error;
  // A compra já está gravada: limpa o formulário para um segundo clique não duplicar.
  resetPurchaseForm();
  await loadCloudData();const bought=await clearBoughtFromList(items.map(x=>x.product_id),date);
  $('#purchaseFeedback').textContent=`Compra de ${money(invoiceTotal)} gravada integralmente no Supabase. ${items.length} produto(s) adicionados ao estoque.${bought?' A lista de compras foi atualizada.':''} ID: ${purchaseId}.`;
  toast('Compra e movimentações gravadas na nuvem.');
 }catch(err){
  console.error('Falha transacional no registro da compra:',err);
  $('#purchaseFeedback').textContent='Compra não concluída. Nenhum lançamento parcial foi confirmado. Detalhe: '+(err.message||String(err));
  toast('Falha ao registrar compra. Consulte a mensagem na tela.');
 }finally{button.disabled=false;button.textContent='Lançar compra no estoque';}
};
function resetPurchaseForm(){$('#buyText').value='';$('#buyStatus').textContent='';for(const f of ['#market','#invoiceTotal','#purchaseFees','#purchaseDiscount','#purchaseNote'])$(f).value='';$('#purchaseDate').value=today();$('#purchaseItems').innerHTML='';addItemIfEmpty();updatePurchaseSum();showPurchaseForm();}
$('#purchaseForm').onsubmit=e=>{e.preventDefault();$('#postPurchase').click()};
$('#exportPantry').onclick=exportPantryJson;$('#stockSearch').oninput=renderStock;$('#stockFilter').onchange=renderStock;$('#reportPeriod').onchange=render;$('#dashboardMonth').value=today().slice(0,7);$('#boardMonth').value=today().slice(0,7);$('#dashboardMonth').onchange=()=>setDashboardMonth($('#dashboardMonth').value||today().slice(0,7));
const periodStep=()=>period==='year'?12:period==='quarter'?3:1;
$('#prevMonth').onclick=()=>setDashboardMonth(shiftMonthKey($('#dashboardMonth').value,-periodStep()));$('#nextMonth').onclick=()=>setDashboardMonth(shiftMonthKey($('#dashboardMonth').value,periodStep()));
$('#rangeFrom').value=today().slice(0,8)+'01';$('#rangeTo').value=today();$('#rangeFrom').onchange=renderSpending;$('#rangeTo').onchange=renderSpending;
$$('[data-period]').forEach(b=>b.onclick=()=>{if(b.dataset.period==='custom'&&period!=='custom'){const now=currentRange();$('#rangeFrom').value=now.from;$('#rangeTo').value=now.to}period=b.dataset.period;renderSpending()});
$$('[data-spend-view]').forEach(b=>b.onclick=()=>{spendView=b.dataset.spendView;renderSpending()});
function goClassify(){page('produtos');$('#classifyPanel').scrollIntoView({behavior:'smooth',block:'start'})}
$('#openClassify').onclick=goClassify;$('#saveClassify').onclick=saveClassify;
$('#boardMonth').onchange=renderPurchaseBoard;
$('#exportCsv').onclick=()=>{let rows=[['Data','Produto','Tipo','Quantidade','Unidade','Mercado','Observação']];db.movements.forEach(m=>{let p=product(m.product_id);rows.push([m.date,p?.name||'',typeName(m.type),m.delta,p?.unit||'',m.market||'',m.note||''])});let csv='\ufeff'+rows.map(r=>r.map(v=>'"'+String(v).replace(/"/g,'""')+'"').join(';')).join('\n');download(csv,'movimentacoes-despensa.csv','text/csv;charset=utf-8')};
function download(data,name,type){let a=document.createElement('a'),u=URL.createObjectURL(new Blob([data],{type}));a.href=u;a.download=name;a.click();URL.revokeObjectURL(u)}
$('#fileInput').onchange=e=>handleFiles(e.target.files);$('#cameraInput').onchange=e=>handleFiles(e.target.files);
let pendingAiExtraction=null;
async function fileToBase64(file,{timeoutMs=20000,onProgress=()=>{}}={}){
 if(!file||!Number.isFinite(file.size)||file.size<=0)throw new Error('O arquivo está vazio ou não pôde ser identificado.');
 let timer;const timeout=new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('A leitura local do arquivo ultrapassou 20 segundos. O navegador não conseguiu preparar o documento; tente novamente ou use uma imagem/PDF menor.')),timeoutMs)});
 try{
  const read=(async()=>{
   onProgress('Lendo o arquivo no navegador');
   let buffer;
   if(typeof file.arrayBuffer==='function') buffer=await file.arrayBuffer();
   else buffer=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(new Error('Falha ao ler o arquivo no navegador.'));reader.onabort=()=>reject(new Error('A leitura local do arquivo foi cancelada.'));reader.readAsArrayBuffer(file)});
   const bytes=new Uint8Array(buffer);if(!bytes.length)throw new Error('O arquivo foi lido, mas está vazio.');
   onProgress('Convertendo documento para envio');
   const chunkSize=0x8000;let binary='';
   for(let offset=0;offset<bytes.length;offset+=chunkSize){const chunk=bytes.subarray(offset,Math.min(offset+chunkSize,bytes.length));let part='';for(let i=0;i<chunk.length;i++)part+=String.fromCharCode(chunk[i]);binary+=part;}
   const encoded=btoa(binary);if(!encoded)throw new Error('Não foi possível converter o documento para Base64.');return encoded;
  })();
  return await Promise.race([read,timeout]);
 }finally{clearTimeout(timer)}
}
function firstValue(obj,keys,fallback=null){for(const k of keys){if(obj&&obj[k]!==undefined&&obj[k]!==null&&obj[k]!=='')return obj[k]}return fallback}
function parseAiNumber(value,fallback=0){if(typeof value==='number'&&Number.isFinite(value))return value;if(value===null||value===undefined||value==='')return fallback;let s=String(value).trim().replace(/R\$|\s/g,'');if(s.includes(',')&&s.includes('.'))s=s.replace(/\./g,'').replace(',','.');else if(s.includes(','))s=s.replace(',','.');const n=Number(s);return Number.isFinite(n)?n:fallback}
function normalizeAiUnit(value){const u=String(value||'').trim().toLowerCase().replace(/[.]/g,'');const map={kg:'kg',quilo:'kg',quilos:'kg',quilograma:'kg',quilogramas:'kg',g:'g',gr:'g',grama:'g',gramas:'g',l:'L',lt:'L',litro:'L',litros:'L',ml:'ml',mililitro:'ml',mililitros:'ml',un:'un',und:'un',unid:'un',unidade:'un',unidades:'un',pc:'un',pcs:'un'};return map[u]||'un'}
function normalizeAiDate(value){const s=String(value||'').trim();if(/^\d{4}-\d{2}-\d{2}/.test(s))return s.slice(0,10);const m=s.match(/^(\d{2})[\/.](\d{2})[\/.](\d{4})$/);return m?`${m[3]}-${m[2]}-${m[1]}`:s.slice(0,10)}
function findExtraction(payload){let x=payload;for(let i=0;i<6&&x&&typeof x==='object';i++){if(Array.isArray(x.items)||Array.isArray(x.itens)||Array.isArray(x.products)||Array.isArray(x.produtos)||Array.isArray(x.line_items))return x;x=firstValue(x,['leitura','data','dados','result','resultado','extraction','extracao','extracted','extracted_data','nota_fiscal','invoice','nota'],null)}return x||payload||{}}
function normalizeAiResult(payload){const d=findExtraction(payload)||{};const rawItems=firstValue(d,['produtos','items','itens','products','line_items'],[]);return {merchant:String(firstValue(d,['estabelecimento','merchant','establishment','market','store','mercado','emitente','razao_social'],'')||''),date:normalizeAiDate(firstValue(d,['data_compra','date','purchase_date','issue_date','data','data_emissao'],'')),total:parseAiNumber(firstValue(d,['valor_total','invoice_total','total','total_amount','total_nota','valor_a_pagar'],0)),refund:Math.abs(parseAiNumber(d.reembolso,0)),fees:Math.abs(parseAiNumber(d.taxas,0)),discount:Math.abs(parseAiNumber(d.desconto_pedido,0)),items:(Array.isArray(rawItems)?rawItems:[]).map(i=>{const quantity=parseAiNumber(firstValue(i,['quantidade','quantity_packages','package_count','packages','quantidade_embalagens','qCom'],1),1);const explicitContent=firstValue(i,['content_per_package','package_size','content','conteudo_embalagem','peso','volume'],null);const unit=normalizeAiUnit(firstValue(i,['unidade','content_unit','unit','uCom'],'un'));const content=parseAiNumber(explicitContent,1);const confidence=firstValue(i,['confidence','ai_confidence','confianca'],firstValue(d,['confianca_leitura'],''));return {guessed:i.calculado===true,description:String(firstValue(i,['descricao_original','nome_normalizado','description_original','description','name','product_name','descricao','produto','xProd'],'')||''),brand:String(firstValue(i,['marca','brand'],'')||''),count:quantity>0?quantity:1,content:content>0?content:1,unit,price:parseAiNumber(firstValue(i,['preco_unitario','unit_price','price','valor_unitario','vUnCom'],0)),line:parseAiNumber(firstValue(i,['valor_total','line_total','total','total_item','vProd'],0)),confidence:typeof confidence==='number'?confidence:(confidence==='alta'?0.95:confidence==='media'?0.7:confidence==='baixa'?0.4:0)}})}}
// ===== Memória de nomes =====
// Cada compra guarda o texto original do cupom ligado ao produto. Se o cupom repetir o texto, o produto já é conhecido.
function receiptText(v){return cleanProductName(String(v||'').replace(/\[EDITADO[^\]]*\]/gi,' ')).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim()}
function editDistance(a,b){
 let row=Array.from({length:b.length+1},(_,i)=>i);
 for(let i=1;i<=a.length;i++){const next=[i];for(let j=1;j<=b.length;j++)next[j]=Math.min(row[j]+1,next[j-1]+1,row[j-1]+(a[i-1]===b[j-1]?0:1));row=next}
 return row[b.length];
}
// Tolera uma ou duas letras trocadas pela leitura ("N. FOODS" e "M. FOODS"), nunca números diferentes.
function sameReceiptText(a,b){
 if(a===b)return true;const size=Math.max(a.length,b.length);if(size<10||a.replace(/\D/g,'')!==b.replace(/\D/g,''))return false;
 return editDistance(a,b)<=(size>=18?2:1);
}
function rememberedProduct(text){
 const target=receiptText(text);if(!target)return null;let close=null;
 for(const buy of db.purchases)for(const i of buy.items||[]){
  const seen=receiptText(i.description),p=seen?product(i.product_id):null;if(!p||p.archived)continue;
  if(seen===target)return p;if(!close&&sameReceiptText(seen,target))close=p;
 }
 if(close)return close;
 const named=activeProducts().filter(p=>sameReceiptText(receiptText(p.name),target));return named.length===1?named[0]:null;
}
function matchProduct(item, priorConfirmed=[]){
 const clean=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
  .replace(/\b(codigo|cod|ref)\s*:?\s*[a-z0-9-]+/g,' ')
  .replace(/\b\d+(?:[.,]\d+)?\s*(?:g|kg|ml|l)\b/g,' ')
  .replace(/[^a-z0-9]+/g,' ').replace(/\s+/g,' ').trim();
 const tokens=s=>clean(s).split(' ').filter(t=>t.length>=3&&!/^\d+$/.test(t));
 const target=clean(item.description);if(!target)return null;
 const remembered=rememberedProduct(item.description);if(remembered)return remembered;
 // Nome falado é genérico ("queijo"): só liga quando há um único produto possível.
 if(item.spoken){const found=listCandidates(item.description);return found.length===1?found[0]:null}
 const candidates=activeProducts();
 const exact=candidates.find(p=>clean(p.name)===target);if(exact)return exact;
 const prior=priorConfirmed.find(x=>x.confirmed&&!x.canceled&&x.pid&&clean(x.description)===target);
 if(prior){const p=candidates.find(x=>x.id===prior.pid);if(p)return p;}
 const tt=tokens(target);if(!tt.length)return null;
 const ranked=candidates.map(p=>{
  const pt=tokens(p.name+' '+(p.brand||''));if(!pt.length)return null;
  const matched=tt.filter(t=>pt.some(y=>t===y||(t.length>=4&&y.length>=4&&(t.startsWith(y)||y.startsWith(t))))).length;
  const sourceCoverage=matched/tt.length;
  const candidateCoverage=pt.filter(y=>tt.some(t=>t===y||(t.length>=4&&y.length>=4&&(t.startsWith(y)||y.startsWith(t))))).length/pt.length;
  const packagingMatch=Number(item.content&&p.pack_size&&Math.abs(Number(p.pack_size)-Number(item.content))<0.01&&p.pack_unit===item.unit);
  const score=sourceCoverage*.78+candidateCoverage*.14+packagingMatch*.08;
  return {p,score,sourceCoverage,packagingMatch};
 }).filter(x=>x&&x.sourceCoverage>=.85).sort((a,b)=>b.score-a.score);
 if(!ranked.length)return null;
 if(ranked.length>1&&ranked[0].score-ranked[1].score<.10)return null;
 return ranked[0].p;
}
let aiRequestController=null;
// ===== Preparação da foto: em pé, no tamanho certo e com conferência antes do envio =====
// Linhas de texto na horizontal fazem a média de cada linha de pixels oscilar mais que a das colunas.
function looksSideways(source){
 const size=420,k=Math.min(1,size/Math.max(source.width,source.height)),c=document.createElement('canvas');c.width=Math.round(source.width*k);c.height=Math.round(source.height*k);
 const x=c.getContext('2d',{willReadFrequently:true});x.drawImage(source,0,0,c.width,c.height);const d=x.getImageData(0,0,c.width,c.height).data,w=c.width,h=c.height;
 const x0=Math.round(w*.2),x1=Math.round(w*.8),y0=Math.round(h*.2),y1=Math.round(h*.8),rows=new Float64Array(h),cols=new Float64Array(w);
 for(let j=y0;j<y1;j++)for(let i=x0;i<x1;i++){const n=(j*w+i)*4,v=d[n]*.3+d[n+1]*.59+d[n+2]*.11;rows[j]+=v/(x1-x0);cols[i]+=v/(y1-y0)}
 const swing=(a,from,to)=>{let sum=0;for(let i=from+2;i<to-2;i++){const v=a[i]-(a[i-2]+a[i+2])/2;sum+=v*v}return sum/(to-from)};
 return swing(cols,x0,x1)>swing(rows,y0,y1)*1.3;
}
let photoDraft=null;
async function openPhotoEditor(file){
 let bitmap;try{bitmap=await createImageBitmap(file,{imageOrientation:'from-image'})}catch{return false}
 photoDraft={file,bitmap,turns:looksSideways(bitmap)?3:0};$('#photoEditor').hidden=false;$('#purchasePanel').hidden=true;$('#aiReviewPanel').hidden=true;drawPhoto();
 $('#photoEditor').scrollIntoView({behavior:'smooth',block:'start'});return true;
}
function rotatedCanvas(maxSide){
 const {bitmap,turns}=photoDraft,flip=turns%2,k=Math.min(1,maxSide/Math.max(bitmap.width,bitmap.height)),w=Math.round(bitmap.width*k),h=Math.round(bitmap.height*k);
 const c=document.createElement('canvas');c.width=flip?h:w;c.height=flip?w:h;const x=c.getContext('2d');x.imageSmoothingQuality='high';x.translate(c.width/2,c.height/2);x.rotate(turns*Math.PI/2);x.drawImage(bitmap,-w/2,-h/2,w,h);return c;
}
function drawPhoto(){const c=rotatedCanvas(1100),view=$('#photoPreview');view.width=c.width;view.height=c.height;view.getContext('2d').drawImage(c,0,0)}
function closePhotoEditor(){photoDraft?.bitmap.close?.();photoDraft=null;$('#photoEditor').hidden=true}
$('#rotatePhoto').onclick=()=>{if(!photoDraft)return;photoDraft.turns=(photoDraft.turns+1)%4;drawPhoto()};
$('#cancelPhoto').onclick=()=>{closePhotoEditor();$('#fileNames').textContent='';showPurchaseForm()};
$('#readPhoto').onclick=async()=>{
 if(!photoDraft)return;const button=$('#readPhoto');button.disabled=true;
 try{
  const blob=await new Promise(done=>rotatedCanvas(2800).toBlob(done,'image/jpeg',.9));if(!blob)throw new Error('o navegador não conseguiu preparar a imagem');
  const ready=new File([blob],photoDraft.file.name.replace(/\.\w+$/,'')+'.jpg',{type:'image/jpeg'});closePhotoEditor();await handleFiles([ready],true);
 }catch(err){toast('Não consegui preparar a foto: '+err.message)}finally{button.disabled=false}
};
async function handleFiles(files,prepared=false){
 if(!files?.length)return;
 if(aiRequestController){toast('Já existe uma análise em andamento.');return;}
 const file=files[0];$('#fileNames').textContent=[...files].map(f=>f.name).join(' · ');
 // Vários prints do mesmo pedido (iFood) seguem juntos, na ordem em que foram escolhidos.
 const group=[...files],several=group.length>1;
 if(several&&(group.length>4||group.some(f=>!['image/jpeg','image/png','image/webp'].includes(f.type))))return toast('Escolha um documento por vez, ou de 2 a 4 prints do mesmo pedido.');
 if(!cloudReady||!supabaseClient){$('#fileNames').textContent+=' — entre na residência para analisar.';return toast('Faça login e aguarde a sincronização antes de enviar a nota.');}
 if(!['application/pdf','image/jpeg','image/png','image/webp'].includes(file.type))return toast('Formato não suportado. Use PDF, JPG, PNG ou WEBP.');
 if(group.reduce((n,f)=>n+f.size,0)>15*1024*1024)return toast('Arquivo acima de 15 MB. Reduza o tamanho e tente novamente.');
 if(!prepared&&!several&&file.type.startsWith('image/')&&await openPhotoEditor(file)){for(const input of ['#fileInput','#cameraInput'])$(input).value='';return;}
 const configuredEndpoint=(db.settings.aiEndpoint||'').trim();
 const endpoint=(!configuredEndpoint||configuredEndpoint.endsWith('/analisar-nota'))?`${db.settings.url}/functions/v1/hyper-processor`:configuredEndpoint;
 if(!endpoint)return toast('Configure a URL do Supabase antes de analisar.');
 const {data:{session},error:sessionError}=await supabaseClient.auth.getSession();
 if(sessionError||!session?.access_token)return toast('Sessão expirada. Entre novamente no aplicativo.');
 const panel=$('#aiReviewPanel');panel.hidden=false;$('#aiSummary').hidden=true;$('#aiItemReview').hidden=true;$('#aiMismatch').hidden=true;$('#purchasePanel').hidden=true;panel.scrollIntoView({behavior:'smooth',block:'start'});$('#aiStatus').textContent='Preparando o documento para envio…';if($('#aiItemCard')) $('#aiItemCard').innerHTML='';
 const controller=new AbortController();aiRequestController=controller;
 const timeoutMs=90000;let timedOut=false;const timeout=setTimeout(()=>{timedOut=true;controller.abort();},timeoutMs);
 const started=Date.now();let processingStage='Preparando o documento para envio';const statusTimer=setInterval(()=>{const elapsed=Math.floor((Date.now()-started)/1000);$('#aiStatus').textContent=`${processingStage}… ${elapsed}s decorridos (limite: 90s).`;},1000);
 try{
  processingStage='Lendo o arquivo no navegador';$('#aiStatus').textContent='Lendo o arquivo no navegador…';
  const base64=await fileToBase64(file,{timeoutMs:20000,onProgress:stage=>{processingStage=stage;$('#aiStatus').textContent=stage+'…';}});
  const pages=[];for(const f of group.slice(1))pages.push({arquivo_base64:await fileToBase64(f),tipo_mime:f.type});
  processingStage='Enviando documento à função de IA';$('#aiStatus').textContent='Enviando documento à função de IA…';
  processingStage='Aguardando a análise da IA';const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+session.access_token,'apikey':db.settings.key},body:JSON.stringify({arquivo_base64:base64,tipo_mime:file.type,nome_arquivo:file.name,...(pages.length?{paginas:pages}:{})}),signal:controller.signal});
  const responseText=await response.text();let body={};try{body=responseText?JSON.parse(responseText):{}}catch{body={raw_response:responseText};}
  if(!response.ok)throw new Error(firstValue(body,['erro','error','message','detail'],`A função respondeu HTTP ${response.status}.`));
  if(body.error||body.erro)throw new Error(body.error||body.erro);
  const normalized=normalizeAiResult(body);
  if(!normalized.items.length)throw new Error('A função respondeu, mas não retornou itens estruturados. Verifique os logs da Edge Function e o formato da resposta.');
  $('#aiReviewTitle').textContent='Confira a nota';pendingAiExtraction=normalized;normalized.printedCount=Number(findExtraction(body)?.quantidade_itens_impressa)||0;$('#aiSummary').hidden=false;$('#purchasePanel').hidden=true;$('#aiMerchant').value=normalized.merchant;$('#aiDate').value = /^\d{4}-\d{2}-\d{2}$/.test(normalized.date) ? normalized.date : today();$('#aiTotal').value=normalized.total>0?normalized.total.toFixed(2):'';setAiExtras(normalized);renderAiItems(normalized.items);
  $('#aiStatus').textContent=`Leitura concluída em ${Math.floor((Date.now()-started)/1000)}s: ${normalized.items.length} ${normalized.items.length===1?'item':'itens'}.${normalized.date?'':' A data não apareceu na nota: confira o campo.'}${normalized.refund?` O print mostra um reembolso de ${money(normalized.refund)}. O total pago costuma já vir com ele descontado.`:''}`;renderMismatch();
  panel.scrollIntoView({behavior:'smooth',block:'start'});
 }catch(err){
  const message=timedOut?'A análise ultrapassou 90 segundos e foi interrompida. A Edge Function ou a chamada à IA não respondeu a tempo. Consulte Supabase → Edge Functions → hyper-processor → Logs antes de tentar novamente.':(err.name==='AbortError'?'A análise foi cancelada.':(err.message||String(err)));
  $('#aiStatus').textContent='Não foi possível concluir a extração: '+message;
  console.error('Erro na integração OCR/IA:',err);
 }finally{
  clearTimeout(timeout);clearInterval(statusTimer);aiRequestController=null;
  for(const input of ['#fileInput','#cameraInput'])$(input).value='';
 }
}
// Compra ditada ou digitada: a IA organiza e os itens passam pela mesma conferência da nota.
async function fillPurchaseWithAi(){
 const text=$('#buyText').value.trim(),say=t=>$('#buyStatus').textContent=t,button=$('#buyFill');
 if(!text){$('#buyText').focus();return say('Fale ou escreva os itens primeiro.')}
 if(!cloudReady||!supabaseClient)return say('Entre na sua conta para usar a IA.');
 if(aiRequestController)return toast('Já existe uma análise em andamento.');
 recognition?.stop();const stop=new AbortController(),timer=setTimeout(()=>stop.abort(),50000);aiRequestController=stop;button.disabled=true;say('Organizando os itens...');
 try{
  const {data:{session}}=await supabaseClient.auth.getSession();if(!session?.access_token)throw new Error('Sua sessão expirou. Entre de novo.');
  const res=await fetch(db.settings.url.replace(/\/$/,'')+'/functions/v1/lista-compras',{method:'POST',signal:stop.signal,headers:{'Content-Type':'application/json',apikey:db.settings.key,Authorization:'Bearer '+session.access_token},body:JSON.stringify({modo:'compra',texto:text.slice(0,3000)})});
  const got=await res.json().catch(()=>({}));if(!res.ok)throw new Error(got.error||`A função respondeu HTTP ${res.status}.`);
  if(!got.produtos?.length)throw new Error('Não identifiquei nenhum item. Diga o produto, a quantidade e o valor.');
  // Nome com palavra que não foi dita pede conferência.
  const said=new Set(wordStems(text)),items=got.produtos.map(x=>({spoken:true,description:x.nome,brand:'',count:num(x.quantidade)||1,content:num(x.conteudo)||1,unit:normalizeAiUnit(x.unidade),price:num(x.preco_unitario),line:num(x.valor_total),confidence:wordStems(x.nome).every(w=>said.has(w)||/\d/.test(w))?1:.5}));
  pendingAiExtraction={merchant:got.estabelecimento||'',date:got.data||'',total:num(got.total_dito),items,dictated:true,autoTotal:!got.total_dito};
  $('#aiReviewTitle').textContent='Confira a compra';$('#aiReviewPanel').hidden=false;$('#purchasePanel').hidden=true;renderAiItems(items);
  setAiExtras({});$('#aiMerchant').value=pendingAiExtraction.merchant;$('#aiDate').value=pendingAiExtraction.date||today();$('#aiTotal').value=(got.total_dito||aiSum()).toFixed(2);
  const blank=items.filter(x=>!(x.line>0)).length;$('#aiSummaryCount').textContent=`Entendi ${items.length} ${items.length===1?'item':'itens'}${blank?`, ${blank} sem valor`:''}. Confira a loja, a data e o total.`;
  $('#aiStatus').textContent='';say('');renderMismatch();$('#aiReviewPanel').scrollIntoView({behavior:'smooth',block:'start'});
 }catch(err){console.error(err);say(err.name==='AbortError'?'A IA demorou demais. Seu texto continua aqui: tente de novo.':'Não consegui organizar: '+err.message)}
 finally{clearTimeout(timer);aiRequestController=null;button.disabled=false}
}
$('#buyFill').onclick=fillPurchaseWithAi;$('#aiTotal').addEventListener('input',()=>{if(pendingAiExtraction){pendingAiExtraction.autoTotal=false;renderMismatch()}});
$('#goManual').onclick=()=>{if($('#purchasePanel').hidden)return toast('Termine ou descarte a conferência aberta.');$('#dictation').scrollIntoView({behavior:'smooth',block:'start'})};
let aiReviewState=[];let aiReviewIndex=0;let aiSummaryConfirmed=false;
function aiMoney(v){return Number(v||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})}
function setAiExtras(x){$('#aiFees').value=x.fees>0?x.fees.toFixed(2):'';$('#aiDiscount').value=x.discount>0?x.discount.toFixed(2):''}
// Conta esperada da compra lida: itens + taxas − descontos, comparada com o total pago.
function aiPaid(){return paidMath(aiSum(),$('#aiFees').value,$('#aiDiscount').value,pendingAiExtraction?.autoTotal?'':$('#aiTotal').value||0)}
for(const f of ['#aiFees','#aiDiscount'])$(f).addEventListener('input',()=>{if(!pendingAiExtraction)return;if(pendingAiExtraction.autoTotal)$('#aiTotal').value=aiPaid().paid.toFixed(2);renderMismatch();if(aiSummaryConfirmed)updateAiTotalCheck()});
function aiSum(){return aiReviewState.filter(x=>!x.canceled).reduce((a,x)=>a+Number(x.line||0),0)}
// Leitura que não fecha com a nota: avisa antes da lista e oferece nova foto.
function readingProblem(){
 const m=aiPaid(),printed=pendingAiExtraction?.printedCount||0,count=aiReviewState.filter(x=>!x.canceled).length;
 if(!aiReviewState.length)return '';
 if(!m.paid&&!pendingAiExtraction?.autoTotal&&m.sum>0)return 'O total pago não aparece na imagem. Informe o valor ou envie também o print do resumo do pedido.';
 if(!hasGap(m.gap))return '';
 return `A soma dos itens dá ${aiMoney(m.sum)}${m.fees||m.discount?` ${adjustText(m.fees,m.discount)}`:''}, mas o total é de ${aiMoney(m.paid)}${printed&&printed!==count?`. A nota informa ${printed} itens e eu li ${count}`:''}. Pode haver item trocado ou faltando, taxa ou desconto.`;
}
function renderMismatch(){const text=readingProblem(),box=$('#aiMismatch'),spoken=!!pendingAiExtraction?.dictated;box.hidden=!text;box.querySelector('strong').textContent=spoken?'A soma não bate com o total que você disse':'A leitura não bate com a nota';$('#retakePhoto').hidden=spoken;$('#aiMismatchText').textContent=text}
function lineMismatch(it){return it.price>0&&it.line>0&&it.line-it.count*it.price>Math.max(.05,it.line*.02)}
$('#retakePhoto').onclick=()=>$('#cameraInput').click();
function updateAiTotalCheck(){showDateDoubt();if(pendingAiExtraction?.autoTotal)$('#aiTotal').value=aiPaid().paid.toFixed(2);renderMismatch();const m=aiPaid(),off=hasGap(m.gap),el=$('#aiTotalCheck');el.className='ai-total-check '+(off?'warning':'ok');el.textContent=`Itens: ${aiMoney(m.sum)}${m.fees||m.discount?` ${adjustText(m.fees,m.discount)}`:''}. `+(off?`Diferença em relação ao total pago: ${aiMoney(Math.abs(m.gap))} ${m.gap<0?'acima':'abaixo'}. Confira os valores antes de finalizar.`:`Confere com o total pago de ${aiMoney(m.paid)}.`);$('#applyAi').disabled=!aiSummaryConfirmed||aiReviewState.some(x=>!x.canceled&&!x.confirmed)||!aiReviewState.some(x=>!x.canceled)}
function renderAiStep(){
 $('#aiList').hidden=false;
 renderAiList();
 const active=aiReviewState.map((item,i)=>{item.i=i;return item;}).filter(item=>!item.canceled);
 if(!active.length){$('#aiItemCard').innerHTML='<div class="ai-completion-state"><div class="ai-completion-icon">✓</div><h2>Conferência encerrada</h2><p>Todos os itens foram cancelados. Nenhum produto será incluído na compra ou no estoque.</p></div>';$('#aiProgress').textContent='Revisão encerrada';$('#aiProgressBar').style.width='100%';$('#applyAi').disabled=true;$('#applyAi').textContent='Nenhum item para finalizar';updateAiTotalCheck();return}
 if(aiFocus&&(aiFocus.confirmed||aiFocus.canceled))aiFocus=null;
 const pending=aiFocus||active.find(x=>!x.confirmed);
 // Com itens prontos para aceitar em lote, o cartão individual só abre quando a pessoa toca em um item.
 if(pending&&!aiFocus&&!$('#acceptAllAi').hidden){$('#aiItemCard').innerHTML='<p class="muted ai-list-hint">Toque na quantidade para mudar valores ou cancelar um item.</p>';$('#aiProgress').textContent=`${active.filter(x=>x.confirmed).length} de ${active.length} itens aceitos`;$('#aiProgressBar').style.width=`${active.filter(x=>x.confirmed).length/active.length*100}%`;$('#applyAi').textContent='Continuar';updateAiTotalCheck();return;}
 if(!pending){
  const confirmed=active.length,canceled=aiReviewState.filter(x=>x.canceled).length;
  $('#aiProgress').textContent=`${confirmed} ${confirmed===1?'item aceito':'itens aceitos'}`;
  $('#aiProgressBar').style.width='100%';
  $('#aiItemCard').innerHTML=`<section class="ai-completion-state" role="status" aria-live="polite"><div class="ai-completion-icon" aria-hidden="true">✓</div><h2>Itens conferidos</h2><div class="ai-completion-stats"><span><strong>${confirmed}</strong>Confirmados</span><span><strong>${canceled}</strong>Cancelados</span></div><button type="button" class="primary ai-completion-button" id="continueReview">Continuar</button></section>`;
  $('#applyAi').disabled=false;$('#applyAi').textContent='Continuar';
  $('#aiList').hidden=true;$('#continueReview').onclick=()=>$('#applyAi').click();
  updateAiTotalCheck();return;
 }
 $('#applyAi').textContent='Continuar';
 let current=pending;aiReviewIndex=current.i;const it=current;if(!it.pid){const learned=matchProduct(it,aiReviewState.filter(x=>x!==it&&x.confirmed&&!x.canceled));if(learned)it.pid=learned.id;}
 const guess=defaultCategory(itemName(it));
 const opts=activeProducts().map(p=>`<option value="${p.id}" ${it.pid===p.id?'selected':''}>${esc(p.name)}${p.brand?' — '+esc(p.brand):''}</option>`).join('');
 $('#aiProgress').textContent=`Item ${active.findIndex(x=>x.i===it.i)+1} de ${active.length} · ${active.filter(x=>x.confirmed).length} confirmados`;
 $('#aiProgressBar').style.width=`${active.filter(x=>x.confirmed).length/active.length*100}%`;
 $('#aiItemCard').innerHTML=`<article class="ai-product-card ai-enter"><div class="ai-card-heading"><div><small>Na nota</small><h3>${esc(it.description||'Produto sem descrição')}</h3></div><span class="ai-status-tag ${it.edited?'edited':it.confirmed?'confirmed':'pending'}">${it.edited?'Editado':it.confirmed?'Confirmado':it.pid?'Aguardando confirmação':'Produto não identificado'}</span></div><p class="muted">${it.brand?'Marca identificada: '+esc(it.brand)+' · ':''}${it.confidence?`Confiança da leitura: ${(it.confidence*100).toFixed(0)}%`:'Confira os dados extraídos.'}</p><div class="ai-edit-grid"><label>Produto do catálogo<select id="stepProduct"><option value="">Selecione um produto existente…</option>${opts}</select></label><label>Quantidade<input id="stepCount" type="number" min="0.001" step="0.001" value="${it.count}"></label><label>Conteúdo por embalagem<input id="stepContent" type="number" min="0.001" step="0.001" value="${it.content}"></label><label>Unidade<select id="stepUnit">${['kg','g','L','ml','un'].map(u=>`<option ${it.unit===u?'selected':''}>${u}</option>`).join('')}</select></label><label>Preço unitário (R$)<input id="stepPrice" type="number" min="0" step="0.01" value="${Number(it.price||0).toFixed(2)}"></label><label>Valor total do item (R$)<input id="stepLine" type="number" min="0" step="0.01" value="${Number(it.line||0).toFixed(2)}"></label></div><div class="ai-new-product"><button type="button" class="text-btn" id="toggleNewProduct">＋ ${it.pid?'Cadastrar outro produto':'Criar este produto no catálogo'}</button><div id="newProductFields" ${it.pid?'hidden':''}><div class="ai-edit-grid"><label>Nome do produto<input id="newProductName" value="${esc(itemName(it))}" maxlength="120"></label><label>Marca (opcional)<input id="newProductBrand" value="${esc(it.brand||'')}" maxlength="80"></label><label>Segmento<select id="newProductCategory">${dictionaryCategoryOptions(guess.cat)}</select></label><label>Subcategoria<select id="newProductSubcategory">${dictionarySubcategoryOptions(guess.cat,guess.sub)}</select></label><label>Unidade base<select id="newProductUnit"><option value="un" ${it.unit==='un'?'selected':''}>unidade</option><option value="kg" ${it.unit==='kg'?'selected':''}>kg</option><option value="g" ${it.unit==='g'?'selected':''}>g</option><option value="L" ${it.unit==='L'?'selected':''}>L</option><option value="ml" ${it.unit==='ml'?'selected':''}>ml</option></select></label></div><button type="button" class="primary" id="saveNewProduct">Cadastrar produto e confirmar item</button><p class="muted">A descrição da nota será usada como nome inicial. Você poderá editar o nome, marca e categoria. O cadastro não lança estoque; a entrada ocorrerá somente quando a compra for finalizada.</p></div></div><div class="ai-card-total">Valor deste item: <strong>${aiMoney(it.line)}</strong></div><div class="ai-card-actions"><button type="button" class="danger-outline" id="cancelStepItem">Cancelar item</button><button type="button" class="primary" id="confirmStepItem">${it.confirmed?'Confirmado ✓':'Confirmar item'}</button></div></article>`;
 const readFields=()=>{it.pid=$('#stepProduct').value;it.count=parseAiNumber($('#stepCount').value,0);it.content=parseAiNumber($('#stepContent').value,0);it.unit=$('#stepUnit').value;it.price=parseAiNumber($('#stepPrice').value,0);it.line=parseAiNumber($('#stepLine').value,0);};
 $('#stepProduct').addEventListener('change',()=>{readFields();it.edited=true;it.confirmed=false;updateAiTotalCheck()});
 ['stepCount','stepContent','stepUnit','stepPrice','stepLine'].forEach(id=>$('#'+id).addEventListener('change',()=>{readFields();it.edited=true;it.confirmed=false;updateAiTotalCheck()}));
 $('#toggleNewProduct').onclick=()=>{$('#newProductFields').hidden=!$('#newProductFields').hidden;};
 $('#newProductCategory').addEventListener('change',()=>{$('#newProductSubcategory').innerHTML=dictionarySubcategoryOptions($('#newProductCategory').value);});
 $('#newProductSubcategory').closest('label').hidden=true;segmentButton($('#newProductCategory'),{sub:$('#newProductSubcategory'),name:()=>$('#newProductName').value});
 $('#saveNewProduct').onclick=async()=>{const saveButton=$('#saveNewProduct');if(saveButton.disabled)return;saveButton.disabled=true;try{await saveNewProduct()}finally{saveButton.disabled=false}};
 const saveNewProduct=async()=>{const name=$('#newProductName').value.trim();if(!name)return toast('Informe o nome do produto.');if(!cloudReady||!activeHousehold||!supabaseClient)return toast('Entre na residência antes de cadastrar um produto.');readFields();const existing=activeProducts().find(p=>p.name.trim().toLowerCase()===name.toLowerCase());let productData,reused=!!existing;if(existing){productData=existing;}else{const similar=activeProducts().map(p=>({p,score:productSimilarity(name,p.name)})).filter(x=>x.score>=.72).sort((a,b)=>b.score-a.score)[0];if(similar&&confirm(`Este nome parece corresponder a “${similar.p.name}” (${Math.round(similar.score*100)}% de semelhança). Deseja associar ao cadastro existente?`)){productData=similar.p;reused=true;}else{const unit=$('#newProductUnit').value;if(normalizedQuantity({unit},it.count,it.content,it.unit)===null)return toast(unitMessage({name,unit},it.unit));const catId=$('#newProductCategory').value,subId=$('#newProductSubcategory').value,cat=dictionaryCategory(catId),subName=dictionarySubcategoryName(catId,subId);productData={id:id(),name,brand:$('#newProductBrand').value.trim(),category:cat?.name||'Outros',subcategory:subName,categoryId:catId,subcategoryId:subId,categoryStatus:subName?'confirmed':'pending',categorySource:'manual',unit,pack_size:it.content||1,pack_unit:it.unit||unit,min:0,barcode:''};const {error}=await supabaseClient.from('products').insert({id:productData.id,household_id:activeHousehold,name:productData.name,brand:productData.brand||null,category:productData.category,subcategory:productData.subcategory||null,category_status:productData.categoryStatus,category_source:'manual',base_unit:unit,pack_size:it.content||1,pack_unit:it.unit||unit,min_stock:0,barcode:null});if(error){console.error(error);return toast('Falha ao cadastrar produto: '+error.message)}db.products.push(productData);localStorage.setItem(KEY,JSON.stringify(db));}}readFields();it.pid=productData.id;it.edited=true;if(it.count<=0||it.content<=0||it.price<0||it.line<0)return toast('Produto associado. Revise quantidade e valores antes de confirmar.');if(normalizedQuantity(productData,it.count,it.content,it.unit)===null){renderAiStep();return toast(unitMessage(productData,it.unit));}it.confirmed=true;render();renderAiStep();toast(reused?'Produto existente associado e item confirmado.':'Novo produto cadastrado e item confirmado.');};
 $('#cancelStepItem').onclick=(ev)=>{ev.preventDefault();ev.stopPropagation();it.canceled=true;it.confirmed=false;renderAiStep();toast('Item cancelado. Ele não será incluído na compra.');};
 $('#confirmStepItem').onclick=(ev)=>{ev.preventDefault();readFields();if(!it.pid){$('#newProductFields').hidden=false;$('#newProductName').focus();return toast('Este item ainda não existe no catálogo. Confira o nome e use “Cadastrar produto e confirmar item”.');}if(it.count<=0||it.content<=0||it.price<0||it.line<0)return toast('Revise quantidade e valores do item.');const chosen=product(it.pid);if(chosen&&normalizedQuantity(chosen,it.count,it.content,it.unit)===null)return toast(unitMessage(chosen,it.unit));it.confirmed=true;renderAiStep();toast('Item confirmado.');};
 updateAiTotalCheck();
}
// "HAMBURGUER 560G" lido como 1 x 1 kg: usa o tamanho impresso no nome.
function fixPrintedSize(it){
 const size=parseSize(it.description);if(!size||size.multi||it.content!==1||it.unit==='un'||!Number.isInteger(it.count))return it;
 return {...it,content:size.raw,unit:size.unit};
}
let aiFocus=null;
// Motivo para o item precisar de atenção individual; vazio quando pode ser aceito em lote.
function aiIssue(it){
 if(!(it.count>0&&it.content>0))return 'Confira a quantidade';
 if(!(it.line>0))return 'Confira o valor';
 if(it.guessed&&!it.edited)return 'O print não mostra o total: confira peso e valor';
 if(lineMismatch(it)&&!it.edited)return 'Quantidade × preço não bate';
 const p=it.pid?product(it.pid):null;
 if(p)return normalizedQuantity(p,it.count,it.content,it.unit)===null?`Informe o conteúdo em ${['kg','g'].includes(p.unit)?'kg ou g':'L ou ml'}`:'';
 const name=itemName(it);if(!name)return 'Informe o nome';
 if(nameDoubt(it))return 'Confira o nome';
 if(it.spoken)return listCandidates(name).length?`Qual ${name.toLocaleLowerCase('pt-BR')}?`:'';
 const like=activeProducts().find(x=>productSimilarity(name,x.name)>=.72);return like?`Parecido com “${cleanProductName(like.name)}”`:'';
}
// Nome que será usado no cadastro; o texto lido no cupom (it.description) fica guardado para a memória.
function itemName(it){return it.name||cleanProductName(it.description)}
function nameDoubt(it){return !it.name&&!it.nameOk&&!!it.confidence&&it.confidence<.9}
function rematchAi(it){
 if(!it.pid&&!it.confirmed){const others=aiReviewState.filter(x=>x!==it&&x.confirmed&&!x.canceled),twin=others.find(x=>x.pid&&x.description===it.description);it.pid=twin?.pid||matchProduct(it.name?{...it,description:it.name}:it,others)?.id||''}
 // Bebida já cadastrada (ex.: garrafa de 500 ml) e nota sem o tamanho: usa a embalagem do cadastro.
 const p=it.pid&&!it.confirmed?product(it.pid):null;if(p&&['L','ml'].includes(p.unit)&&it.unit==='un'&&it.content===1&&['L','ml'].includes(p.pack_unit)&&num(p.pack_size)>0){it.content=num(p.pack_size);it.unit=p.pack_unit}
}
function renderAiList(){
 const list=aiReviewState.filter(x=>!x.canceled);list.forEach(rematchAi);
 $('#aiList').innerHTML=list.map(it=>{
  const p=it.pid?product(it.pid):null,issue=it.confirmed?'':aiIssue(it),g=defaultCategory(itemName(it)),seg=p?(needsSegment(p)?'Sem segmento':p.subcategory):(g.sub?dictionarySubcategoryName(g.cat,g.sub):'Sem segmento'),n=aiReviewState.indexOf(it);
  const known=p&&receiptText(p.name)!==receiptText(it.description),editable=!p&&!it.confirmed;
  const title=editable?`<input class="ai-name" data-ai-name="${n}" value="${esc(itemName(it))}" maxlength="120" aria-label="Nome do produto" autocomplete="off">`:`<strong>${esc(cleanProductName(p?.name||itemName(it)))}</strong>`;
  return `<div class="ai-row ${it.confirmed?'done':issue?'attention':''}">${title}<b>${aiMoney(it.line)}</b><button type="button" class="ai-row-open" data-ai-row="${n}"><small>${Number(it.count).toLocaleString('pt-BR')} × ${Number(it.content).toLocaleString('pt-BR')} ${esc(it.unit)}</small><em>${esc(issue||(it.confirmed?'Aceito':p?seg:'Novo em '+seg))}</em>${known?`<small class="ai-raw">${pendingAiExtraction?.dictated?'Você disse':'No cupom'}: ${esc(cleanProductName(it.description))}</small>`:''}</button>${editable&&issue==='Confira o nome'?`<button type="button" class="text-btn" data-ai-name-ok="${n}">Está certo</button>`:''}</div>`}).join('');
 $$('[data-ai-row]').forEach(b=>b.onclick=()=>{const it=aiReviewState[Number(b.dataset.aiRow)];it.confirmed=false;aiFocus=it;renderAiStep();$('#aiItemCard').scrollIntoView({behavior:'smooth',block:'center'})});
 // Corrigir um nome vale para as linhas iguais do mesmo cupom.
 const twins=it=>aiReviewState.filter(x=>x.description===it.description&&!x.confirmed);
 $$('[data-ai-name]').forEach(x=>{x.onchange=()=>{const it=aiReviewState[Number(x.dataset.aiName)],value=x.value.replace(/\s+/g,' ').trim();if(!value){x.value=itemName(it);return toast('O nome não pode ficar vazio.')}for(const t of twins(it)){t.name=value===cleanProductName(t.description)?'':value;t.nameOk=true;t.pid=''}renderAiStep()};x.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();x.blur()}}});
 $$('[data-ai-name-ok]').forEach(b=>b.onclick=()=>{for(const t of twins(aiReviewState[Number(b.dataset.aiNameOk)]))t.nameOk=true;renderAiStep()});
 const ready=list.filter(x=>!x.confirmed&&!aiIssue(x)).length,button=$('#acceptAllAi');button.hidden=!ready;button.textContent=ready===list.length?`Aceitar os ${ready} itens`:`Aceitar ${ready} ${ready===1?'item':'itens'} sem pendência`;
}
async function acceptAllAi(){
 if(!cloudReady||!activeHousehold||!supabaseClient)return toast('Entre na residência antes de aceitar os itens.');
 const problem=readingProblem();if(problem&&!confirm(problem+'\n\nAceitar mesmo assim?'))return;
 const button=$('#acceptAllAi');if(button.disabled)return;button.disabled=true;let created=0,accepted=0;
 try{
  for(const it of aiReviewState){
   if(it.canceled||it.confirmed)continue;rematchAi(it);if(aiIssue(it))continue;
   if(!it.pid){
    const g=defaultCategory(itemName(it)),cat=dictionaryCategory(g.cat),sub=g.sub?dictionarySubcategoryName(g.cat,g.sub):'';
    const p={id:id(),name:itemName(it).slice(0,120),brand:it.brand||'',category:cat?.name||'Outros',subcategory:sub,categoryStatus:sub?'suggested':'pending',categorySource:'ai',unit:it.unit,pack_size:it.content,pack_unit:it.unit,min:0,barcode:''};
    const {error}=await supabaseClient.from('products').insert({id:p.id,household_id:activeHousehold,name:p.name,brand:p.brand||null,category:p.category,subcategory:p.subcategory||null,category_status:p.categoryStatus,category_source:'ai',base_unit:p.unit,pack_size:p.pack_size,pack_unit:p.pack_unit,min_stock:0,barcode:null});
    if(error)throw error;
    db.products.push(p);it.pid=p.id;created++;
   }
   it.confirmed=true;accepted++;
  }
  const left=aiReviewState.filter(x=>!x.canceled&&!x.confirmed).length;
  toast(`${accepted} itens aceitos${created?`, ${created} produtos novos`:''}.${left?` Falta revisar ${left}.`:''}`);
 }catch(err){console.error(err);toast('Falha ao cadastrar um produto: '+err.message+'. Os itens já aceitos foram mantidos.');}
 finally{button.disabled=false;aiFocus=null;localStorage.setItem(KEY,JSON.stringify(db));render();renderAiStep();}
}
$('#acceptAllAi').onclick=acceptAllAi;
function renderAiItems(items){aiFocus=null;aiReviewState=items.map(fixPrintedSize).map(it=>({...it,line:it.line>0?it.line:round2(it.count*it.price),pid:matchProduct(it)?.id||'',confirmed:false,canceled:false,edited:false}));aiSummaryConfirmed=false;aiReviewIndex=0;$('#aiSummary').hidden=false;$('#aiItemReview').hidden=true;$('#aiSummaryCount').textContent=`A IA identificou ${items.length} itens. Confirme estabelecimento, data e total antes de revisar cada produto.`;$('#applyAi').disabled=true;}
$('#aiTotal').addEventListener('input',()=>{if(aiSummaryConfirmed)updateAiTotalCheck()});
// Tutorial: tocar em uma etapa leva o vídeo até ela.
$$('[data-chapter]').forEach(b=>b.onclick=()=>{const v=$('#tutorialVideo'),go=()=>{v.currentTime=Number(b.dataset.chapter);v.play().catch(()=>{})};v.scrollIntoView({behavior:'smooth',block:'start'});if(v.readyState>0)go();else{v.addEventListener('loadedmetadata',go,{once:true});v.preload='metadata';v.load()}});
// A leitura às vezes troca o ano ("2020" por "2026"): data futura ou de mais de um ano pede confirmação.
function dateDoubt(d){
 if(!d)return '';const now=today(),shown=shortDate(d);if(d>now)return `${shown} ainda não chegou.`;
 return d<`${Number(now.slice(0,4))-1}${now.slice(4)}`?`${shown} foi há mais de um ano.`:'';
}
function showDateDoubt(){const t=dateDoubt($('#aiDate').value),h=$('#aiDateHint');h.hidden=!t;h.textContent=t&&t+' Confira o ano no cupom.'}
$('#aiDate').addEventListener('input',showDateDoubt);
$('#confirmAiSummary').onclick=()=>{if(!$('#aiMerchant').value.trim())return toast('Confirme o estabelecimento da compra.');if(!$('#aiDate').value)return toast('Confirme a data da compra.');showDateDoubt();if(dateDoubt($('#aiDate').value)&&!confirm(`${dateDoubt($('#aiDate').value)} A data da compra está certa?`)){$('#aiDate').focus();return}if(parseAiNumber($('#aiTotal').value,0)<=0&&!pendingAiExtraction?.autoTotal)return toast('Informe um total válido para a nota.');aiSummaryConfirmed=true;$('#aiSummary').hidden=true;$('#aiItemReview').hidden=false;renderAiStep()};
$('#discardAi').onclick=()=>{pendingAiExtraction=null;aiReviewState=[];$('#aiReviewPanel').hidden=true;$('#aiSummary').hidden=false;$('#aiItemReview').hidden=true;$('#aiItemCard').innerHTML='';$('#fileNames').textContent='';showPurchaseForm();toast('Leitura descartada. Nenhuma compra foi registrada.')};
$('#applyAi').onclick=()=>{if(!pendingAiExtraction||!aiSummaryConfirmed)return;const active=aiReviewState.filter(x=>!x.canceled);if(!active.length||active.some(x=>!x.confirmed))return toast('Confirme ou cancele individualmente todos os itens.');const canceledCount=aiReviewState.filter(x=>x.canceled).length;const math=aiPaid(),reviewedSum=math.sum,invoiceValue=math.paid,delta=Math.abs(math.gap);if(paidError(math))return toast(paidError(math));const summary=`CONFERÊNCIA CONCLUÍDA\n\n${aiReviewState.length} de ${aiReviewState.length} itens revisados.\nConfirmados: ${active.length}\nCancelados: ${canceledCount}\nSoma dos itens: ${aiMoney(reviewedSum)}${math.fees||math.discount?`\nTaxas e descontos: ${adjustText(math.fees,math.discount)}`:''}\nTotal pago: ${aiMoney(invoiceValue)}\n${!hasGap(delta)?'Os valores conferem.':`Diferença: ${aiMoney(delta)}.`}\n\nDeseja continuar para a etapa de finalização da compra?`;if(hasGap(delta)&&!confirm(summary))return;const mapped=[];for(const it of active){if(!it.pid||it.count<=0||it.content<=0||it.price<0||it.line<0)return toast('Há item com dados inválidos.');mapped.push({pid:it.pid,count:it.count,content:it.content,unit:it.unit,price:it.price,line:it.line,description:it.description,edited:it.edited})}$('#market').value=$('#aiMerchant').value.trim();$('#purchaseDate').value=$('#aiDate').value||today();$('#purchaseFees').value=math.fees?math.fees.toFixed(2):'';$('#purchaseDiscount').value=math.discount?math.discount.toFixed(2):'';$('#invoiceTotal').value=delta<0.01||!invoiceValue?'':invoiceValue.toFixed(2);$('#purchaseItems').innerHTML='';for(const it of mapped){const tr=itemRow();tr.querySelector('.it-product').value=it.pid;tr.querySelector('.it-count').value=it.count;tr.querySelector('.it-pack').value=it.content;tr.querySelector('.it-unit').value=it.unit;tr.querySelector('.it-price').value=it.price.toFixed(2);tr.querySelector('.it-total').value=round2(it.line).toFixed(2);tr.dataset.originalDescription=it.description+(it.edited?' [EDITADO NA REVISÃO]':'');$('#purchaseItems').append(tr)}updatePurchaseSum();$('#purchaseNote').value='Importado da nota fiscal por IA e revisado.';$('#purchaseFeedback').textContent=`Revisão concluída: ${mapped.length} ${mapped.length===1?'item':'itens'}. ${hasGap(delta)?`O total pago não bate por ${money(delta)}. Se for taxa ou desconto, informe abaixo dos itens.`:'Os valores conferem.'}`;$('#aiReviewPanel').hidden=true;showPurchaseForm(true);page('notas');$('#purchasePanel').scrollIntoView({behavior:'smooth',block:'start'});toast('Falta só lançar: toque em “Lançar compra no estoque”.');pendingAiExtraction=null;};

// Silvinho AI — consultas históricas somente leitura. A função de servidor valida o JWT.
// O Markdown é convertido localmente; todo texto recebido é escapado antes de gerar HTML.
const silvinhoHistory=[];
function silvinhoEscapeHtml(value){
 return String(value??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
}
function silvinhoInlineMarkdown(value){
 let s=silvinhoEscapeHtml(value);
 s=s.replace(/`([^`]+)`/g,'<code>$1</code>');
 s=s.replace(/\*\*(.+?)\*\*/g,'<strong>$1</strong>');
 s=s.replace(/__(.+?)__/g,'<strong>$1</strong>');
 s=s.replace(/(?<!\*)\*([^*\n]+)\*(?!\*)/g,'<em>$1</em>');
 s=s.replace(/(?<!_)_([^_\n]+)_(?!_)/g,'<em>$1</em>');
 return s;
}
function silvinhoSplitTableRow(line){
 return line.trim().replace(/^\|/,'').replace(/\|$/,'').split('|').map(cell=>cell.trim());
}
function silvinhoMarkdownToHtml(markdown){
 const lines=String(markdown??'').replace(/\r\n?/g,'\n').split('\n');
 const out=[];let paragraph=[],listType=null,listItems=[],tableRows=[];
 const flushParagraph=()=>{if(paragraph.length){out.push('<p>'+paragraph.map(silvinhoInlineMarkdown).join('<br>')+'</p>');paragraph=[];}};
 const flushList=()=>{if(listItems.length){const tag=listType==='ol'?'ol':'ul';out.push('<'+tag+'>'+listItems.map(x=>'<li>'+silvinhoInlineMarkdown(x)+'</li>').join('')+'</'+tag+'>');listItems=[];}listType=null;};
 const flushTable=()=>{if(tableRows.length){const head=tableRows[0];const body=tableRows.slice(1).filter(row=>!row.every(c=>/^:?-{3,}:?$/.test(c)));out.push('<div class="silvinho-table-wrap"><table><thead><tr>'+head.map(c=>'<th>'+silvinhoInlineMarkdown(c)+'</th>').join('')+'</tr></thead><tbody>'+body.map(row=>'<tr>'+head.map((_,i)=>'<td>'+silvinhoInlineMarkdown(row[i]??'')+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>');tableRows=[];}};
 for(let i=0;i<lines.length;i++){
  const line=lines[i],trim=line.trim();
  if(!trim){flushParagraph();flushList();flushTable();continue;}
  const next=lines[i+1]?.trim()||'';
  if(trim.startsWith('|')&&trim.includes('|')&&next.startsWith('|')&&/^[|:\-\s]+$/.test(next)){
   flushParagraph();flushList();flushTable();tableRows.push(silvinhoSplitTableRow(line));i++;continue;
  }
  if(tableRows.length&&trim.startsWith('|')){tableRows.push(silvinhoSplitTableRow(line));continue;}else flushTable();
  const heading=trim.match(/^(#{1,4})\s+(.+)$/);
  if(heading){flushParagraph();flushList();const level=heading[1].length;out.push('<h'+level+'>'+silvinhoInlineMarkdown(heading[2])+'</h'+level+'>');continue;}
  if(/^[-*_]{3,}$/.test(trim)){flushParagraph();flushList();out.push('<hr>');continue;}
  const ordered=trim.match(/^\d+[.)]\s+(.+)$/),unordered=trim.match(/^[-*+]\s+(.+)$/);
  if(ordered||unordered){flushParagraph();const type=ordered?'ol':'ul';if(listType&&listType!==type)flushList();listType=type;listItems.push((ordered||unordered)[1]);continue;}
  flushList();paragraph.push(trim);
 }
 flushParagraph();flushList();flushTable();
 return out.join('');
}
function appendSilvinhoMessage(role,text){const box=$('#silvinhoMessages');const welcome=box.querySelector('.silvinho-welcome');if(welcome)welcome.remove();const el=document.createElement('div');el.className='silvinho-message '+role;if(role==='assistant')el.innerHTML=silvinhoMarkdownToHtml(text);else el.textContent=text;box.append(el);box.scrollTop=box.scrollHeight;return el;}
// ===== Silvinho: comandos de estoque e voz =====
// O comando é entendido aqui no app; nada é gravado sem o toque em "Tirar".
const plainText=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const wordStems=v=>plainText(v).replace(/[^a-z0-9]+/g,' ').trim().split(' ').filter(Boolean).map(w=>w.replace(/(oes|aes)$/,'ao').replace(/([rz])es$/,'$1').replace(/s$/,''));
const SPOKEN_NUMBERS={um:1,uma:1,dois:2,duas:2,tres:3,quatro:4,cinco:5,seis:6,sete:7,oito:8,nove:9,dez:10,onze:11,doze:12,quinze:15,vinte:20,trinta:30,meio:.5,meia:.5};
const SPOKEN_UNITS={g:'g',grama:'g',gramas:'g',kg:'kg',quilo:'kg',quilos:'kg',kilo:'kg',kilos:'kg',l:'L',litro:'L',litros:'L',ml:'ml',mililitro:'ml',mililitros:'ml'};
const PACK_WORDS='unidades?|un|pacotes?|caixas?|garrafas?|latas?|potes?|frascos?|barras?|rolos?|sacos?|vidros?|bandejas?|embalagens?';
const REMOVE_VERBS=/\b(remov\w*|tir(?:a|e|ar|ei|ou|amos)|retir\w*|us(?:a|e|ar|ei|ou|amos)|consum(?:i|ir|iu|imos|a)|(?:dar?|de|dei) baixa|baixar?|joguei fora|jogar fora|estrag(?:ou|aram)|venceu|venceram|acab(?:ou|aram|ei|amos))\b/;
// Retorna null quando a frase não é um pedido de saída.
function parseStockCommand(text){
 let t=' '+plainText(text).replace(/(\d)[.,](\d)/g,'$1.$2').replace(/[!?;:"“”]/g,' ').replace(/\s+/g,' ').trim()+' ';
 if(/\?/.test(text)||/\b(quanto|quantos|quantas|qual|quais|que|quando|como|onde|receita)\b/.test(t))return null;
 const verb=t.match(REMOVE_VERBS);if(!verb)return null;
 const loss=/joguei|jogar fora|estrag|venc/.test(verb[0]),finished=/^acab/.test(verb[0]);
 t=t.replace(verb[0],' ').replace(/\b(silvinho|por favor|pode|poderia|voce|eu|nos|quero|queria|preciso|agora|hoje|fora|em|com|(?:d|n)?[oa] (?:meu |nosso |minha |nossa )?(?:estoque|despensa|armario|casa))\b/g,' ').replace(/\s+/g,' ').trim();
 // "um litro e meio", "2 quilos e meio"
 t=t.replace(/\b(\d+|[a-z]+) (litros?|quilos?|kilos?|kg) e mei[oa]\b/g,(all,n,u)=>{const v=Number(n)||SPOKEN_NUMBERS[n];return v?`${v+.5} ${u}`:all});
 const number='\\d+(?:\\.\\d+)?|(?:'+Object.keys(SPOKEN_NUMBERS).sort((a,b)=>b.length-a.length).join('|')+')\\b';
 const parts=t.split(new RegExp(`\\s*,\\s*(?:e\\s+)?|\\s+(?:e|mais)\\s+(?=(?:${number}|o|a|os|as|todos?|todas?|metade|terco|quarto|\\d\\/\\d)\\s)`)).filter(Boolean);
 return parts.map(part=>{
  let p=part.replace(/^(de|do|da|dos|das)\s+/,'').trim(),all=finished,qty=null,unit=null,fraction=null,m;
  // "metade do leite", "um terço do arroz", "1/4 do queijo", "três quartos da água"
  if(m=p.match(/^(?:a |[oa] )?(metade|tres quartos|3 quartos|dois tercos|2 tercos|(?:um |1 )?terco|(?:um |1 )?quarto|([1-9])\/([1-9]))\s+(?:de |do |da |dos |das )?(?:(?:um|uma|1) )?(?:(?:pacote|caixa|garrafa|lata|pote|frasco|saco|barra|vidro)s? (?:de |do |da ))?/)){
   fraction=m[2]?Number(m[2])/Number(m[3]):/metade/.test(m[1])?.5:/(tres|3) quartos/.test(m[1])?.75:/(dois|2) tercos/.test(m[1])?2/3:/terco/.test(m[1])?1/3:.25;
   if(fraction>0&&fraction<=1){p=p.slice(m[0].length);all=false}else fraction=null;
  }
  if(m=p.match(/^(tod[oa]s?(?: [oa]s?)?|o resto d[eoa]s?)\s+/)){all=true;p=p.slice(m[0].length)}
  p=p.replace(/^[oa]s?\s+/,'');
  if(m=p.match(new RegExp(`^(${number})\\s*(?=[a-z])`))){qty=Number(m[1])||SPOKEN_NUMBERS[m[1]];p=p.slice(m[0].length).trim();all=false}
  if(m=p.match(/^(duzias?)\s+(de\s+)?/)){qty=(qty||1)*12;p=p.slice(m[0].length)}
  if(m=p.match(/^([a-z]+)\s+(?:de|do|da)\s+/)){if(SPOKEN_UNITS[m[1]]){unit=SPOKEN_UNITS[m[1]];p=p.slice(m[0].length)}}
  if(!unit)p=p.replace(new RegExp(`^(${PACK_WORDS})\\s+(?:de|do|da)\\s+`),'');
  p=p.replace(/[.\s]+$/,'').replace(/^(de|do|da|dos|das)\s+/,'').trim();
  return {name:p,qty:qty??1,unit,all,loss,fraction};
 }).filter(x=>x.name);
}
// Do mais exato ao mais amplo: nome, abreviação do cupom, tipo do produto.
function findStockProducts(name){
 const keys=wordStems(name).filter(k=>!['de','do','da','em','com','o','a'].includes(k));if(!keys.length)return [];
 const list=activeProducts(),abbreviations=[['lv','lava'],['sab','sabao'],['refrig','refrigerante'],['desinf','desinfetante'],['amac','amaciante']];
 const tests=[
  p=>{const w=new Set(wordStems(cleanProductName(p.name)));return keys.every(k=>w.has(k))},
  p=>{const w=wordStems(cleanProductName(p.name));return keys.every(k=>w.some(x=>x===k||(x.length>=4&&k.startsWith(x))||abbreviations.some(([a,b])=>x===a&&k===b)))},
  p=>{const w=new Set(wordStems(p.subcategory));return keys.every(k=>w.has(k))},
  p=>{const hit=dictionarySuggest(name);return !!hit&&p.subcategory===hit.subcategory.name&&p.category===hit.category.name},
 ];
 for(const test of tests){const found=list.filter(test);if(found.length){const have=found.filter(p=>productBalance(p.id)>1e-9);return have.length?have:found}}
 return [];
}
function commandQuantity(p,item){
 const balance=productBalance(p.id);if(item.all)return balance;if(item.fraction)return fractionOf(p,item.fraction,item.ofAll);
 if(!item.unit)return p.unit==='un'?item.qty:normalizedQuantity(p,item.qty,num(p.pack_size)||1,p.pack_unit);
 if(p.unit==='un'){const size=parseSize(p.name),want={g:['kg',.001],kg:['kg',1],ml:['L',.001],L:['L',1]}[item.unit];return size?.[want[0]]?item.qty*want[1]/size[want[0]]:null}
 return normalizedQuantity(p,item.qty,1,item.unit);
}
let speakReplies=false,pendingCard=null;
// A voz padrão do aparelho costuma ser a mais robótica: escolhe a mais natural entre as instaladas.
const VOICE_KEY='despensa_voz';
function brazilianVoices(){
 if(!('speechSynthesis' in window))return [];
 const score=v=>(/natural|neural|premium/i.test(v.name)?8:0)+(/enhanced|aprimorad|siri/i.test(v.name)?6:0)+(/google/i.test(v.name)?4:0)+(/luciana|francisca|thalita|antonio|fernanda/i.test(v.name)?2:0)+(v.localService===false?1:0)-(/compact|espeak|eloquence|\b(eddy|flo|grandma|grandpa|reed|rocko|sandy|shelley|vovó|vovô)\b/i.test(v.name)?8:0);
 return speechSynthesis.getVoices().filter(v=>/^pt[-_]br/i.test(v.lang)).sort((a,b)=>score(b)-score(a));
}
function chosenVoice(){const list=brazilianVoices();let saved='';try{saved=localStorage.getItem(VOICE_KEY)||''}catch{}return list.find(v=>v.voiceURI===saved)||list[0]||null}
// "3 un de SABONETE DOVE 90G" vira "3 unidades de sabonete dove 90 gramas".
function speakable(text){
 const units={un:['unidade','unidades'],kg:['quilo','quilos'],g:['grama','gramas'],l:['litro','litros'],ml:['mililitro','mililitros']};
 return String(text).replace(/[*#_`]/g,'').replace(/^- /gm,'').replace(/(\p{L})\.(?=\p{L})/gu,'$1 ').replace(/(\d+(?:[.,]\d+)?)\s*(un|kg|ml|g|l)\b/gi,(all,n,u)=>`${n} ${units[u.toLowerCase()][Number(n.replace(/\./g,'').replace(',','.'))<2?0:1]}`).replace(/(?<!\p{L})\p{Lu}{3,}(?!\p{L})/gu,w=>w.toLocaleLowerCase('pt-BR')).replace(/\n+/g,'. ').replace(/([.!?])\s*\./g,'$1').slice(0,400);
}
function sayAloud(text){
 speechSynthesis.cancel();const u=new SpeechSynthesisUtterance(speakable(text)),voice=chosenVoice();
 u.lang='pt-BR';if(voice)u.voice=voice;speechSynthesis.speak(u);
}
function renderVoices(){
 const list=brazilianVoices(),s=$('#voiceSelect'),now=chosenVoice();s.innerHTML=list.length?list.map((v,i)=>`<option value="${esc(v.voiceURI)}">${esc(v.name)}${i?'':' (recomendada)'}</option>`).join(''):'<option value="">Voz padrão do aparelho</option>';
 s.disabled=!list.length;if(now)s.value=now.voiceURI;$('#voiceHint').textContent=list.length>1?'Ouça e escolha a que soar melhor. Vale só neste aparelho.':'Este aparelho só oferece esta voz em português do Brasil. Se instalar outra nas configurações de voz do sistema, ela aparece aqui.';
}
$('#voiceSelect').onchange=e=>{try{localStorage.setItem(VOICE_KEY,e.target.value)}catch{}};
$('#tryVoice').onclick=()=>{if(!('speechSynthesis' in window))return toast('Este navegador não fala.');try{sayAloud('Oi, eu sou o Silvinho. Coloquei na lista: arroz, feijão e 2 L de leite.')}catch(err){toast('Não consegui falar: '+err.message)}};
if('speechSynthesis' in window)speechSynthesis.addEventListener?.('voiceschanged',renderVoices);
function speak(text){
 if(!speakReplies||!('speechSynthesis' in window))return;
 try{sayAloud(text)}catch(err){console.warn(err)}
}
function silvinhoSays(text){const el=appendSilvinhoMessage('assistant',text);speak(text);return el}
async function insertStockOut(p,quantity,type,note){
 const row={household_id:activeHousehold,product_id:p.id,movement_type:type,quantity_delta:quantity,unit:p.unit,note,moved_at:today()};
 const {error}=await supabaseClient.from('stock_movements').insert(row);if(error)throw error;
}
async function runStockCommand(items){
 if(!cloudReady||!supabaseClient||!activeHousehold)return silvinhoSays('Entre na sua conta para eu mexer no estoque.');
 for(const item of items)await proposeStockOut(item);
}
function proposeStockOut(item,chosen){
 const found=chosen?[chosen]:findStockProducts(item.name);
 if(!found.length)return silvinhoSays(`Não encontrei “${item.name}” nos seus produtos. Tente o nome que aparece na Despensa.`);
 if(found.length>1){
  const el=silvinhoSays(`Qual ${item.name}?`),box=document.createElement('div');box.className='silvinho-choices';
  found.slice(0,8).forEach(p=>{const b=document.createElement('button');b.type='button';b.className='secondary';b.textContent=`${cleanProductName(p.name)} (${qtyText(productBalance(p.id),p.unit)})`;b.onclick=()=>{box.remove();proposeStockOut(item,p)};box.append(b)});
  el.append(box);scrollSilvinho();return;
 }
 const p=found[0],name=cleanProductName(p.name),balance=productBalance(p.id);let q=commandQuantity(p,item);
 if(balance<=1e-9)return silvinhoSays(`${name} já está zerado no estoque.`);
 if(q===null||!(q>0))return silvinhoSays(`${name} é controlado em ${p.unit}. Diga a quantidade em ${p.unit==='un'?'unidades':p.unit}.`);
 const short=q>balance+1e-9;if(short)q=balance;q=Number(q.toFixed(4));
 const left=Math.max(0,balance-q),el=silvinhoSays(short?`Só tem ${qtyText(balance,p.unit)} de ${name}. Tiro tudo?`:`Tirar ${qtyText(q,p.unit)} de ${name}?`);
 const card=document.createElement('div');card.className='silvinho-confirm';
 card.innerHTML=`<p>Estoque: <b>${qtyText(balance,p.unit)}</b> agora, <b>${left<=1e-9?'zerado':qtyText(left,p.unit)}</b> depois.</p><div><button type="button" class="primary">Tirar</button><button type="button" class="secondary">Cancelar</button></div>`;
 const bases=fractionBases(p);
 const [yes,no]=card.querySelectorAll('button');
 const close=()=>{card.remove();if(pendingCard?.card===card)pendingCard=null};
 no.onclick=()=>{close();silvinhoSays('Tudo bem, não tirei nada.')};
 yes.onclick=async()=>{
  if(yes.disabled)return;yes.disabled=no.disabled=true;
  try{
   await loadCloudData();if(!cloudReady)throw new Error('sem conexão com a nuvem');
   if(q>productBalance(p.id)+1e-9){close();return silvinhoSays(`O estoque de ${name} mudou. Agora tem ${qtyText(productBalance(p.id),p.unit)}. Peça de novo.`)}
   const wasListed=!!listItemOf(p.id);await insertStockOut(p,-q,item.loss?'loss':'consumption','Pelo Silvinho');close();await loadCloudData();
   const done=silvinhoSays(`Pronto, tirei ${qtyText(q,p.unit)} de ${name}. ${productBalance(p.id)<=1e-9?'Acabou.':`Restam ${qtyText(productBalance(p.id),p.unit)}.`}`);
   const undo=document.createElement('button');undo.type='button';undo.className='text-btn';undo.textContent='Desfazer';done.append(undo);offerNoRestock(done,p.id,wasListed);
   undo.onclick=async()=>{if(undo.disabled)return;undo.disabled=true;try{await insertStockOut(p,q,'adjustment','Desfeito pelo Silvinho');undo.remove();await loadCloudData();silvinhoSays(`Desfeito. ${name} voltou para ${qtyText(productBalance(p.id),p.unit)}.`)}catch(err){undo.disabled=false;silvinhoSays('Não consegui desfazer: '+err.message)}};
   scrollSilvinho();
  }catch(err){console.error(err);yes.disabled=no.disabled=false;silvinhoSays('Não consegui tirar do estoque: '+err.message)}
 };
 // Fração com mais de uma embalagem: por padrão é de uma; oferece trocar para o total.
 if(item.fraction&&!item.ofAll&&bases.pack){const b=document.createElement('button');b.type='button';b.className='text-btn';b.textContent=`Era de tudo que tem (${qtyText(fractionOf(p,item.fraction,true),p.unit)})`;b.onclick=()=>{close();proposeStockOut({...item,ofAll:true},p)};card.append(b)}
 el.append(card);pendingCard={card,yes,no};scrollSilvinho();
}
function scrollSilvinho(){const box=$('#silvinhoMessages');box.scrollTop=box.scrollHeight;box.lastElementChild?.scrollIntoView({block:'nearest'})}
// Entrada única para texto e voz.
async function handleSilvinho(text){
 appendSilvinhoMessage('user',text);const t=plainText(text).replace(/[^a-z ]/g,'').trim();
 if(pendingCard&&/^(sim|isso|pode|pode tirar|confirma|confirmar|tira|tirar|ok|certo)$/.test(t))return pendingCard.yes.click();
 if(pendingCard&&/^(nao|cancela|cancelar|deixa|nada)$/.test(t))return pendingCard.no.click();
 const wish=parseListCommand(text);if(wish)return runListCommand(wish,text);
 if(/\b(adicion\w*|acrescent\w*|coloc\w*|bot(a|e|ar|ei))\b/.test(t)&&/\b(estoque|despensa)\b/.test(t))return silvinhoSays('Por enquanto eu só tiro do estoque. Para acrescentar, leia a nota da compra ou use Consumo, em “Ajuste: acrescentar”.');
 const command=parseStockCommand(text);
 if(command?.length)return runStockCommand(command);
 if(command)return silvinhoSays('O que você quer tirar? Diga, por exemplo: “tirar 1 sabonete”.');
 await askSilvinho(text);scrollSilvinho();
}
const SpeechEngine=window.SpeechRecognition||window.webkitSpeechRecognition;let recognition=null;
const VOICE={
 silvinho:{mic:'#silvinhoMic',field:'#silvinhoQuestion',idle:'Escreva aqui',label:'Falar com o Silvinho',done:t=>{speakReplies=true;handleSilvinho(t)}},
 list:{hold:true,status:'#listFeedback',box:'#listForm',mic:'#listMic',field:'#listText',idle:'Ex.: leite, 2 kg de arroz',label:'Falar os itens da lista',done:t=>addSpokenToList(t,'voice')},
 buy:{hold:true,status:'#buyStatus',box:'#buyControls',mic:'#buyMic',field:'#buyText',idle:'Ex.: 2 leites 10 reais, arroz de 5 quilos 28,90, meio quilo de queijo 22',label:'Falar os itens comprados',append:true,done:()=>{}},
};
function setListening(on,v=VOICE.silvinho){const b=$(v.mic);b.classList.toggle('listening',on);b.setAttribute('aria-pressed',String(on));b.setAttribute('aria-label',on?'Parar de ouvir':v.label);$(v.field).placeholder=on?'Pode falar...':v.idle;if(v.hold){$(v.field).readOnly=on;$(v.status).textContent='';$(v.box).classList.toggle('recording',on);$(v.box).querySelector('.voice-controls').hidden=!on;showPaused(v,false)}}
function showPaused(v,paused,why=''){const box=$(v.box);box.classList.toggle('paused',paused);box.querySelector('[data-voice=pause]').textContent=paused?'Continuar':'Pausar';box.querySelector('.voice-state').textContent=paused?why||'Pausado':'Gravando...'}
// Junta os trechos entre pausas. "2 quilos de" + "arroz" é o mesmo item, então não leva vírgula.
function joinSpeech(a,b){return !a||!b?a||b:/(^|\s)(de|do|da|com|sem|por|a|e|\d+|uma?|dois|duas|tr[eê]s|meio|meia|reais|quilos?|litros?|pacotes?)$/i.test(a)&&!/(^|\s)reais$/i.test(a)&&!/\d$/.test(a)?`${a} ${b}`:`${a}, ${b}`}
const SILENCE_LIMIT=120000;
// O navegador encerra o reconhecimento a cada silêncio. Com "hold", o app religa sozinho; quem pausa e finaliza é a pessoa.
// Imprevistos (sem internet, troca de aplicativo, silêncio longo) viram pausa: nada do que foi dito se perde.
function toggleListening(v=VOICE.silvinho){
 if(recognition){recognition.stop();return}
 if(!SpeechEngine){$(v.field).focus();return toast('Este navegador não ouve a voz. Use o microfone do teclado para ditar.')}
 window.speechSynthesis?.cancel();
 const before=v.append?$(v.field).value.trim().replace(/[,\s]+$/,''):'';let spoken='',heard='',rec=null,timer=0,stopping=false,paused=false,failed='',quick=0,lastVoice=Date.now(),lock=null;
 const all=()=>joinSpeech(spoken,heard),shown=()=>joinSpeech(before,all()),show=()=>{const f=$(v.field);f.value=shown();f.scrollTop=f.scrollHeight};
 const finish=()=>{
  clearTimeout(timer);lock?.release?.().catch(()=>{});lock=null;const text=all();recognition=null;setListening(false,v);$(v.field).value=v.append||(v.hold&&failed)?shown():'';if(failed==='aborted')return;
  const problem=failed==='not-allowed'||failed==='service-not-allowed'?'O microfone está bloqueado. Libere nas permissões do site e toque de novo.':failed==='network'?'Sem conexão para entender a voz. Tente de novo ou escreva.':'';
  if(text){if(problem)toast('A gravação parou: '+problem+' O que você já disse foi mantido.',8000);return v.done(text)}
  toast(problem||'Não ouvi nada. Toque no microfone e fale de novo.');
 };
 const rest=why=>{paused=true;failed='';quick=0;lock?.release?.().catch(()=>{});lock=null;showPaused(v,true,why)};
 const awake=()=>{if(v.hold)navigator.wakeLock?.request('screen').then(x=>{if(recognition&&!paused)lock=x;else x.release()}).catch(()=>{})};
 const listen=()=>{
  const own=rec=new SpeechEngine(),began=Date.now();own.lang='pt-BR';own.interimResults=true;own.continuous=false;own.maxAlternatives=1;
  own.onresult=e=>{if(own!==rec)return;heard=[...e.results].map(x=>x[0].transcript).join(' ').trim();lastVoice=Date.now();show()};
  own.onerror=e=>{if(own===rec)failed=e.error};
  own.onend=()=>{
   if(own!==rec)return;rec=null;quick=!heard&&Date.now()-began<400?quick+1:0;spoken=all();heard='';
   const pause=!failed||failed==='no-speech'||(failed==='aborted'&&!stopping&&!document.hidden);
   if(!v.hold||stopping||(!pause&&failed!=='network'&&failed!=='aborted'))return finish();
   if(paused)return rest();
   if(failed==='network')return rest('Pausado: sem internet');
   if(document.hidden)return rest();
   if(quick>5)return rest('Pausado: o microfone parou');
   if(Date.now()-lastVoice>SILENCE_LIMIT)return rest('Pausado: 2 minutos sem ouvir nada');
   failed='';again(quick?300:0);
  };
  own.start();
 };
 const again=(wait,tries=0)=>{timer=setTimeout(()=>{try{listen()}catch(err){rec=null;if(tries<5)again(300,tries+1);else if(v.hold)rest('Pausado: o microfone parou');else finish()}},wait)};
 recognition={target:v,pause(){if(paused){paused=false;failed='';lastVoice=Date.now();showPaused(v,false);awake();again(0)}else{paused=true;clearTimeout(timer);showPaused(v,true);rec?rec.stop():rest()}},stop(){stopping=true;clearTimeout(timer);rec?rec.stop():finish()},abort(){stopping=true;clearTimeout(timer);if(rec)rec.abort();else{failed='aborted';finish()}}};
 try{listen();setListening(true,v);awake()}
 catch(err){recognition=null;setListening(false,v);toast('Não consegui abrir o microfone: '+err.message)}
}
$$('[data-voice=pause]').forEach(b=>b.onclick=()=>recognition?.pause());$$('[data-voice=stop]').forEach(b=>b.onclick=()=>recognition?.stop());
$('#silvinhoMic').onclick=()=>toggleListening();$('#listMic').onclick=()=>toggleListening(VOICE.list);$('#buyMic').onclick=()=>toggleListening(VOICE.buy);
$('#silvinhoFab').onclick=()=>{page('silvinho');if(SpeechEngine)toggleListening();else $('#silvinhoQuestion').focus()};
async function askSilvinho(question){
 if(!supabaseClient||!cloudReady||!activeHousehold){appendSilvinhoMessage('assistant','Para consultar seus registros, conecte-se ao Supabase, entre na sua conta e confirme a residência.');return;}
 const {data:{session}}=await supabaseClient.auth.getSession();if(!session?.access_token){appendSilvinhoMessage('assistant','Sua sessão expirou. Entre novamente nas Configurações.');return;}
 const url=(db.settings.url||'').replace(/\/$/,'')+'/functions/v1/silvinho-assistant';
 const loading=appendSilvinhoMessage('assistant','Consultando seus registros...');
 try{const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json','apikey':db.settings.key,'Authorization':'Bearer '+session.access_token},body:JSON.stringify({question})});const payload=await r.json().catch(()=>({}));if(!r.ok)throw new Error(payload.error||payload.message||('Falha HTTP '+r.status));const answer=payload.answer||'Não foi possível produzir uma resposta com os dados disponíveis.';loading.innerHTML=silvinhoMarkdownToHtml(answer);speak(answer);}catch(err){loading.textContent='Não consegui consultar os registros: '+err.message+'';}
}
$('#silvinhoForm')?.addEventListener('submit',async e=>{e.preventDefault();const input=$('#silvinhoQuestion'),q=input.value.trim();if(!q)return;if(recognition){recognition.abort()}speakReplies=false;input.value='';$('#silvinhoSend').disabled=true;try{await handleSilvinho(q)}finally{$('#silvinhoSend').disabled=false}});
$$('[data-silvinho-prompt]').forEach(b=>b.addEventListener('click',()=>{$('#silvinhoQuestion').value=b.dataset.silvinhoPrompt;$('#silvinhoForm').requestSubmit()}));

// ===== Lista de compras =====
// O banco põe na lista o que acabou (ou chegou ao mínimo) e tira o que foi comprado.
let listReady=false,listBusy=false;
async function loadList(){
 if(!supabaseClient||!activeHousehold)return;
 try{db.list=(await fetchAll('shopping_list_items','*')).map(x=>({id:x.id,product_id:x.product_id||null,name:x.name,quantity:num(x.quantity)||null,unit:x.unit||null,source:x.source,doubt:!!x.needs_review,checked:!!x.checked,created_at:x.created_at}));listReady=true;localStorage.setItem(KEY,JSON.stringify(db))}
 catch(err){listReady=false;console.error('Lista de compras:',err)}
}
async function refreshList(){if(!cloudReady||cloudBusy)return;await loadList();renderList()}
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&document.body.dataset.page==='lista')refreshList()});
// Produto unificado depois de entrar na lista: vale o que ficou ativo.
function listProduct(it){const p=product(it.product_id);return p?.merged_into_id?product(p.merged_into_id)||p:p}
function listItemOf(pid){return (db.list||[]).find(it=>it.product_id&&listProduct(it)?.id===pid)}
function listName(it){return cleanProductName(listProduct(it)?.name||it.name)}
const LINK_WORDS=['de','do','da','dos','das','com','sem','para','pra','em','ao'];
// Itens comuns de mercado que o dicionário de segmentos não traz.
const EVERYDAY='carne|carne de sol|costela|picanha|file|cerveja|vinho|cachaca|gelo|coca cola|guarana|energetico|achocolatado|granola|cereal|leite condensado|leite de coco|sorvete|bolo|rapadura|tapioca|goma|cuscuz|farofa|tempero|molho|pasta de dente|papel toalha|papel aluminio|papel filme|guardanapo|copo descartavel|alcool|sabao|sabao em barra|cloro|inseticida|fosforo|vela|pilha|lampada|fralda|lenco umedecido|algodao|cotonete|barbeador|racao|areia de gato|limao|morango|maracuja|acerola|caju|abacate|melao|kiwi|chuchu|repolho|vagem|jerimum|abobora|milho|batata|verdura|fruta|legume|linguica|calabresa|queijo ralado|catchup|oleo|vinagre|fermento|biscoito recheado|salgadinho|amendoim|castanha|refresco|rodo|balde|prestobarba|enxaguante bucal|creme de cabelo|hidratante|protetor solar'.split('|');
const GROCERIES=(()=>{
 const map=new Map(),put=(text,rank,sub,cat)=>{const k=wordStems(text).join(' ');if(!k)return;const old=map.get(k);if(!old||rank<old.rank)map.set(k,{rank,kinds:sub?[{sub,cat}]:[]});else if(old.rank===rank&&sub)old.kinds.push({sub,cat})};
 for(const c of PRODUCT_DICTIONARY.categories)if(c.id!=='outros')for(const sub of c.subcategories){put(sub.name,0,sub.name,c.name);for(const a of sub.aliases||[]){put(a,1,sub.name,c.name);const head=a.trim().split(/[\s-]+/)[0];if(!['prato','minas','pano','produto'].includes(plainText(head)))put(head,2,sub.name,c.name)}}
 for(const x of EVERYDAY){const hit=dictionarySuggest(x);put(x,3,hit?.subcategory.name,hit?.category.name)}
 return map;
})();
// O item conhecido mais longo no começo do texto: "leite condensado" antes de "leite".
function groceryAt(stems,at=0){for(let n=Math.min(4,stems.length-at);n>0;n--){const hit=GROCERIES.get(stems.slice(at,at+n).join(' '));if(hit)return {n,...hit}}return null}
const sameWord=(word,key)=>word===key||(word.length>=4&&key.startsWith(word))||[['lv','lava'],['sab','sabao'],['desinf','desinfetante'],['amac','amaciante']].some(([a,b])=>word===a&&key===b);
const KNOWN_SEGMENTS=new Set(PRODUCT_DICTIONARY.categories.flatMap(c=>c.subcategories.map(x=>x.name)));
function listCandidates(name){
 const keys=wordStems(name).filter(k=>!LINK_WORDS.includes(k));if(!keys.length)return [];
 const kinds=groceryAt(wordStems(name))?.kinds||[];
 return activeProducts().filter(p=>{
  const words=wordStems(cleanProductName(p.name));if(!keys.every(k=>words.some(w=>sameWord(w,k))))return false;
  if(keys.length===1&&(!sameWord(words[0]||'',keys[0])||words[1]==='de'))return false;// "queijo" e "pão" não são "pão de queijo"
  return needsSegment(p)||!kinds.length||!KNOWN_SEGMENTS.has(p.subcategory)||kinds.some(k=>k.sub===p.subcategory);// "água" não é "água sanitária"
 });
}
const MODIFIERS=new Set(wordStems('integral desnatado semidesnatado condensado branco preto carioca verde vermelho amarelo doce salgado light diet zero grande pequeno medio liquido po barra ralado fatiado moido congelado fresco frances caseiro refinado cristal demerara mascavo higienico toalha aluminio filme dental sanitaria mineral gas lactose macio neutro tinto suave seco cheddar extra virgem parboilizado inglesa prata nanica pera gala fuji italiano maduro descartavel tradicional original'));
const isNumberWord=w=>/^\d+([.,]\d+)?$/.test(w)||w in SPOKEN_NUMBERS;
// Divide "arroz feijão 2 leites" mesmo sem vírgulas, a partir do que o app conhece.
function splitSpoken(part){
 const words=part.split(' ').filter(Boolean),plain=words.map(plainText),stems=plain.map(w=>wordStems(w)[0]||w),out=[];let cur=null;
 const brands=new Set(activeProducts().flatMap(p=>wordStems(cleanProductName(p.name)).slice(1)));
 const start=i=>{const n=groceryAt(stems,i)?.n||1;cur.words.push(...words.slice(i,i+n));cur.head=true;return i+n-1};
 for(let i=0;i<words.length;i++){
  const w=plain[i],after=cur?.head&&LINK_WORDS.includes(plain[i-1]);
  if(isNumberWord(w)&&!after){out.push(cur={words:[words[i]],head:false});continue}
  if(cur&&!cur.head){if(SPOKEN_UNITS[w]||LINK_WORDS.includes(w)||/^duzias?$/.test(w)||new RegExp(`^(${PACK_WORDS})$`).test(w))cur.words.push(words[i]);else i=start(i);continue}
  if(!cur&&LINK_WORDS.includes(w))continue;
  if(cur&&(after||LINK_WORDS.includes(w)||/^\d+([.,]\d+)?(kg|g|ml|l)$/.test(w)||((MODIFIERS.has(stems[i])||brands.has(stems[i]))&&!GROCERIES.has(stems[i])))){cur.words.push(words[i]);continue}
  out.push(cur={words:[],head:false});i=start(i);
 }
 return out.map(x=>x.words.join(' '));
}
function spokenItem(text){
 let t=text.trim(),qty=null,unit=null,m;const first=()=>plainText(t.split(' ')[0]||''),drop=()=>{t=t.split(' ').slice(1).join(' ')};
 t=t.replace(/^(\d+(?:[.,]\d+)?)(kg|g|ml|l)\b/i,'$1 $2');
 if(isNumberWord(first())){qty=SPOKEN_NUMBERS[first()]||Number(first().replace(',','.'));m=/^uma?$/.test(first());drop();
  if(/^duzias?$/.test(first())){qty*=12;unit='un';drop()}else if(SPOKEN_UNITS[first()]){unit=SPOKEN_UNITS[first()];drop()}else if(m)qty=null}
 else if(/^duzias?$/.test(first())){qty=12;unit='un';drop()}
 if(new RegExp(`^(${PACK_WORDS})$`).test(first())&&LINK_WORDS.includes(plainText(t.split(' ')[1]||'')))drop();
 while(LINK_WORDS.includes(first()))drop();
 t=t.replace(/[.!?]+$/,'');for(;;){const last=t.split(' ').at(-1);if(t.includes(' ')&&LINK_WORDS.includes(plainText(last)))t=t.slice(0,-last.length).trim();else break}
 return {name:t,quantity:qty>0?Math.round(qty*1000)/1000:null,unit:qty>0?unit||'un':null};
}
const LIST_FILLERS=/^(silvinho|por|favor|eu|a|o|os|as|gente|nos|voce|pode|poderia|preciso|precisamos|precisa|quero|queria|tenho|temos|tem|que|vamos|vou|ir|comprar|compra|compre|compro|adicion\w*|acrescent\w*|coloc\w*|coloqu\w*|bot(?:a|e|ar|ei)|poe|por|ponha|inclu\w*|anot\w*|falt(?:a|ou|am|ando)|esta|ta|tambem|ai|ah|hum|e|mais|de|do|da)$/;
function parseShoppingText(text){
 let words=String(text).normalize('NFC').replace(/\b(?:(?:n|d|pr)?a|à|para a) (?:minha |nossa )?lista(?: de compras?)?\b|\blista de compras?\b/gi,' ').replace(/(\d),(\d)/g,'$1.$2').replace(/(\d+|[a-zê]+) (litros?|quilos?|kg) e mei[oa]\b/gi,(all,n,u)=>{const v=Number(n)||SPOKEN_NUMBERS[plainText(n)];return v?`${v+.5} ${u}`:all}).replace(/[;\n]|\.(?=\s|$)/g,',').replace(/["“”!?:]/g,' ').replace(/,/g,' , ').replace(/\s+/g,' ').trim().split(' ');
 while(words.length&&(words[0]===','||LIST_FILLERS.test(plainText(words[0]))))words.shift();
 const parts=words.join(' ').split(/\s*,\s*(?:e\s+)?|\s+(?:e|mais)\s+/i).filter(x=>x.trim());let glued=false;const items=[];
 for(const part of parts){
  const pieces=splitSpoken(part);if(pieces.length>1)glued=true;
  for(const x of pieces.map(spokenItem)){
   if(!x.name){const last=items.at(-1);if(last&&x.quantity&&!last.quantity)Object.assign(last,{quantity:x.quantity,unit:x.unit});continue}
   items.push(x);if(!groceryAt(wordStems(x.name))&&x.name.split(' ').length>2)glued=true;
  }
 }
 return {items:items.slice(0,40),glued};
}
// Fala sem vírgulas: a IA separa melhor. Se ela falhar, vale a separação do app.
async function understandList(text){
 const local=parseShoppingText(text);if(!local.glued)return local.items;
 try{
  const {data:{session}}=await supabaseClient.auth.getSession(),stop=new AbortController(),timer=setTimeout(()=>stop.abort(),9000);
  const res=await fetch(db.settings.url.replace(/\/$/,'')+'/functions/v1/lista-compras',{method:'POST',signal:stop.signal,headers:{'Content-Type':'application/json',apikey:db.settings.key,Authorization:'Bearer '+session.access_token},body:JSON.stringify({texto:text.slice(0,1000)})}).finally(()=>clearTimeout(timer));
  if(!res.ok)throw new Error('HTTP '+res.status);
  const said=new Set(wordStems(text)),items=(await res.json()).itens.map(x=>({name:String(x.nome||'').replace(/\s+/g,' ').trim().slice(0,120),quantity:x.quantidade>0?x.quantidade:null,unit:x.quantidade>0?x.unidade||'un':null}))
   .filter(x=>x.name&&wordStems(x.name).every(w=>said.has(w)));// só o que foi dito
  if(items.length)return items;
 }catch(err){console.warn('Lista: usando a separação do app.',err)}
 return local.items;
}
const sameListName=(a,b)=>wordStems(a).join(' ')===wordStems(b).join(' ');
async function addItemsToList(items,source){
 const out={added:[],already:[],doubts:[]},rows=[];
 for(const x of items){
  const found=x.product?[x.product]:listCandidates(x.name),p=found.length===1?found[0]:null,pending=rows.find(r=>p?r.product_id===p.id:!r.product_id&&sameListName(r.name,x.name));
  const old=p?listItemOf(p.id):(db.list||[]).find(it=>!it.product_id&&sameListName(it.name,x.name));
  if(pending){if(x.quantity)Object.assign(pending,{quantity:x.quantity,unit:x.unit});continue}
  if(old){
   if(x.quantity||old.checked){const change={checked:false,...(x.quantity?{quantity:x.quantity,unit:x.unit}:{})};const {error}=await supabaseClient.from('shopping_list_items').update(change).eq('id',old.id).eq('household_id',activeHousehold);if(error)throw error;Object.assign(old,change)}
   out.already.push(listName(old));continue;
  }
  const name=(p?cleanProductName(p.name):x.name.charAt(0).toLocaleUpperCase('pt-BR')+x.name.slice(1)).slice(0,120),doubt=!p&&!found.length&&!groceryAt(wordStems(x.name));
  rows.push({id:id(),household_id:activeHousehold,product_id:p?.id||null,name,quantity:x.quantity||null,unit:x.unit||null,source,needs_review:doubt});
 }
 if(rows.length){const {error}=await supabaseClient.from('shopping_list_items').insert(rows);if(error)throw error;for(const x of rows)(x.needs_review?out.doubts:out.added).push(x)}
 await loadList();render();return out;
}
const joinNames=a=>a.length>1?`${a.slice(0,-1).join(', ')} e ${a.at(-1)}`:a[0]||'';
function listSummary(o){
 return [o.added.length&&`Coloquei na lista: ${joinNames(o.added.map(x=>x.name))}.`,o.already.length&&`Já ${o.already.length>1?'estavam':'estava'}: ${joinNames(o.already)}.`,o.doubts.length&&`Não conheço ${joinNames(o.doubts.map(x=>x.name))}. Mantenho na lista?`].filter(Boolean).join(' ')||'Não entendi nenhum item. Tente falar um de cada vez.';
}
const listProblem=()=>!cloudReady||!activeHousehold?'Entre na sua conta para usar a lista.':!listReady?'A lista ainda não foi criada no banco de dados.':'';
async function addSpokenToList(text,source='manual'){
 const say=t=>$('#listFeedback').textContent=t,problem=listProblem();if(problem)return say(problem);if(listBusy)return;
 listBusy=true;$('#listAdd').disabled=true;say(`Entendi: “${text}”. Separando os itens...`);
 try{say(listSummary(await addItemsToList(await understandList(text),source)))}
 catch(err){console.error(err);$('#listText').value=text;say('Não consegui gravar na lista: '+err.message)}
 finally{listBusy=false;$('#listAdd').disabled=false}
}
async function addProductsToList(products){
 const problem=listProblem();if(problem)return toast(problem);
 try{toast(listSummary(await addItemsToList(products.map(p=>({product:p,name:p.name})),'manual')))}catch(err){console.error(err);toast('Não consegui gravar na lista: '+err.message)}
}
async function changeListItems(items,change){
 const ids=items.map(x=>x.id);if(!ids.length)return true;let q=supabaseClient.from('shopping_list_items');q=change?q.update(change):q.delete();
 let error;try{({error}=await q.in('id',ids).eq('household_id',activeHousehold))}catch(err){error=err}
 if(error){console.error(error);toast('Não consegui atualizar a lista: '+error.message);return false}
 if(change)for(const it of items)Object.assign(it,'needs_review' in change?{doubt:change.needs_review}:change);else db.list=db.list.filter(x=>!ids.includes(x.id));
 localStorage.setItem(KEY,JSON.stringify(db));render();return true;
}
let listUndo=null;
async function removeListItems(items){
 const rows=items.map(it=>({id:it.id,household_id:activeHousehold,product_id:it.product_id,name:it.name,quantity:it.quantity,unit:it.unit,source:it.source,needs_review:it.doubt,checked:it.checked,created_at:it.created_at})),text=items.length===1?`${listName(items[0])} foi excluído da lista.`:`${items.length} itens foram excluídos da lista.`;
 if(!await changeListItems(items))return false;listUndo=rows;$('#listFeedback').textContent='';
 toast(text,8000,{label:'Desfazer',run:async()=>{if(listUndo!==rows)return;listUndo=null;const {error}=await supabaseClient.from('shopping_list_items').insert(rows);await loadList();render();toast(error?'Não consegui desfazer: '+error.message:'Voltou para a lista.')}});
 return true;
}
function listGroup(it){const p=listProduct(it);return p&&!needsSegment(p)?p.category:groceryAt(wordStems(it.name))?.kinds[0]?.cat||'Outros'}
// Estimativa pelo último preço pago. Sem compra anterior, ou sem como converter a medida, não estima.
function estimateFor(it){
 const p=listProduct(it),ids=new Set((p?[p]:listCandidates(it.name)).map(x=>x.id));if(!ids.size)return null;
 const real=i=>product(i.product_id)?.merged_into_id||i.product_id;let last=null;
 for(const buy of db.purchases){if(last&&buy.date<=last.date)continue;const items=(buy.items||[]).filter(i=>ids.has(real(i))&&num(i.total)>0);if(items.length)last={date:buy.date,items}}
 if(!last)return null;
 const sum=f=>last.items.reduce((a,i)=>a+f(i),0),paid=sum(i=>num(i.total)),got=last.items.map(i=>itemAmount(i,product(i.product_id))),total=k=>got.reduce((a,x)=>a+x[k],0),units=total('units');
 const wanted={kg:['kg',1],g:['kg',.001],L:['L',1],ml:['L',.001]}[it.unit];let value=null;
 if(it.quantity&&wanted){const had=total(wanted[0]);if(had>0)value=paid/had*it.quantity*wanted[1]}
 else if(units>0)value=paid/units*(it.quantity||1);
 else if(!it.quantity)value=paid;// vendido a peso: repete o último gasto
 return value>0?{value:round2(value),date:last.date}:null;
}
function listEstimate(items){const known=items.map(estimateFor).filter(Boolean);return {value:round2(known.reduce((a,x)=>a+x.value,0)),known:known.length,unknown:items.length-known.length}}
const noHistory=n=>n===1?'1 item ficou de fora, sem compra anterior para comparar':`${n} itens ficaram de fora, sem compra anterior para comparar`;
function renderList(){
 const problem=listProblem(),list=db.list||[],open=list.filter(x=>!x.doubt&&!x.checked),doubts=list.filter(x=>x.doubt),done=list.filter(x=>x.checked&&!x.doubt);
 $('#listCount').textContent=problem?'':open.length?`${open.length} ${open.length===1?'item':'itens'} para comprar`:'';
 const row=it=>{const est=estimateFor(it);return `<li class="${it.checked?'done':''}"><label><input type="checkbox" data-list-check="${it.id}" ${it.checked?'checked':''}><span><strong>${esc(listName(it))}</strong>${it.quantity||it.source==='stock'||est?`<small>${esc([it.quantity?qtyText(it.quantity,it.unit||'un'):'',it.source==='stock'?(productBalance(listProduct(it)?.id)<=1e-9?'Acabou na despensa':'Está acabando'):'',est?`Último preço: ${shortDate(est.date)}`:''].filter(Boolean).join('. '))}</small>`:''}</span>${est?`<b class="est" aria-label="Estimativa de ${money(est.value)}">≈ ${money(est.value)}</b>`:''}</label><button type="button" class="list-remove" data-list-remove="${it.id}" aria-label="Remover ${esc(listName(it))} da lista">×</button></li>`};
 const guess=listEstimate(open),box=$('#listEstimate');box.hidden=!open.length||!guess.known;
 box.innerHTML=box.hidden?'':`<div><span>Estimativa</span><strong>≈ ${money(guess.value)}</strong></div><p>É só uma ideia, pelos últimos preços que você pagou. Os preços podem variar.${guess.unknown?` ${noHistory(guess.unknown)}.`:''}</p>`;
 $('#listDoubts').hidden=!doubts.length;
 $('#listDoubts').innerHTML=doubts.length?`<h2>Não reconheci</h2><p>Não estão nos seus produtos. Quer comprar mesmo assim?</p>${doubts.map(it=>`<div class="doubt-row"><strong>${esc(it.name)}</strong><button type="button" class="secondary" data-list-keep="${it.id}">Manter</button><button type="button" class="danger-outline" data-list-remove="${it.id}">Remover</button></div>`).join('')}`:'';
 const groups=new Map();for(const it of open){const g=listGroup(it);groups.set(g,[...(groups.get(g)||[]),it])}
 const order=PRODUCT_DICTIONARY.categories.map(c=>c.name),rank=g=>{const i=order.indexOf(g);return i<0?99:i};
 $('#listOpen').innerHTML=problem?`<p class="empty">${esc(problem)}</p>`:open.length?[...groups].sort((a,b)=>rank(a[0])-rank(b[0])).map(([g,items])=>`<h3>${esc(g)}</h3><ul>${items.sort((a,b)=>listName(a).localeCompare(listName(b),'pt-BR')).map(row).join('')}</ul>`).join(''):doubts.length||done.length?'':'<p class="empty">Nada para comprar. Fale ou escreva um item; o que acabar na despensa entra aqui sozinho.</p>';
 $('#listHelp').hidden=!open.length;$('#listDone').hidden=!done.length;$('#listDone').innerHTML=done.length?`<div class="panel-head"><h3>Comprados</h3><button type="button" class="text-btn" id="clearChecked">Limpar comprados</button></div><ul>${done.map(row).join('')}</ul><p class="muted">Ao ler a nota da compra, os produtos comprados saem da lista sozinhos.</p>`:'';
 const missing=problem?[]:activeProducts().filter(p=>isMissing(p)&&!listItemOf(p.id));
 $('#addMissing').hidden=!missing.length;$('#addMissing').textContent=missing.length===1?`Adicionar ${cleanProductName(missing[0].name)}, que está em falta`:`Adicionar ${missing.length} produtos em falta na despensa`;$('#addMissing').onclick=()=>addProductsToList(missing);
 const get=x=>db.list.find(it=>it.id===x);
 $$('[data-list-check]').forEach(x=>x.onchange=async()=>{const ok=await changeListItems([get(x.dataset.listCheck)],{checked:x.checked});if(!ok)renderList()});
 $$('[data-list-remove]').forEach(b=>b.onclick=()=>{b.disabled=true;removeListItems([get(b.dataset.listRemove)]).then(ok=>{if(!ok)renderList()})});
 $$('[data-list-keep]').forEach(b=>b.onclick=()=>{$('#listFeedback').textContent='';changeListItems([get(b.dataset.listKeep)],{needs_review:false})});
 if(done.length)$('#clearChecked').onclick=()=>removeListItems(done);
}
$('#listForm').onsubmit=e=>{e.preventDefault();if(recognition)return recognition.stop();const text=$('#listText').value.trim();if(!text||listBusy)return;recognition?.abort();$('#listText').value='';addSpokenToList(text)};
// Depois de uma saída: diz que foi para a lista e deixa recusar a reposição.
function offerNoRestock(el,pid,wasListed){
 const it=listItemOf(pid);if(!it||wasListed||it.source!=='stock')return;
 const p=document.createElement('p'),b=document.createElement('button');p.className='restock-note';p.textContent='Foi para a lista de compras. ';b.type='button';b.className='text-btn';b.textContent='Não repor';p.append(b);el.append(p);
 b.onclick=async()=>{b.disabled=true;const now=listItemOf(pid);if(!now||await changeListItems([now]))p.textContent='Não vai ser reposto.';else b.disabled=false};
}
// Itens genéricos ("arroz") não têm produto ligado: saem quando a nota traz um produto correspondente.
async function clearBoughtFromList(productIds,date){
 const before=new Set(productIds),items=(db.list||[]).filter(it=>!it.product_id&&dateKey(new Date(it.created_at))<=date&&listCandidates(it.name).some(p=>before.has(p.id)));
 if(items.length)await changeListItems(items);return items.length;
}
function parseListCommand(text){
 const t=plainText(text).replace(/[^a-z0-9 ]+/g,' ').replace(/\s+/g,' ').trim(),list=/\b(?:(?:n|d|pr)?a|minha|nossa) lista\b|\blista de compras?\b/.test(t),ask=/\?/.test(text)||/\b(o que|quais|qual|quanto|quantos|quantas|quando|onde|mostra|mostrar|ver|leia|ler)\b/.test(t);
 if(ask)return /\bo que\b.*\bcomprar\b/.test(t)||(list&&!/\b(comprei|compramos|gastei|gastamos)\b/.test(t))?{action:'show'}:null;
 if(list&&REMOVE_VERBS.test(t))return {action:'remove'};
 if(list||/^(?:(?:silvinho|por favor|eu|preciso|precisamos|quero|tenho que|temos que|vamos|vou) )*(?:comprar|compre|compra(?! d[aeo]\b))\b/.test(t))return {action:t.replace(/\b(minha|nossa|a|na|lista|de|compras?|silvinho)\b/g,'').trim()?'add':'show'};
 return null;
}
async function runListCommand(cmd,text){
 const problem=listProblem();if(problem)return silvinhoSays(problem);const open=db.list.filter(x=>!x.doubt&&!x.checked);
 if(cmd.action==='show')return silvinhoSays(open.length?`Para comprar: ${joinNames(open.map(x=>listName(x)+(x.quantity?` (${qtyText(x.quantity,x.unit||'un')})`:'')))}.${(e=>e.known?` Estimativa de ${money(e.value)}, pelos últimos preços pagos; pode variar.${e.unknown?` ${noHistory(e.unknown)}.`:''}`:'')(listEstimate(open))}`:'Sua lista de compras está vazia.');
 try{
  if(cmd.action==='remove'){
   const {items}=parseShoppingText(plainText(text).replace(REMOVE_VERBS,' ')),gone=[],missed=[];
   for(const x of items){const keys=wordStems(x.name).filter(k=>!LINK_WORDS.includes(k)),hits=db.list.filter(it=>!gone.includes(it)&&keys.every(k=>wordStems(listName(it)).some(w=>sameWord(w,k))));hits.length===1?gone.push(hits[0]):missed.push(hits.length?`Há mais de um ${x.name}; remova na tela Lista.`:`${x.name} não está na lista.`)}
   if(gone.length&&!await changeListItems(gone))return silvinhoSays('Não consegui atualizar a lista.');
   return silvinhoSays([gone.length&&`Tirei da lista: ${joinNames(gone.map(listName))}.`,...missed].filter(Boolean).join(' ')||'O que você quer tirar da lista?');
  }
  const o=await addItemsToList(await understandList(text),'voice'),el=silvinhoSays(listSummary(o));
  for(const x of o.doubts){const box=document.createElement('div');box.className='silvinho-confirm list-doubt';box.innerHTML=`<p><b>${esc(x.name)}</b></p><div><button type="button" class="secondary">Manter</button><button type="button" class="danger-outline">Remover</button></div>`;const [keep,drop]=box.querySelectorAll('button'),act=async change=>{keep.disabled=drop.disabled=true;const it=db.list.find(y=>y.id===x.id);if(!it||await changeListItems([it],change)){box.innerHTML=`<p>${esc(x.name)} ${change?'ficou na lista':'saiu da lista'}.</p>`}else keep.disabled=drop.disabled=false};keep.onclick=()=>act({needs_review:false});drop.onclick=()=>act(null);el.append(box)}
  scrollSilvinho();
 }catch(err){console.error(err);silvinhoSays('Não consegui gravar na lista: '+err.message)}
}

$('#settingsForm').onsubmit=e=>{e.preventDefault();db.settings=withDefaultSettings({url:$('#sbUrl').value.trim().replace(/\/$/,''),key:$('#sbKey').value.trim(),aiEndpoint:$('#aiEndpoint').value.trim()});save();$('#settingsFeedback').textContent='Configurações salvas neste navegador. A autenticação ficará disponível após validar a conexão.';initSupabase();toast('Configurações salvas.');};
let supabaseClient=null;
let activeHousehold=null;
let cloudReady=false;
let cloudBusy=false;
async function initSupabase(){
 const {url,key}=db.settings||{};
 if(!url||!key){supabaseClient=null;return null;}
 try{const sdk=await import('https://esm.sh/@supabase/supabase-js@2');supabaseClient=sdk.createClient(url,key,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});await refreshAuthState();return supabaseClient;}
 catch(err){supabaseClient=null;$('#authFeedback').textContent='Não foi possível carregar o cliente Supabase. Verifique sua conexão com a internet.';return null;}
}
$('#testCloud').onclick=async()=>{
 const u=$('#sbUrl').value.trim().replace(/\/$/,''),k=$('#sbKey').value.trim();
 if(!u||!k)return $('#settingsFeedback').textContent='Informe URL e chave pública.';
 if(!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(u))return $('#settingsFeedback').textContent='A URL deve ter o formato https://SEU_PROJECT_ID.supabase.co';
 try{
  const r=await fetch(u+'/auth/v1/health',{method:'GET',headers:{apikey:k,Accept:'application/json'}});
  if(r.ok){$('#settingsFeedback').textContent='Conexão validada: o endpoint de autenticação do Supabase respondeu com sucesso. Isso ainda não testa leitura/gravação nas tabelas.';}
  else{let detail='';try{const b=await r.json();detail=b.msg||b.message||b.error_description||b.error||''}catch{}$('#settingsFeedback').textContent='Supabase respondeu HTTP '+r.status+(detail?' — '+detail:'')+'. Confira se a chave pública pertence a este projeto.';}
 }catch(err){$('#settingsFeedback').textContent='Falha de rede/CORS ao acessar o Supabase. Confira a URL e a internet.';}
};
async function refreshAuthState(){
 if(!supabaseClient)return;
 const {data:{session},error}=await supabaseClient.auth.getSession();
 if(error){$('#authFeedback').textContent='Erro ao consultar sessão: '+error.message;return;}
 const logged=!!session;
 const badge=$('#userBadge');
 if(badge){
  badge.hidden=!logged;
  if(logged){
   const user=session.user;
   const metadata=user.user_metadata||{};
   const displayName=metadata.full_name||metadata.name||metadata.nome||user.email?.split('@')[0]||'Usuário';
   $('#topUserName').textContent=displayName;
   $('#topUserEmail').textContent=user.email||'';
   const avatar=$('.user-avatar');
   if(avatar) avatar.textContent=String(displayName).trim().charAt(0).toLocaleUpperCase('pt-BR')||'U';
  } else { $('#topUserName').textContent=''; $('#topUserEmail').textContent=''; }
 }
 $('#loginButton').textContent=logged?'Sessão ativa':'Entrar';
 $('#loginButton').disabled=logged;
 $('#authEmail').disabled=logged;$('#authPassword').disabled=logged;
 $('#logoutButton').hidden=!logged;
 $('#householdBox').hidden=!logged;
 $('#sessionInfo').textContent=logged?'Autenticado como '+session.user.email+'.':'Nenhuma sessão ativa.';
 $('#authFeedback').textContent=logged?'Login confirmado pelo Supabase.': 'Entre com o seu e-mail e a sua senha.';
 signedIn=logged;renderInviteForm();
 if(logged) await loadHouseholds();
}
async function loadHouseholds(){if(!supabaseClient)return;noHousehold=false;cloudReady=false;activeHousehold=null;$('#membersBox').hidden=true;$('#inviteResult').hidden=true;const {data,error}=await supabaseClient.from('households').select('id,name,created_at').order('created_at',{ascending:true});if(error){$('#householdFeedback').textContent='Não foi possível consultar residências: '+error.message;return;}if(data?.length){activeHousehold=data[0].id;$('#householdFeedback').textContent='Residência ativa: '+data[0].name+'.';$('#householdForm').hidden=true;renderInviteForm();loadMembers();await loadCloudData();}else{noHousehold=true;renderInviteForm();$('#householdForm').hidden=false;$('#householdFeedback').textContent='Sua conta ainda não está ligada a uma residência. Use um convite ou crie a sua.';}updateConnection();}
// O Supabase devolve no máximo 1.000 linhas por consulta; busca página a página.
async function fetchAll(table,columns,orderBy){
 const all=[];
 for(;;){
  let query=supabaseClient.from(table).select(columns).eq('household_id',activeHousehold);
  if(orderBy)query=query.order(orderBy,{ascending:false});
  const {data,error}=await query.order('id',{ascending:true}).range(all.length,all.length+999);
  if(error)throw error;
  if(!data?.length)return all;
  all.push(...data);
 }
}
async function loadCloudData(){if(!supabaseClient||!activeHousehold)return;cloudBusy=true;try{const [pr,pu,mv]=await Promise.all([fetchAll('products','*'),fetchAll('purchases','*,purchase_items(*)','purchased_at'),fetchAll('stock_movements','*','moved_at')]);db.products=pr.map(x=>({id:x.id,name:x.name,brand:x.brand||'',category:x.category,subcategory:x.subcategory||'',categoryStatus:x.category_status||'pending',categorySource:x.category_source||'legacy',unit:x.base_unit,pack_size:Number(x.pack_size),pack_unit:x.pack_unit,min:Number(x.min_stock),barcode:x.barcode||'',archived:!!x.archived_at,archived_at:x.archived_at||null,merged_into_id:x.merged_into_id||null}));db.purchases=pu.map(x=>({id:x.id,market:x.market_name,date:x.purchased_at,total:Number(x.invoice_total),fees:num(x.fees),discount:num(x.discount),note:x.note||'',items:(x.purchase_items||[]).map(i=>({product_id:i.product_id,quantity:Number(i.normalized_quantity),unit:i.base_unit,count:Number(i.package_count),content:Number(i.content_per_package),content_unit:i.content_unit,description:i.description_original||'',unit_price:Number(i.unit_price),total:Number(i.line_total)}))}));db.movements=mv.map(x=>({id:x.id,product_id:x.product_id,delta:Number(x.quantity_delta),type:x.movement_type,date:x.moved_at,note:x.note||'',price:Number(x.unit_cost||0),market:x.market_name||''}));await loadList();localStorage.setItem(KEY,JSON.stringify(db));cloudReady=true;render();$('#householdFeedback').textContent+=' Dados sincronizados com o Supabase.';}catch(err){cloudReady=false;$('#householdFeedback').textContent='Residência encontrada, mas falhou a sincronização: '+err.message;console.error(err);}finally{cloudBusy=false;}}

$('#loginForm').onsubmit=async e=>{
 e.preventDefault();
 if(!supabaseClient){$('#authFeedback').textContent='Salve primeiro a URL e a chave pública e teste a conexão.';return;}
 const email=$('#authEmail').value.trim(),password=$('#authPassword').value;
 $('#loginButton').disabled=true;$('#authFeedback').textContent='Autenticando...';
 const {error}=await supabaseClient.auth.signInWithPassword({email,password});
 $('#loginButton').disabled=false;
 if(error){$('#authFeedback').textContent='Falha no login: '+error.message;return;}
 $('#authPassword').value='';await refreshAuthState();
};
$('#logoutButton').onclick=async()=>{if(!supabaseClient)return;const {error}=await supabaseClient.auth.signOut();if(error)$('#authFeedback').textContent='Erro ao sair: '+error.message;else await refreshAuthState();};
$('#householdForm').onsubmit=async e=>{
 e.preventDefault();if(!supabaseClient)return;
 const name=$('#householdName').value.trim();if(!name)return;
 const button=e.submitter;button.disabled=true;$('#householdFeedback').textContent='Criando residência...';
 const {data,error}=await supabaseClient.rpc('create_household',{p_name:name});
 button.disabled=false;
 if(error){$('#householdFeedback').textContent='Não foi possível criar a residência: '+error.message;return;}
 $('#householdFeedback').textContent='Residência criada com sucesso. Identificador: '+data+'. Seu usuário foi vinculado como proprietário.';
 $('#householdForm').hidden=true;await loadHouseholds();
};
// Convites: o link leva o código depois do #, que não é enviado ao servidor do site.
let signedIn=false,noHousehold=false,inviteOpen=false,pendingInvite=(new URLSearchParams(location.hash.slice(1)).get('convite')||'').slice(0,20);
window.addEventListener('hashchange',()=>{if(location.hash.includes('convite='))location.reload()});
function renderInviteForm(){
 const joined=signedIn&&!noHousehold;
 $('#haveInvite').hidden=signedIn||inviteOpen;
 $('#inviteForm').hidden=joined||!(signedIn||inviteOpen);
 $$('.invite-new').forEach(x=>{x.hidden=signedIn;const i=x.querySelector('input');if(i)i.disabled=signedIn});
 const inviting=!signedIn&&inviteOpen;
 $('#loginForm').hidden=$('#authFeedback').hidden=$('#sessionInfo').hidden=inviting;$('#haveAccount').hidden=signedIn;
 $('#authTitle').textContent=inviting?'Entrar com convite':signedIn?'Sua conta':'Entrar';
 $('#inviteSubmit').textContent=signedIn?'Entrar na residência':'Criar conta e entrar';
 if(signedIn)$('#inviteFeedback').textContent='';
 if(joined&&activeHousehold&&pendingInvite){$('#inviteFeedback').textContent='Esta conta já participa de uma residência. Para usar o convite, saia e entre com outra conta.';pendingInvite=''}
}
$('#haveInvite').onclick=()=>{inviteOpen=true;$('#inviteFeedback').textContent='';renderInviteForm();$('#inviteCode').focus()};
$('#haveAccount').onclick=()=>{inviteOpen=false;$('#inviteFeedback').textContent='Entre com a sua conta. O código do convite fica guardado para o próximo passo.';renderInviteForm();$('#authEmail').focus()};
$('#inviteForm').onsubmit=async e=>{
 e.preventDefault();
 const out=$('#inviteFeedback'),button=$('#inviteSubmit'),code=$('#inviteCode').value.trim();
 if(!supabaseClient){out.textContent='Sem conexão com a nuvem. Confira a internet e tente de novo.';return}
 button.disabled=true;out.textContent=signedIn?'Entrando na residência...':'Criando sua conta...';
 try{
  let name;
  if(signedIn){const {data,error}=await supabaseClient.rpc('accept_household_invite',{p_code:code});if(error)throw error;name=data}
  else{
   const email=$('#inviteEmail').value.trim(),password=$('#invitePassword').value;
   const r=await fetch(db.settings.url+'/functions/v1/aceitar-convite',{method:'POST',headers:{'Content-Type':'application/json',apikey:db.settings.key},body:JSON.stringify({convite:code,email,senha:password})});
   const body=await r.json().catch(()=>({}));
   if(!r.ok){if(body.ja_tem_conta){$('#authEmail').value=email;inviteOpen=false;renderInviteForm()}throw new Error(body.erro||'O servidor respondeu com erro '+r.status+'.')}
   name=body.residencia;
   const {error}=await supabaseClient.auth.signInWithPassword({email,password});
   if(error){pendingInvite='';inviteOpen=false;$('#authEmail').value=email;$('#invitePassword').value='';renderInviteForm();out.textContent='Conta criada. Agora entre com seu e-mail e sua senha.';return}
  }
  pendingInvite='';inviteOpen=false;$('#inviteForm').reset();out.textContent='';
  await refreshAuthState();toast('Pronto! Você entrou em '+name+'.');
 }catch(err){out.textContent=err.message==='Failed to fetch'?'Sem conexão. Confira a internet e tente de novo.':err.message}
 finally{button.disabled=false}
};
async function loadMembers(){
 const house=activeHousehold;
 const {data,error}=await supabaseClient.rpc('list_household_members',{p_household_id:house});
 if(house!==activeHousehold||!Array.isArray(data)||error)return;
 const owner=data.some(m=>m.is_me&&m.role==='owner');
 $('#createInvite').hidden=!owner;$('#membersBox').hidden=false;
 $('#membersList').replaceChildren(...data.map(m=>{
  const li=document.createElement('li');
  li.innerHTML=`<span>${esc(m.email)}${m.is_me?' (você)':''}<small>${m.role==='owner'?'Dono da residência':'Membro'}</small></span>`;
  if(owner&&!m.is_me&&m.role!=='owner'){const b=document.createElement('button');b.type='button';b.className='text-btn';b.textContent='Remover';b.setAttribute('aria-label','Remover '+m.email);b.onclick=()=>removeMember(m,b);li.append(b)}
  return li}));
}
async function removeMember(m,button){
 if(!confirm(`Remover ${m.email}? A pessoa perde o acesso a esta residência. As compras que ela lançou continuam aqui.`))return;
 button.disabled=true;
 const {error}=await supabaseClient.rpc('remove_household_member',{p_household_id:activeHousehold,p_user_id:m.user_id});
 if(error){button.disabled=false;$('#membersFeedback').textContent='Não foi possível remover: '+error.message;return}
 $('#membersFeedback').textContent='';toast('Acesso removido.');await loadMembers();
}
let inviteLink='';
$('#createInvite').onclick=async()=>{
 const b=$('#createInvite');b.disabled=true;$('#membersFeedback').textContent='';
 const {data,error}=await supabaseClient.rpc('create_household_invite',{p_household_id:activeHousehold});
 b.disabled=false;
 if(error){$('#membersFeedback').textContent='Não foi possível criar o convite: '+error.message;return}
 inviteLink=location.origin+location.pathname+'#convite='+data.code;
 $('#inviteShown').textContent=data.code;$('#inviteUntil').textContent=new Date(data.expires_at).toLocaleDateString('pt-BR');
 b.textContent='Criar outro convite';b.className='secondary';$('#inviteResult').hidden=false;
};
const copyInvite=async()=>{try{await navigator.clipboard.writeText(inviteLink);toast('Link copiado.')}catch{$('#membersFeedback').textContent='Copie o link: '+inviteLink}};
$('#copyInvite').onclick=copyInvite;
$('#shareInvite').onclick=async()=>{
 if(!navigator.share)return copyInvite();
 try{await navigator.share({title:'Convite para o Despensa',text:'Entre na nossa residência no Despensa:',url:inviteLink})}catch(err){if(err.name!=='AbortError')copyInvite()}
};
$('#clearData').onclick=()=>{if(confirm('Apagar todos os dados locais deste aplicativo? Esta ação não pode ser desfeita.')){localStorage.removeItem(KEY);db=load();db.settings=withDefaultSettings(db.settings);render();toast('Dados locais apagados.')}};
let authChecked=false;
// Sem login o app não lê nota nem grava: avisa em qualquer tela, com o próximo passo.
function updateAuthNotice(){
 const box=$('#authNotice');box.hidden=cloudReady||cloudBusy||!authChecked;
 box.textContent=!db.settings.url?'Conecte o app ao Supabase para ler notas e ver seus gastos.':$('#userBadge').hidden?'Entre na sua conta para ler notas e ver seus gastos.':!activeHousehold?'Sua conta ainda não está ligada a uma residência.':'Seus dados não sincronizaram.';
 const link=document.createElement('u');link.textContent=!db.settings.url?'Conectar':$('#userBadge').hidden?'Entrar':'Ver o motivo';box.append(' ',link);
}
$('#authNotice').onclick=()=>page('settings');
function updateConnection(){$('#connection').textContent=cloudReady?'Sincronizado':'Fora da nuvem';$('#connection').classList.toggle('off',!cloudReady);updateAuthNotice();if(db.settings.url){$('#sbUrl').value=db.settings.url;$('#sbKey').value=db.settings.key||'';$('#aiEndpoint').value=db.settings.aiEndpoint||`${db.settings.url}/functions/v1/hyper-processor`}}
render();renderVoices();
if(pendingInvite){history.replaceState(null,'',location.pathname+location.search);inviteOpen=true;$('#inviteCode').value=pendingInvite;page('settings')}
initSupabase().finally(()=>{authChecked=true;updateConnection()});

// Service worker desativado nesta versão para impedir cache de arquivos antigos durante a configuração.
