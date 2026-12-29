// Despensa-ai v0.9.5 — nova tela de compra, uma etapa por vez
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
// Data do aparelho. toISOString() usa UTC e, no Brasil, vira o dia às 21h.
const today=()=>{const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`};
let db=load();
function load(){const empty={products:[],movements:[],purchases:[],settings:{}};try{const saved=JSON.parse(localStorage.getItem(KEY))||{};return {...empty,...saved,products:Array.isArray(saved.products)?saved.products:[],movements:Array.isArray(saved.movements)?saved.movements:[],purchases:Array.isArray(saved.purchases)?saved.purchases:[],settings:saved.settings&&typeof saved.settings==='object'?saved.settings:{}}}catch{return empty}}
function save(){localStorage.setItem(KEY,JSON.stringify(db));render()}
function id(){return crypto.randomUUID?crypto.randomUUID():String(Date.now()+Math.random())}
function money(v){return Number(v||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})}
function num(v){return Number(v||0)}
function toast(s, duration=7000){let t=$('#toast');t.textContent=s;t.classList.add('show');clearTimeout(window.__toastTimer);window.__toastTimer=setTimeout(()=>t.classList.remove('show'),duration)}
function norm(q,u){q=num(q);if(u==='g')return q/1000;if(u==='ml')return q/1000;return q}
function displayQty(q,u){return `${Number(q.toFixed(3)).toLocaleString('pt-BR')} ${u}`}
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
function closeMobileMenu(){const sidebar=$('#sidebar'),toggle=$('#mobileMenuToggle');sidebar?.classList.remove('mobile-open');toggle?.setAttribute('aria-expanded','false');toggle?.setAttribute('aria-label','Abrir menu de navegação');}
function page(name){$$('.page').forEach(x=>x.classList.toggle('active',x.id==='page-'+name));$$('.nav-item').forEach(x=>x.classList.toggle('active',x.dataset.page===name));closeMobileMenu();if(name==='settings')$('#settingsBtn').blur();render()}
$$('.nav-item').forEach(b=>b.onclick=()=>page(b.dataset.page));
$('#mobileMenuToggle')?.addEventListener('click',()=>{const sidebar=$('#sidebar'),toggle=$('#mobileMenuToggle'),open=!sidebar.classList.contains('mobile-open');sidebar.classList.toggle('mobile-open',open);toggle.setAttribute('aria-expanded',String(open));toggle.setAttribute('aria-label',open?'Fechar menu de navegação':'Abrir menu de navegação');});
document.addEventListener('keydown',e=>{if(e.key==='Escape')closeMobileMenu();});
document.addEventListener('click',e=>{if(window.matchMedia('(max-width: 620px)').matches&&!e.target.closest('#sidebar')&&!e.target.closest('#mobileMenuToggle'))closeMobileMenu();});
$$('[data-go]').forEach(b=>b.onclick=()=>page(b.dataset.go));
$('#settingsBtn').onclick=()=>page('settings');
$('#purchaseDate').value=today();$('#moveDate').value=today();
function render(){
 const month=$('#dashboardMonth')?.value||today().slice(0,7), monthly=db.purchases.filter(p=>p.date?.startsWith(month)).reduce((a,p)=>a+num(p.total),0);
 $('#mPurchases').textContent=money(monthly);$('#mStock').textContent=activeProducts().filter(p=>productBalance(p.id)>0).length;
 $('#mMoves').textContent=db.movements.length;$('#mLow').textContent=activeProducts().filter(isLow).length;
 $('#monthContext').textContent=monthLabel(month);renderBars($('#categoryBars'),categoryTotals(month));renderBars($('#reportCategories'),categoryTotalsForPeriod($('#reportPeriod')?.value||'month'));renderMonthlyComparison(month);renderPurchaseBoard();
 const lows=activeProducts().filter(isLow);
 $('#lowList').innerHTML=lows.length?lows.map(p=>`<div class="list-row"><span>${esc(p.name)}</span><strong>${displayQty(productBalance(p.id),p.unit)}</strong></div>`).join(''):'<div class="empty">Nenhum produto abaixo do mínimo.</div>';
 $('#recentMoves').innerHTML=tableMoves(db.movements.slice(0,6));
 renderStock();renderProductList();renderHistory();renderMoveSelect();refreshItemRows();renderReports();updateConnection();
}
function monthLabel(key){if(!key)return '';const [y,m]=key.split('-').map(Number);return new Date(y,m-1,1).toLocaleDateString('pt-BR',{month:'long',year:'numeric'});}
function monthPurchases(key){return db.purchases.filter(p=>String(p.date||'').slice(0,7)===key).sort((a,b)=>String(b.date).localeCompare(String(a.date)));}
function renderMonthlyComparison(key){const [y,m]=key.split('-').map(Number),prev=new Date(y,m-2,1),prevKey=`${prev.getFullYear()}-${String(prev.getMonth()+1).padStart(2,'0')}`,cur=monthPurchases(key).reduce((a,p)=>a+num(p.total),0),old=monthPurchases(prevKey).reduce((a,p)=>a+num(p.total),0);const el=$('#monthContext');if(el)el.textContent=`${monthLabel(key)} · ${monthPurchases(key).length} nota(s) · mês anterior: ${money(old)}`;}
function renderPurchaseBoard(){const input=$('#boardMonth');if(!input)return;const key=input.value||$('#dashboardMonth')?.value||today().slice(0,7);if(input.value!==key)input.value=key;const purchases=monthPurchases(key),total=purchases.reduce((a,p)=>a+num(p.total),0);$('#boardTotal').textContent=money(total);$('#boardCount').textContent=purchases.length;$('#boardMarkets').textContent=new Set(purchases.map(p=>p.market||'Não informado')).size;$('#boardSummary').textContent=`${monthLabel(key)} · ${purchases.length} compra(s)`;const weeks=Array.from({length:5},(_,i)=>[]);purchases.forEach(p=>{const day=Number(String(p.date||'').slice(8,10))||1;weeks[Math.min(4,Math.floor((day-1)/7))].push(p)});$('#purchaseKanban').innerHTML=weeks.map((items,i)=>`<section class="kanban-column"><header><strong>Semana ${i+1}</strong><span>${items.length} compra(s)</span></header><div class="kanban-cards">${items.length?items.map(p=>`<article class="purchase-card"><div class="purchase-card-top"><strong>${esc(p.market||'Estabelecimento não informado')}</strong><span>${String(p.date||'').split('-').reverse().join('/')}</span></div><b>${money(p.total)}</b><small>${(p.items||[]).length} item(ns)</small>${p.note?`<small>${esc(p.note)}</small>`:''}<button type="button" class="text-btn" data-delete-purchase="${esc(p.id)}">Excluir compra</button></article>`).join(''):'<p class="kanban-empty">Nenhuma compra nesta semana.</p>'}</div></section>`).join('');$$('[data-delete-purchase]').forEach(b=>b.onclick=()=>deletePurchase(b.dataset.deletePurchase));}
async function deletePurchase(purchaseId){
 const p=db.purchases.find(x=>x.id===purchaseId);if(!p)return;
 if(!cloudReady||!supabaseClient)return toast('Conecte-se ao Supabase antes de excluir.');
 if(!confirm(`Excluir a compra de ${money(p.total)} em “${p.market}” (${String(p.date).split('-').reverse().join('/')})?\n\nAs entradas de estoque dela também serão removidas. Se parte já foi consumida, o saldo pode ficar negativo. Esta ação não pode ser desfeita.`))return;
 const {error}=await supabaseClient.rpc('delete_purchase_with_stock',{p_purchase_id:purchaseId});
 if(error){console.error(error);return toast('Não foi possível excluir: '+error.message+'. Verifique se a migração v0.9.4 foi executada no Supabase.');}
 await loadCloudData();toast('Compra excluída e estoque ajustado.');
}
function categoryTotals(month){let out={};db.purchases.filter(p=>p.date?.startsWith(month)).forEach(p=>(p.items||[]).forEach(i=>{let pr=product(i.product_id);if(pr)out[pr.category]=(out[pr.category]||0)+num(i.total)}));return out}
function categoryTotalsForPeriod(period){let out={};const now=new Date();db.purchases.filter(p=>{let d=new Date(p.date+'T12:00:00');if(period==='all')return true;if(period==='year')return d.getFullYear()===now.getFullYear();if(period==='quarter')return d.getFullYear()===now.getFullYear()&&Math.floor(d.getMonth()/3)===Math.floor(now.getMonth()/3);return p.date?.startsWith(today().slice(0,7))}).forEach(p=>(p.items||[]).forEach(i=>{let pr=product(i.product_id);if(pr)out[pr.category]=(out[pr.category]||0)+num(i.total)}));return out}
function renderBars(el,obj){if(!el)return;let entries=Object.entries(obj).sort((a,b)=>b[1]-a[1]);if(!entries.length){el.classList.add('empty');el.textContent='Sem dados para o período selecionado.';return}el.classList.remove('empty');let max=Math.max(...entries.map(x=>x[1]),1);el.innerHTML=entries.map(([k,v])=>`<div class="bar-line"><span>${esc(k)}</span><div class="bar-track"><div class="bar-fill" style="width:${v/max*100}%"></div></div><span class="bar-value">${money(v)}</span></div>`).join('')}
function renderStock(){let q=($('#stockSearch')?.value||'').toLowerCase(),f=$('#stockFilter')?.value||'all';let arr=activeProducts().filter(p=>p.name.toLowerCase().includes(q));arr=arr.filter(p=>f==='low'?isLow(p):f==='positive'?productBalance(p.id)>0:true);$('#stockRows').innerHTML=arr.map(p=>{let bal=productBalance(p.id),low=isLow(p);return `<tr><td><strong>${esc(p.name)}</strong><br><small>${esc(p.brand||'')}</small></td><td>${esc(p.category)}</td><td>${displayQty(bal,p.unit)}</td><td>${displayQty(num(p.min),p.unit)}</td><td>${p.unit}</td><td><span class="pill ${low||bal<=0?'warn':''}">${low?'Repor':bal<=0?'Sem estoque':'Em estoque'}</span></td><td><button class="text-btn" data-out="${p.id}">Dar baixa</button></td></tr>`}).join('')||'<tr><td colspan="7">Nenhum produto encontrado.</td></tr>';$$('[data-out]').forEach(b=>b.onclick=()=>{page('consumo');$('#moveProduct').value=b.dataset.out;$('#moveUnit').value=product(b.dataset.out)?.unit||''})}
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
 $('#productCount').textContent=`${active.length} ativos · ${archived.length} arquivados`;
 const rows=active.map(p=>{
  const candidates=active.filter(x=>x.id!==p.id&&x.unit===p.unit).map(x=>({p:x,score:Math.max(productSimilarity(p.name,x.name),productSimilarity((p.name+' '+p.brand),(x.name+' '+x.brand)))})).filter(x=>x.score>=.72).sort((a,b)=>b.score-a.score);
  const hint=candidates.length?`<small class="duplicate-hint">Possível duplicidade: ${esc(candidates[0].p.name)} (${Math.round(candidates[0].score*100)}% de semelhança)</small>`:'';
  return `<div class="product-manager-row"><div class="product-manager-main"><strong>${esc(p.name)}</strong><small>${esc(p.category)}${p.subcategory?' / '+esc(p.subcategory):''} · ${esc(p.brand||'Sem marca')} · embalagem ${p.pack_size} ${p.pack_unit} · unidade-base ${p.unit}</small><small>Saldo: ${displayQty(productBalance(p.id),p.unit)}</small>${hint}</div><div class="product-manager-actions"><button type="button" class="secondary" data-merge="${p.id}">Unificar</button><button type="button" class="danger-outline" data-archive="${p.id}">Arquivar</button></div></div>`;
 }).join('');
 const old=archived.map(p=>`<div class="product-manager-row archived-product"><div class="product-manager-main"><strong>${esc(p.name)}</strong><small>Arquivado${p.merged_into_id?' · unificado com '+esc(product(p.merged_into_id)?.name||'produto ativo'):''}</small></div><div class="product-manager-actions"><button type="button" class="secondary" data-restore="${p.id}" ${p.merged_into_id?'disabled':''}>Reativar</button></div></div>`).join('');
 $('#productList').innerHTML=(rows||'<div class="empty">Nenhum produto ativo.</div>')+(archived.length?`<details class="archived-products"><summary>Produtos arquivados (${archived.length})</summary>${old}</details>`:'');
 $$('[data-merge]').forEach(b=>b.onclick=()=>mergeCatalogProduct(b.dataset.merge));
 $$('[data-archive]').forEach(b=>b.onclick=()=>archiveCatalogProduct(b.dataset.archive));
 $$('[data-restore]').forEach(b=>b.onclick=()=>restoreCatalogProduct(b.dataset.restore));
}
function renderMoveSelect(){let s=$('#moveProduct'),old=s.value;s.innerHTML='<option value="">Selecione...</option>'+activeProducts().map(p=>`<option value="${p.id}">${esc(p.name)}</option>`).join('');if(old&&product(old)&&!product(old).archived)s.value=old}
function renderHistory(){$('#movementHistory').innerHTML=tableMoves(db.movements)}
function tableMoves(arr){return `<table><thead><tr><th>Data</th><th>Produto</th><th>Tipo</th><th>Quantidade</th><th>Observação</th></tr></thead><tbody>${arr.map(m=>{let p=product(m.product_id);return `<tr><td>${m.date||''}</td><td>${esc(p?.name||'Produto removido')}</td><td>${typeName(m.type)}</td><td>${m.delta>0?'+':''}${displayQty(m.delta,p?.unit||'un')}</td><td>${esc(m.note||m.market||'—')}</td></tr>`}).join('')||'<tr><td colspan="5">Nenhuma movimentação registrada.</td></tr>'}</tbody></table>`}
function typeName(t){return ({purchase:'Compra',consumption:'Consumo',loss:'Perda / descarte',adjustment:'Ajuste'})[t]||t}
function renderReports(){let period=$('#reportPeriod')?.value||'month',purchases=db.purchases.filter(p=>{let d=new Date(p.date+'T12:00:00'),n=new Date();if(period==='all')return true;if(period==='year')return d.getFullYear()===n.getFullYear();if(period==='quarter')return d.getFullYear()===n.getFullYear()&&Math.floor(d.getMonth()/3)===Math.floor(n.getMonth()/3);return p.date?.startsWith(today().slice(0,7))});$('#rPurchases').textContent=money(purchases.reduce((a,p)=>a+num(p.total),0));$('#rConsumed').textContent=db.movements.filter(m=>m.type==='consumption'&&inPeriod(m.date,period)).length;$('#rMarkets').textContent=new Set(purchases.map(p=>p.market)).size;let mk={};purchases.forEach(p=>mk[p.market]=(mk[p.market]||0)+num(p.total));$('#reportMarkets').innerHTML=Object.entries(mk).sort((a,b)=>b[1]-a[1]).map(([k,v])=>`<div class="list-row"><span>${esc(k)}</span><strong>${money(v)}</strong></div>`).join('')||'<div class="empty">Sem compras no período.</div>'}
function inPeriod(date,period){let d=new Date(date+'T12:00:00'),n=new Date();return period==='all'||(period==='year'?d.getFullYear()===n.getFullYear():period==='quarter'?d.getFullYear()===n.getFullYear()&&Math.floor(d.getMonth()/3)===Math.floor(n.getMonth()/3):date?.startsWith(today().slice(0,7)))}
function esc(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
$('#productForm').onsubmit=async e=>{e.preventDefault();let name=$('#pName').value.trim();if(!name)return;if(!cloudReady||!activeHousehold)return toast('Nuvem indisponível: entre na conta e confirme a residência antes de cadastrar.');if(activeProducts().some(p=>p.name.toLowerCase()===name.toLowerCase()))return toast('Esse produto já está cadastrado.');const near=activeProducts().map(p=>({p,score:productSimilarity(name,p.name)})).filter(x=>x.score>=.72).sort((a,b)=>b.score-a.score)[0];if(near&&!confirm(`Possível duplicidade: “${near.p.name}” (${Math.round(near.score*100)}% de semelhança). Deseja cadastrar outro produto mesmo assim?`))return;let unit=$('#pUnit').value,pu=$('#pPackUnit').value;const categoryId=$('#pCategory').value,subcategoryId=$('#pSubcategory').value,category=dictionaryCategory(categoryId);if(!category)return toast('Selecione uma categoria válida.');const subcategory=dictionarySubcategoryName(categoryId,subcategoryId);let p={id:id(),name,brand:$('#pBrand').value,category:category.name,subcategory,categoryId,subcategoryId,categoryStatus:subcategory?'confirmed':'pending',categorySource:'manual',unit,pack_size:num($('#pPack').value),pack_unit:pu,min:num($('#pMin').value),barcode:$('#pBarcode').value};let {error}=await supabaseClient.from('products').insert({id:p.id,household_id:activeHousehold,name:p.name,brand:p.brand||null,category:p.category,subcategory:p.subcategory||null,category_status:p.categoryStatus,category_source:'manual',base_unit:p.unit,pack_size:p.pack_size,pack_unit:p.pack_unit,min_stock:p.min,barcode:p.barcode||null});if(error){console.error(error);return toast('Não foi possível salvar na nuvem: '+error.message);}db.products.push(p);localStorage.setItem(KEY,JSON.stringify(db));render();e.target.reset();$('#pPack').value=1;$('#pMin').value=0;$('#pSubcategory').innerHTML=dictionarySubcategoryOptions($('#pCategory').value);toast('Produto salvo no Supabase.');};
$('#moveProduct').onchange=()=>$('#moveUnit').value=product($('#moveProduct').value)?.unit||'';
$('#movementForm').onsubmit=async e=>{e.preventDefault();let pid=$('#moveProduct').value,p=product(pid),q=num($('#moveQty').value),choice=$('#moveType').value,out=choice!=='adjustment_in',t=choice.startsWith('adjustment')?'adjustment':choice;if(!p||q<=0)return;if(!cloudReady||!activeHousehold)return $('#moveFeedback').textContent='Nuvem indisponível. Faça login e confirme a residência.';if(out&&q>productBalance(pid)+1e-9)return $('#moveFeedback').textContent='Saldo insuficiente. Confira o estoque antes de registrar a saída.';let delta=out?-q:q;let row={household_id:activeHousehold,product_id:pid,movement_type:t,quantity_delta:delta,unit:p.unit,note:$('#moveNote').value||null,moved_at:$('#moveDate').value||today(),created_by:(await supabaseClient.auth.getUser()).data.user.id};let {error}=await supabaseClient.from('stock_movements').insert(row);if(error)return $('#moveFeedback').textContent='Falha ao gravar na nuvem: '+error.message;addMovement(pid,delta,t,$('#moveDate').value,$('#moveNote').value);localStorage.setItem(KEY,JSON.stringify(db));render();e.target.reset();$('#moveDate').value=today();$('#moveFeedback').textContent='Movimentação gravada no Supabase.';toast('Estoque atualizado na nuvem.');};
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
function updatePurchaseSum(){$('#purchaseSum').textContent=money($$('#purchaseItems .it-total').reduce((a,x)=>a+num(x.value),0))}
// Durante a revisão da IA, o formulário de compra fica escondido: só uma etapa por vez.
function showPurchaseForm(fromAi=false){$('#purchasePanel').hidden=false;$('#purchaseTitle').textContent=fromAi?'Última etapa: lançar a compra':'Compra manual';$('#purchaseHint').textContent=fromAi?'Confira os dados e toque em “Lançar compra no estoque”. A compra ainda não foi gravada.':'Preencha os dados, adicione os itens e lance no estoque.'}
$('#addPurchaseItem').onclick=()=>$('#purchaseItems').append(itemRow());
function addItemIfEmpty(){if(!$('#purchaseItems').children.length)$('#purchaseItems').append(itemRow())}addItemIfEmpty();
$('#postPurchase').onclick=async()=>{
 if(!cloudReady||!activeHousehold||!supabaseClient)return toast('Nuvem indisponível. Faça login e confirme a residência.');
 const market=$('#market').value.trim(),date=$('#purchaseDate').value;
 if(!market||!date){const field=$(!market?'#market':'#purchaseDate');field.scrollIntoView({block:'center'});field.focus({preventScroll:true});return toast(!market?'Informe o mercado para lançar a compra.':'Informe a data da compra.');}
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
 sum=round2(sum);const invoiceTotal=num($('#invoiceTotal').value)||sum;
 if(db.purchases.some(x=>x.date===date&&Math.abs(num(x.total)-invoiceTotal)<0.005&&String(x.market).trim().toLowerCase()===market.toLowerCase())&&!confirm(`Já existe uma compra em “${market}” nesta data, no valor de ${money(invoiceTotal)}. Deseja registrar outra igual?`))return;
 if(Math.abs(invoiceTotal-sum)>0.01 && !confirm(`A soma dos itens (${money(sum)}) difere do total da nota (${money(invoiceTotal)}). Deseja prosseguir mesmo assim?`))return;
 const button=$('#postPurchase');button.disabled=true;button.textContent='Gravando compra…';
 try{
  const {data:purchaseId,error}=await supabaseClient.rpc('register_purchase_with_stock',{p_household_id:activeHousehold,p_market_name:market,p_purchased_at:date,p_invoice_total:invoiceTotal,p_items:items});
  if(error)throw error;
  // A compra já está gravada: limpa o formulário para um segundo clique não duplicar.
  const note=$('#purchaseNote').value.trim();resetPurchaseForm();
  let noteWarning='';
  if(note){const {error:noteError}=await supabaseClient.from('purchases').update({note}).eq('id',purchaseId).eq('household_id',activeHousehold);if(noteError){console.error(noteError);noteWarning=' A observação não foi salva: execute a migração v0.9.4 no Supabase.';}}
  await loadCloudData();
  $('#purchaseFeedback').textContent=`Compra de ${money(invoiceTotal)} gravada integralmente no Supabase. ${items.length} produto(s) adicionados ao estoque. ID: ${purchaseId}.${noteWarning}`;
  toast('Compra e movimentações gravadas na nuvem.');
 }catch(err){
  console.error('Falha transacional no registro da compra:',err);
  $('#purchaseFeedback').textContent='Compra não concluída. Nenhum lançamento parcial foi confirmado. Detalhe: '+(err.message||String(err));
  toast('Falha ao registrar compra. Consulte a mensagem na tela.');
 }finally{button.disabled=false;button.textContent='Lançar compra no estoque';}
};
function resetPurchaseForm(){for(const f of ['#market','#invoiceTotal','#purchaseNote'])$(f).value='';$('#purchaseDate').value=today();$('#purchaseItems').innerHTML='';addItemIfEmpty();updatePurchaseSum();showPurchaseForm();}
$('#purchaseForm').onsubmit=e=>{e.preventDefault();$('#postPurchase').click()};
$('#stockSearch').oninput=renderStock;$('#stockFilter').onchange=renderStock;$('#reportPeriod').onchange=render;$('#dashboardMonth').value=today().slice(0,7);$('#boardMonth').value=today().slice(0,7);$('#dashboardMonth').onchange=()=>{render();$('#boardMonth').value=$('#dashboardMonth').value;renderPurchaseBoard()};$('#boardMonth').onchange=renderPurchaseBoard;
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
function normalizeAiResult(payload){const d=findExtraction(payload)||{};const rawItems=firstValue(d,['produtos','items','itens','products','line_items'],[]);return {merchant:String(firstValue(d,['estabelecimento','merchant','establishment','market','store','mercado','emitente','razao_social'],'')||''),date:normalizeAiDate(firstValue(d,['data_compra','date','purchase_date','issue_date','data','data_emissao'],'')),total:parseAiNumber(firstValue(d,['valor_total','invoice_total','total','total_amount','total_nota','valor_a_pagar'],0)),items:(Array.isArray(rawItems)?rawItems:[]).map(i=>{const quantity=parseAiNumber(firstValue(i,['quantidade','quantity_packages','package_count','packages','quantidade_embalagens','qCom'],1),1);const explicitContent=firstValue(i,['content_per_package','package_size','content','conteudo_embalagem','peso','volume'],null);const unit=normalizeAiUnit(firstValue(i,['unidade','content_unit','unit','uCom'],'un'));const content=parseAiNumber(explicitContent,1);const confidence=firstValue(i,['confidence','ai_confidence','confianca'],firstValue(d,['confianca_leitura'],''));return {description:String(firstValue(i,['descricao_original','nome_normalizado','description_original','description','name','product_name','descricao','produto','xProd'],'')||''),brand:String(firstValue(i,['marca','brand'],'')||''),count:quantity>0?quantity:1,content:content>0?content:1,unit,price:parseAiNumber(firstValue(i,['preco_unitario','unit_price','price','valor_unitario','vUnCom'],0)),line:parseAiNumber(firstValue(i,['valor_total','line_total','total','total_item','vProd'],0)),confidence:typeof confidence==='number'?confidence:(confidence==='alta'?0.95:confidence==='media'?0.7:confidence==='baixa'?0.4:0)}})}}
function matchProduct(item, priorConfirmed=[]){
 const clean=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
  .replace(/\b(codigo|cod|ref)\s*:?\s*[a-z0-9-]+/g,' ')
  .replace(/\b\d+(?:[.,]\d+)?\s*(?:g|kg|ml|l)\b/g,' ')
  .replace(/[^a-z0-9]+/g,' ').replace(/\s+/g,' ').trim();
 const tokens=s=>clean(s).split(' ').filter(t=>t.length>=3&&!/^\d+$/.test(t));
 const target=clean(item.description);if(!target)return null;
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
async function handleFiles(files){
 if(!files?.length)return;
 if(aiRequestController){toast('Já existe uma análise em andamento.');return;}
 const file=files[0];$('#fileNames').textContent=[...files].map(f=>f.name).join(' · ');
 if(files.length>1)toast('Nesta versão, processe um documento por vez.');
 if(!cloudReady||!supabaseClient){$('#fileNames').textContent+=' — entre na residência para analisar.';return toast('Faça login e aguarde a sincronização antes de enviar a nota.');}
 if(!['application/pdf','image/jpeg','image/png','image/webp'].includes(file.type))return toast('Formato não suportado. Use PDF, JPG, PNG ou WEBP.');
 if(file.size>15*1024*1024)return toast('Arquivo acima de 15 MB. Reduza o tamanho e tente novamente.');
 const configuredEndpoint=(db.settings.aiEndpoint||'').trim();
 const endpoint=(!configuredEndpoint||configuredEndpoint.endsWith('/analisar-nota'))?`${db.settings.url}/functions/v1/hyper-processor`:configuredEndpoint;
 if(!endpoint)return toast('Configure a URL do Supabase antes de analisar.');
 const {data:{session},error:sessionError}=await supabaseClient.auth.getSession();
 if(sessionError||!session?.access_token)return toast('Sessão expirada. Entre novamente no aplicativo.');
 const panel=$('#aiReviewPanel');panel.hidden=false;$('#aiStatus').textContent='Preparando o documento para envio…';if($('#aiItemCard')) $('#aiItemCard').innerHTML='';
 const controller=new AbortController();aiRequestController=controller;
 const timeoutMs=90000;let timedOut=false;const timeout=setTimeout(()=>{timedOut=true;controller.abort();},timeoutMs);
 const started=Date.now();let processingStage='Preparando o documento para envio';const statusTimer=setInterval(()=>{const elapsed=Math.floor((Date.now()-started)/1000);$('#aiStatus').textContent=`${processingStage}… ${elapsed}s decorridos (limite: 90s).`;},1000);
 try{
  processingStage='Lendo o arquivo no navegador';$('#aiStatus').textContent='Lendo o arquivo no navegador…';
  const base64=await fileToBase64(file,{timeoutMs:20000,onProgress:stage=>{processingStage=stage;$('#aiStatus').textContent=stage+'…';}});
  processingStage='Enviando documento à função de IA';$('#aiStatus').textContent='Enviando documento à função de IA…';
  processingStage='Aguardando a análise da IA';const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+session.access_token,'apikey':db.settings.key},body:JSON.stringify({arquivo_base64:base64,tipo_mime:file.type,nome_arquivo:file.name}),signal:controller.signal});
  const responseText=await response.text();let body={};try{body=responseText?JSON.parse(responseText):{}}catch{body={raw_response:responseText};}
  if(!response.ok)throw new Error(firstValue(body,['erro','error','message','detail'],`A função respondeu HTTP ${response.status}.`));
  if(body.error||body.erro)throw new Error(body.error||body.erro);
  const normalized=normalizeAiResult(body);
  if(!normalized.items.length)throw new Error('A função respondeu, mas não retornou itens estruturados. Verifique os logs da Edge Function e o formato da resposta.');
  pendingAiExtraction=normalized;$('#purchasePanel').hidden=true;$('#aiMerchant').value=normalized.merchant;$('#aiDate').value = /^\d{4}-\d{2}-\d{2}$/.test(normalized.date) ? normalized.date : today();$('#aiTotal').value=normalized.total.toFixed(2);renderAiItems(normalized.items);
  $('#aiStatus').textContent=`Leitura concluída em ${Math.floor((Date.now()-started)/1000)}s: ${normalized.items.length} item(ns) identificados. Confira os dados antes de lançar no estoque.`;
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
let aiReviewState=[];let aiReviewIndex=0;let aiSummaryConfirmed=false;
function aiMoney(v){return Number(v||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})}
function aiSum(){return aiReviewState.filter(x=>!x.canceled).reduce((a,x)=>a+Number(x.line||0),0)}
function updateAiTotalCheck(){const sum=aiSum(),total=parseAiNumber($('#aiTotal').value,0),diff=Math.round((sum-total)*100)/100;const el=$('#aiTotalCheck');el.className='ai-total-check '+(Math.abs(diff)<0.01?'ok':'warning');el.textContent=Math.abs(diff)<0.01?`Soma dos itens: ${aiMoney(sum)} — confere com o total da nota.`:`Soma dos itens: ${aiMoney(sum)}. Diferença em relação à nota: ${aiMoney(Math.abs(diff))} ${diff>0?'acima':'abaixo'}. Confira os valores antes de finalizar.`;$('#applyAi').disabled=!aiSummaryConfirmed||aiReviewState.some(x=>!x.canceled&&!x.confirmed)||!aiReviewState.some(x=>!x.canceled)}
function renderAiStep(){
 const active=aiReviewState.map((item,i)=>{item.i=i;return item;}).filter(item=>!item.canceled);
 if(!active.length){$('#aiItemCard').innerHTML='<div class="ai-completion-state"><div class="ai-completion-icon">✓</div><h2>Conferência encerrada</h2><p>Todos os itens foram cancelados. Nenhum produto será incluído na compra ou no estoque.</p></div>';$('#aiProgress').textContent='Revisão encerrada';$('#aiProgressBar').style.width='100%';$('#applyAi').disabled=true;$('#applyAi').textContent='Nenhum item para finalizar';updateAiTotalCheck();return}
 const pending=active.find(x=>!x.confirmed);
 if(!pending){
  const confirmed=active.length,canceled=aiReviewState.filter(x=>x.canceled).length;
  $('#aiProgress').textContent=`Conferência concluída · ${confirmed} confirmados · ${canceled} cancelados`;
  $('#aiProgressBar').style.width='100%';
  $('#aiItemCard').innerHTML=`<section class="ai-completion-state" role="status" aria-live="polite"><div class="ai-completion-icon" aria-hidden="true">✓</div><p class="ai-completion-kicker">REVISÃO FINALIZADA</p><h2>Todos os itens foram conferidos</h2><p>Você concluiu a conferência dos <strong>${aiReviewState.length}</strong> itens da nota.</p><div class="ai-completion-stats"><span><strong>${confirmed}</strong>Confirmados</span><span><strong>${canceled}</strong>Cancelados</span></div><p class="ai-completion-hint">Confira a soma dos itens abaixo e avance para preparar a compra.</p><button type="button" class="primary ai-completion-button" id="continueReview">Continuar para finalizar a compra</button></section>`;
  $('#applyAi').disabled=false;$('#applyAi').textContent='Continuar para finalizar a compra';
  $('#continueReview').onclick=()=>$('#applyAi').click();
  updateAiTotalCheck();return;
 }
 $('#applyAi').textContent='Finalizar revisão e preparar compra';
 let current=pending;aiReviewIndex=current.i;const it=current;if(!it.pid){const learned=matchProduct(it,aiReviewState.filter(x=>x!==it&&x.confirmed&&!x.canceled));if(learned)it.pid=learned.id;}
 const guess=defaultCategory(it.description);
 const opts=activeProducts().map(p=>`<option value="${p.id}" ${it.pid===p.id?'selected':''}>${esc(p.name)}${p.brand?' — '+esc(p.brand):''}</option>`).join('');
 $('#aiProgress').textContent=`Item ${active.findIndex(x=>x.i===it.i)+1} de ${active.length} · ${active.filter(x=>x.confirmed).length} confirmados`;
 $('#aiProgressBar').style.width=`${active.filter(x=>x.confirmed).length/active.length*100}%`;
 $('#aiItemCard').innerHTML=`<article class="ai-product-card ai-enter"><div class="ai-card-heading"><div><small>DESCRIÇÃO NA NOTA</small><h3>${esc(it.description||'Produto sem descrição')}</h3></div><span class="ai-status-tag ${it.edited?'edited':it.confirmed?'confirmed':'pending'}">${it.edited?'Editado':it.confirmed?'Confirmado':it.pid?'Aguardando confirmação':'Produto não identificado'}</span></div><p class="muted">${it.brand?'Marca identificada: '+esc(it.brand)+' · ':''}${it.confidence?`Confiança da leitura: ${(it.confidence*100).toFixed(0)}%`:'Confira os dados extraídos.'}</p><div class="ai-edit-grid"><label>Produto do catálogo<select id="stepProduct"><option value="">Selecione um produto existente…</option>${opts}</select></label><label>Quantidade<input id="stepCount" type="number" min="0.001" step="0.001" value="${it.count}"></label><label>Conteúdo por embalagem<input id="stepContent" type="number" min="0.001" step="0.001" value="${it.content}"></label><label>Unidade<select id="stepUnit">${['kg','g','L','ml','un'].map(u=>`<option ${it.unit===u?'selected':''}>${u}</option>`).join('')}</select></label><label>Preço unitário (R$)<input id="stepPrice" type="number" min="0" step="0.01" value="${Number(it.price||0).toFixed(2)}"></label><label>Valor total do item (R$)<input id="stepLine" type="number" min="0" step="0.01" value="${Number(it.line||0).toFixed(2)}"></label></div><div class="ai-new-product"><button type="button" class="text-btn" id="toggleNewProduct">＋ ${it.pid?'Cadastrar outro produto':'Criar este produto no catálogo'}</button><div id="newProductFields" ${it.pid?'hidden':''}><div class="ai-edit-grid"><label>Nome do produto<input id="newProductName" value="${esc(cleanProductName(it.description))}" maxlength="120"></label><label>Marca (opcional)<input id="newProductBrand" value="${esc(it.brand||'')}" maxlength="80"></label><label>Categoria<select id="newProductCategory">${dictionaryCategoryOptions(guess.cat)}</select></label><label>Subcategoria<select id="newProductSubcategory">${dictionarySubcategoryOptions(guess.cat,guess.sub)}</select></label><label>Unidade base<select id="newProductUnit"><option value="un" ${it.unit==='un'?'selected':''}>unidade</option><option value="kg" ${it.unit==='kg'?'selected':''}>kg</option><option value="g" ${it.unit==='g'?'selected':''}>g</option><option value="L" ${it.unit==='L'?'selected':''}>L</option><option value="ml" ${it.unit==='ml'?'selected':''}>ml</option></select></label></div><button type="button" class="primary" id="saveNewProduct">Cadastrar produto e confirmar item</button><p class="muted">A descrição da nota será usada como nome inicial. Você poderá editar o nome, marca e categoria. O cadastro não lança estoque; a entrada ocorrerá somente quando a compra for finalizada.</p></div></div><div class="ai-card-total">Valor deste item: <strong>${aiMoney(it.line)}</strong></div><div class="ai-card-actions"><button type="button" class="danger-outline" id="cancelStepItem">Cancelar item</button><button type="button" class="primary" id="confirmStepItem">${it.confirmed?'Confirmado ✓':'Confirmar item'}</button></div></article>`;
 const readFields=()=>{it.pid=$('#stepProduct').value;it.count=parseAiNumber($('#stepCount').value,0);it.content=parseAiNumber($('#stepContent').value,0);it.unit=$('#stepUnit').value;it.price=parseAiNumber($('#stepPrice').value,0);it.line=parseAiNumber($('#stepLine').value,0);};
 $('#stepProduct').addEventListener('change',()=>{readFields();it.edited=true;it.confirmed=false;updateAiTotalCheck()});
 ['stepCount','stepContent','stepUnit','stepPrice','stepLine'].forEach(id=>$('#'+id).addEventListener('change',()=>{readFields();it.edited=true;it.confirmed=false;updateAiTotalCheck()}));
 $('#toggleNewProduct').onclick=()=>{$('#newProductFields').hidden=!$('#newProductFields').hidden;};
 $('#newProductCategory').addEventListener('change',()=>{$('#newProductSubcategory').innerHTML=dictionarySubcategoryOptions($('#newProductCategory').value);});
 $('#saveNewProduct').onclick=async()=>{const saveButton=$('#saveNewProduct');if(saveButton.disabled)return;saveButton.disabled=true;try{await saveNewProduct()}finally{saveButton.disabled=false}};
 const saveNewProduct=async()=>{const name=$('#newProductName').value.trim();if(!name)return toast('Informe o nome do produto.');if(!cloudReady||!activeHousehold||!supabaseClient)return toast('Entre na residência antes de cadastrar um produto.');readFields();const existing=activeProducts().find(p=>p.name.trim().toLowerCase()===name.toLowerCase());let productData,reused=!!existing;if(existing){productData=existing;}else{const similar=activeProducts().map(p=>({p,score:productSimilarity(name,p.name)})).filter(x=>x.score>=.72).sort((a,b)=>b.score-a.score)[0];if(similar&&confirm(`Este nome parece corresponder a “${similar.p.name}” (${Math.round(similar.score*100)}% de semelhança). Deseja associar ao cadastro existente?`)){productData=similar.p;reused=true;}else{const unit=$('#newProductUnit').value;if(normalizedQuantity({unit},it.count,it.content,it.unit)===null)return toast(unitMessage({name,unit},it.unit));const catId=$('#newProductCategory').value,subId=$('#newProductSubcategory').value,cat=dictionaryCategory(catId),subName=dictionarySubcategoryName(catId,subId);productData={id:id(),name,brand:$('#newProductBrand').value.trim(),category:cat?.name||'Outros',subcategory:subName,categoryId:catId,subcategoryId:subId,categoryStatus:subName?'confirmed':'pending',categorySource:'manual',unit,pack_size:it.content||1,pack_unit:it.unit||unit,min:0,barcode:''};const {error}=await supabaseClient.from('products').insert({id:productData.id,household_id:activeHousehold,name:productData.name,brand:productData.brand||null,category:productData.category,subcategory:productData.subcategory||null,category_status:productData.categoryStatus,category_source:'manual',base_unit:unit,pack_size:it.content||1,pack_unit:it.unit||unit,min_stock:0,barcode:null});if(error){console.error(error);return toast('Falha ao cadastrar produto: '+error.message)}db.products.push(productData);localStorage.setItem(KEY,JSON.stringify(db));}}readFields();it.pid=productData.id;it.edited=true;if(it.count<=0||it.content<=0||it.price<0||it.line<0)return toast('Produto associado. Revise quantidade e valores antes de confirmar.');if(normalizedQuantity(productData,it.count,it.content,it.unit)===null){renderAiStep();return toast(unitMessage(productData,it.unit));}it.confirmed=true;render();renderAiStep();toast(reused?'Produto existente associado e item confirmado.':'Novo produto cadastrado e item confirmado.');};
 $('#cancelStepItem').onclick=(ev)=>{ev.preventDefault();ev.stopPropagation();it.canceled=true;it.confirmed=false;renderAiStep();toast('Item cancelado. Ele não será incluído na compra.');};
 $('#confirmStepItem').onclick=(ev)=>{ev.preventDefault();readFields();if(!it.pid){$('#newProductFields').hidden=false;$('#newProductName').focus();return toast('Este item ainda não existe no catálogo. Confira o nome e use “Cadastrar produto e confirmar item”.');}if(it.count<=0||it.content<=0||it.price<0||it.line<0)return toast('Revise quantidade e valores do item.');const chosen=product(it.pid);if(chosen&&normalizedQuantity(chosen,it.count,it.content,it.unit)===null)return toast(unitMessage(chosen,it.unit));it.confirmed=true;renderAiStep();toast('Item confirmado.');};
 updateAiTotalCheck();
}
function renderAiItems(items){aiReviewState=items.map(it=>({...it,line:it.line>0?it.line:round2(it.count*it.price),pid:matchProduct(it)?.id||'',confirmed:false,canceled:false,edited:false}));aiSummaryConfirmed=false;aiReviewIndex=0;$('#aiSummary').hidden=false;$('#aiItemReview').hidden=true;$('#aiSummaryCount').textContent=`A IA identificou ${items.length} itens. Confirme estabelecimento, data e total antes de revisar cada produto.`;$('#applyAi').disabled=true;}
$('#aiTotal').addEventListener('input',()=>{if(aiSummaryConfirmed)updateAiTotalCheck()});
$('#confirmAiSummary').onclick=()=>{if(!$('#aiMerchant').value.trim())return toast('Confirme o estabelecimento da compra.');if(!$('#aiDate').value)return toast('Confirme a data da compra.');if(parseAiNumber($('#aiTotal').value,0)<=0)return toast('Informe um total válido para a nota.');aiSummaryConfirmed=true;$('#aiSummary').hidden=true;$('#aiItemReview').hidden=false;renderAiStep()};
$('#discardAi').onclick=()=>{pendingAiExtraction=null;aiReviewState=[];$('#aiReviewPanel').hidden=true;$('#aiSummary').hidden=false;$('#aiItemReview').hidden=true;$('#aiItemCard').innerHTML='';$('#fileNames').textContent='';showPurchaseForm();toast('Leitura descartada. Nenhuma compra foi registrada.')};
$('#applyAi').onclick=()=>{if(!pendingAiExtraction||!aiSummaryConfirmed)return;const active=aiReviewState.filter(x=>!x.canceled);if(!active.length||active.some(x=>!x.confirmed))return toast('Confirme ou cancele individualmente todos os itens.');const canceledCount=aiReviewState.filter(x=>x.canceled).length;const reviewedSum=active.reduce((a,x)=>a+Number(x.line||0),0);const invoiceValue=parseAiNumber($('#aiTotal').value,0);const delta=Math.abs(reviewedSum-invoiceValue);const summary=`CONFERÊNCIA CONCLUÍDA\n\n${aiReviewState.length} de ${aiReviewState.length} itens revisados.\nConfirmados: ${active.length}\nCancelados: ${canceledCount}\nSoma dos itens: ${aiMoney(reviewedSum)}\nTotal da nota: ${aiMoney(invoiceValue)}\n${delta<0.01?'Os valores conferem.':`Diferença: ${aiMoney(delta)}.`}\n\nDeseja continuar para a etapa de finalização da compra?`;if(!confirm(summary))return;const mapped=[];for(const it of active){if(!it.pid||it.count<=0||it.content<=0||it.price<0||it.line<0)return toast('Há item com dados inválidos.');mapped.push({pid:it.pid,count:it.count,content:it.content,unit:it.unit,price:it.price,line:it.line,description:it.description,edited:it.edited})}$('#market').value=$('#aiMerchant').value.trim();$('#purchaseDate').value=$('#aiDate').value||today();$('#invoiceTotal').value=num($('#aiTotal').value).toFixed(2);$('#purchaseItems').innerHTML='';for(const it of mapped){const tr=itemRow();tr.querySelector('.it-product').value=it.pid;tr.querySelector('.it-count').value=it.count;tr.querySelector('.it-pack').value=it.content;tr.querySelector('.it-unit').value=it.unit;tr.querySelector('.it-price').value=it.price.toFixed(2);tr.querySelector('.it-total').value=round2(it.line).toFixed(2);tr.dataset.originalDescription=it.description+(it.edited?' [EDITADO NA REVISÃO]':'');$('#purchaseItems').append(tr)}updatePurchaseSum();$('#purchaseNote').value='Importado por IA; todos os itens foram revisados individualmente.';const sum=mapped.reduce((a,x)=>a+x.line,0),total=num($('#aiTotal').value),diff=Math.round((sum-total)*100)/100;$('#purchaseFeedback').textContent=`Revisão concluída: ${mapped.length} item(ns). Soma dos itens: ${money(sum)}; total da nota: ${money(total)}; diferença: ${money(Math.abs(diff))}. ${Math.abs(diff)<0.01?'Valores conferem.':'ATENÇÃO: os valores não conferem; revise antes de lançar.'}`;$('#aiReviewPanel').hidden=true;showPurchaseForm(true);page('notas');$('#purchasePanel').scrollIntoView({behavior:'smooth',block:'start'});toast('Falta só lançar: toque em “Lançar compra no estoque”.');pendingAiExtraction=null;};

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
async function askSilvinho(question){
 if(!supabaseClient||!cloudReady||!activeHousehold){appendSilvinhoMessage('assistant','Para consultar seus registros, conecte-se ao Supabase, entre na sua conta e confirme a residência.');return;}
 const {data:{session}}=await supabaseClient.auth.getSession();if(!session?.access_token){appendSilvinhoMessage('assistant','Sua sessão expirou. Entre novamente nas Configurações.');return;}
 const url=(db.settings.url||'').replace(/\/$/,'')+'/functions/v1/silvinho-assistant';
 const loading=appendSilvinhoMessage('assistant','Consultando seus registros...');
 try{const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json','apikey':db.settings.key,'Authorization':'Bearer '+session.access_token},body:JSON.stringify({question})});const payload=await r.json().catch(()=>({}));if(!r.ok)throw new Error(payload.error||payload.message||('Falha HTTP '+r.status));const answer=payload.answer||'Não foi possível produzir uma resposta com os dados disponíveis.';const sources=Array.isArray(payload.sources)&&payload.sources.length?'\n\n**Base consultada:** '+payload.sources.join(', '):'';loading.innerHTML=silvinhoMarkdownToHtml(answer+sources);}catch(err){loading.textContent='Não consegui consultar os registros: '+err.message+'\nVerifique se a migração e a Edge Function do Silvinho foram instaladas.';}
}
$('#silvinhoForm')?.addEventListener('submit',async e=>{e.preventDefault();const input=$('#silvinhoQuestion'),q=input.value.trim();if(!q)return;appendSilvinhoMessage('user',q);input.value='';$('#silvinhoSend').disabled=true;try{await askSilvinho(q)}finally{$('#silvinhoSend').disabled=false;input.focus()}});
$$('[data-silvinho-prompt]').forEach(b=>b.addEventListener('click',()=>{$('#silvinhoQuestion').value=b.dataset.silvinhoPrompt;$('#silvinhoForm').requestSubmit()}));

$('#settingsForm').onsubmit=e=>{e.preventDefault();db.settings={url:$('#sbUrl').value.trim().replace(/\/$/,''),key:$('#sbKey').value.trim(),aiEndpoint:$('#aiEndpoint').value.trim()};save();$('#settingsFeedback').textContent='Configurações salvas neste navegador. A autenticação ficará disponível após validar a conexão.';initSupabase();toast('Configurações salvas.');};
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
 $('#authFeedback').textContent=logged?'Login confirmado pelo Supabase.': 'Use o e-mail e a senha do usuário criado no painel Authentication → Users.';
 if(logged) await loadHouseholds();
}
async function loadHouseholds(){if(!supabaseClient)return;cloudReady=false;activeHousehold=null;const {data,error}=await supabaseClient.from('households').select('id,name,created_at').order('created_at',{ascending:true});if(error){$('#householdFeedback').textContent='Não foi possível consultar residências: '+error.message;return;}if(data?.length){activeHousehold=data[0].id;$('#householdFeedback').textContent='Residência ativa: '+data[0].name+'.';$('#householdForm').hidden=true;await loadCloudData();}else{$('#householdForm').hidden=false;$('#householdFeedback').textContent='Nenhuma residência vinculada a este usuário. Crie a primeira abaixo.';}}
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
async function loadCloudData(){if(!supabaseClient||!activeHousehold)return;cloudBusy=true;try{const [pr,pu,mv]=await Promise.all([fetchAll('products','*'),fetchAll('purchases','*,purchase_items(*)','purchased_at'),fetchAll('stock_movements','*','moved_at')]);db.products=pr.map(x=>({id:x.id,name:x.name,brand:x.brand||'',category:x.category,subcategory:x.subcategory||'',categoryStatus:x.category_status||'pending',categorySource:x.category_source||'legacy',unit:x.base_unit,pack_size:Number(x.pack_size),pack_unit:x.pack_unit,min:Number(x.min_stock),barcode:x.barcode||'',archived:!!x.archived_at,archived_at:x.archived_at||null,merged_into_id:x.merged_into_id||null}));db.purchases=pu.map(x=>({id:x.id,market:x.market_name,date:x.purchased_at,total:Number(x.invoice_total),note:x.note||'',items:(x.purchase_items||[]).map(i=>({product_id:i.product_id,quantity:Number(i.normalized_quantity),unit:i.base_unit,unit_price:Number(i.unit_price),total:Number(i.line_total)}))}));db.movements=mv.map(x=>({id:x.id,product_id:x.product_id,delta:Number(x.quantity_delta),type:x.movement_type,date:x.moved_at,note:x.note||'',price:Number(x.unit_cost||0),market:x.market_name||''}));localStorage.setItem(KEY,JSON.stringify(db));cloudReady=true;render();$('#householdFeedback').textContent+=' Dados sincronizados com o Supabase.';}catch(err){cloudReady=false;$('#householdFeedback').textContent='Residência encontrada, mas falhou a sincronização: '+err.message;console.error(err);}finally{cloudBusy=false;}}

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
$('#clearData').onclick=()=>{if(confirm('Apagar todos os dados locais deste aplicativo? Esta ação não pode ser desfeita.')){localStorage.removeItem(KEY);db=load();render();toast('Dados locais apagados.')}};
function updateConnection(){$('#connection').textContent=db.settings.url?'Supabase configurado':'Modo local';if(db.settings.url){$('#sbUrl').value=db.settings.url;$('#sbKey').value=db.settings.key||'';$('#aiEndpoint').value=db.settings.aiEndpoint||`${db.settings.url}/functions/v1/hyper-processor`}}
render();
initSupabase();

// Service worker desativado nesta versão para impedir cache de arquivos antigos durante a configuração.
