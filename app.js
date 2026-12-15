// Despensa-ai v0.7.8 — revisão fiscal, cadastro contextual e microinterações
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
const today=()=>new Date().toISOString().slice(0,10);
let db=load();
function load(){const empty={products:[],movements:[],purchases:[],settings:{}};try{const saved=JSON.parse(localStorage.getItem(KEY))||{};return {...empty,...saved,products:Array.isArray(saved.products)?saved.products:[],movements:Array.isArray(saved.movements)?saved.movements:[],purchases:Array.isArray(saved.purchases)?saved.purchases:[],settings:saved.settings&&typeof saved.settings==='object'?saved.settings:{}}}catch{return empty}}
function save(){localStorage.setItem(KEY,JSON.stringify(db));render()}
function id(){return crypto.randomUUID?crypto.randomUUID():String(Date.now()+Math.random())}
function money(v){return Number(v||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})}
function num(v){return Number(v||0)}
function toast(s){let t=$('#toast');t.textContent=s;t.classList.add('show');setTimeout(()=>t.classList.remove('show'),2600)}
function norm(q,u){q=num(q);if(u==='g')return q/1000;if(u==='ml')return q/1000;return q}
function displayQty(q,u){return `${Number(q.toFixed(3)).toLocaleString('pt-BR')} ${u}`}
function productBalance(pid){return db.movements.filter(m=>m.product_id===pid).reduce((a,m)=>a+num(m.delta),0)}
function product(pid){return db.products.find(p=>p.id===pid)}
function addMovement(pid,delta,type,date,note,price=0,market=''){db.movements.unshift({id:id(),product_id:pid,delta,type,date:date||today(),note:note||'',price,market})}
function page(name){$$('.page').forEach(x=>x.classList.toggle('active',x.id==='page-'+name));$$('.nav-item').forEach(x=>x.classList.toggle('active',x.dataset.page===name));if(name==='settings')$('#settingsBtn').blur();render()}
$$('.nav-item').forEach(b=>b.onclick=()=>page(b.dataset.page));
$$('[data-go]').forEach(b=>b.onclick=()=>page(b.dataset.go));
$('#settingsBtn').onclick=()=>page('settings');
$('#purchaseDate').value=today();$('#moveDate').value=today();
function render(){
 const month=today().slice(0,7), monthly=db.purchases.filter(p=>p.date?.startsWith(month)).reduce((a,p)=>a+num(p.total),0);
 $('#mPurchases').textContent=money(monthly);$('#mStock').textContent=db.products.filter(p=>productBalance(p.id)>0).length;
 $('#mMoves').textContent=db.movements.length;$('#mLow').textContent=db.products.filter(p=>productBalance(p.id)<=num(p.min)+1e-9).length;
 renderBars($('#categoryBars'),categoryTotals(month));renderBars($('#reportCategories'),categoryTotalsForPeriod($('#reportPeriod')?.value||'month'));
 const lows=db.products.filter(p=>productBalance(p.id)<=num(p.min)+1e-9);
 $('#lowList').innerHTML=lows.length?lows.map(p=>`<div class="list-row"><span>${esc(p.name)}</span><strong>${displayQty(productBalance(p.id),p.unit)}</strong></div>`).join(''):'<div class="empty">Nenhum produto abaixo do mínimo.</div>';
 $('#recentMoves').innerHTML=tableMoves(db.movements.slice(0,6));
 renderStock();renderProductList();renderHistory();renderMoveSelect();renderReports();updateConnection();
}
function categoryTotals(month){let out={};db.purchases.filter(p=>p.date?.startsWith(month)).forEach(p=>(p.items||[]).forEach(i=>{let pr=product(i.product_id);if(pr)out[pr.category]=(out[pr.category]||0)+num(i.total)}));return out}
function categoryTotalsForPeriod(period){let out={};const now=new Date();db.purchases.filter(p=>{let d=new Date(p.date+'T12:00:00');if(period==='all')return true;if(period==='year')return d.getFullYear()===now.getFullYear();if(period==='quarter')return d.getFullYear()===now.getFullYear()&&Math.floor(d.getMonth()/3)===Math.floor(now.getMonth()/3);return p.date?.startsWith(today().slice(0,7))}).forEach(p=>(p.items||[]).forEach(i=>{let pr=product(i.product_id);if(pr)out[pr.category]=(out[pr.category]||0)+num(i.total)}));return out}
function renderBars(el,obj){if(!el)return;let entries=Object.entries(obj).sort((a,b)=>b[1]-a[1]);if(!entries.length){el.classList.add('empty');el.textContent='Sem dados para o período selecionado.';return}el.classList.remove('empty');let max=Math.max(...entries.map(x=>x[1]),1);el.innerHTML=entries.map(([k,v])=>`<div class="bar-line"><span>${esc(k)}</span><div class="bar-track"><div class="bar-fill" style="width:${v/max*100}%"></div></div><span class="bar-value">${money(v)}</span></div>`).join('')}
function renderStock(){let q=($('#stockSearch')?.value||'').toLowerCase(),f=$('#stockFilter')?.value||'all';let arr=db.products.filter(p=>p.name.toLowerCase().includes(q));arr=arr.filter(p=>f==='low'?productBalance(p.id)<=num(p.min):f==='positive'?productBalance(p.id)>0:true);$('#stockRows').innerHTML=arr.map(p=>{let bal=productBalance(p.id),low=bal<=num(p.min);return `<tr><td><strong>${esc(p.name)}</strong><br><small>${esc(p.brand||'')}</small></td><td>${esc(p.category)}</td><td>${displayQty(bal,p.unit)}</td><td>${displayQty(num(p.min),p.unit)}</td><td>${p.unit}</td><td><span class="pill ${low?'warn':''}">${low?'Repor':'Em estoque'}</span></td><td><button class="text-btn" data-out="${p.id}">Dar baixa</button></td></tr>`}).join('')||'<tr><td colspan="7">Nenhum produto encontrado.</td></tr>';$$('[data-out]').forEach(b=>b.onclick=()=>{page('consumo');$('#moveProduct').value=b.dataset.out;$('#moveUnit').value=product(b.dataset.out)?.unit||''})}
function renderProductList(){$('#productCount').textContent=db.products.length+' produtos';$('#productList').innerHTML=db.products.map(p=>`<div class="list-row"><span><strong>${esc(p.name)}</strong><br><small>${esc(p.category)} · embalagem ${p.pack_size} ${p.pack_unit}</small></span><span>${displayQty(productBalance(p.id),p.unit)}</span></div>`).join('')||'<div class="empty">Cadastre seu primeiro produto.</div>'}
function renderMoveSelect(){let s=$('#moveProduct'),old=s.value;s.innerHTML='<option value="">Selecione...</option>'+db.products.map(p=>`<option value="${p.id}">${esc(p.name)}</option>`).join('');if(old)s.value=old}
function renderHistory(){$('#movementHistory').innerHTML=tableMoves(db.movements)}
function tableMoves(arr){return `<table><thead><tr><th>Data</th><th>Produto</th><th>Tipo</th><th>Quantidade</th><th>Observação</th></tr></thead><tbody>${arr.map(m=>{let p=product(m.product_id);return `<tr><td>${m.date||''}</td><td>${esc(p?.name||'Produto removido')}</td><td>${typeName(m.type)}</td><td>${m.delta>0?'+':''}${displayQty(m.delta,p?.unit||'un')}</td><td>${esc(m.note||m.market||'—')}</td></tr>`}).join('')||'<tr><td colspan="5">Nenhuma movimentação registrada.</td></tr>'}</tbody></table>`}
function typeName(t){return ({purchase:'Compra',consumption:'Consumo',loss:'Perda / descarte',adjustment:'Ajuste'})[t]||t}
function renderReports(){let period=$('#reportPeriod')?.value||'month',purchases=db.purchases.filter(p=>{let d=new Date(p.date+'T12:00:00'),n=new Date();if(period==='all')return true;if(period==='year')return d.getFullYear()===n.getFullYear();if(period==='quarter')return d.getFullYear()===n.getFullYear()&&Math.floor(d.getMonth()/3)===Math.floor(n.getMonth()/3);return p.date?.startsWith(today().slice(0,7))});$('#rPurchases').textContent=money(purchases.reduce((a,p)=>a+num(p.total),0));$('#rConsumed').textContent=db.movements.filter(m=>m.type==='consumption'&&inPeriod(m.date,period)).length;$('#rMarkets').textContent=new Set(purchases.map(p=>p.market)).size;let mk={};purchases.forEach(p=>mk[p.market]=(mk[p.market]||0)+num(p.total));$('#reportMarkets').innerHTML=Object.entries(mk).sort((a,b)=>b[1]-a[1]).map(([k,v])=>`<div class="list-row"><span>${esc(k)}</span><strong>${money(v)}</strong></div>`).join('')||'<div class="empty">Sem compras no período.</div>'}
function inPeriod(date,period){let d=new Date(date+'T12:00:00'),n=new Date();return period==='all'||(period==='year'?d.getFullYear()===n.getFullYear():period==='quarter'?d.getFullYear()===n.getFullYear()&&Math.floor(d.getMonth()/3)===Math.floor(n.getMonth()/3):date?.startsWith(today().slice(0,7)))}
function esc(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
$('#productForm').onsubmit=async e=>{e.preventDefault();let name=$('#pName').value.trim();if(!name)return;if(!cloudReady||!activeHousehold)return toast('Nuvem indisponível: entre na conta e confirme a residência antes de cadastrar.');if(db.products.some(p=>p.name.toLowerCase()===name.toLowerCase()))return toast('Esse produto já está cadastrado.');let unit=$('#pUnit').value,pu=$('#pPackUnit').value;let p={id:id(),name,brand:$('#pBrand').value,category:$('#pCategory').value,unit,pack_size:num($('#pPack').value),pack_unit:pu,min:num($('#pMin').value),barcode:$('#pBarcode').value};let {error}=await supabaseClient.from('products').insert({id:p.id,household_id:activeHousehold,name:p.name,brand:p.brand||null,category:p.category,base_unit:p.unit,pack_size:p.pack_size,pack_unit:p.pack_unit,min_stock:p.min,barcode:p.barcode||null});if(error){console.error(error);return toast('Não foi possível salvar na nuvem: '+error.message);}db.products.push(p);localStorage.setItem(KEY,JSON.stringify(db));render();e.target.reset();$('#pPack').value=1;$('#pMin').value=0;toast('Produto salvo no Supabase.');};
$('#moveProduct').onchange=()=>$('#moveUnit').value=product($('#moveProduct').value)?.unit||'';
$('#movementForm').onsubmit=async e=>{e.preventDefault();let pid=$('#moveProduct').value,p=product(pid),q=num($('#moveQty').value),t=$('#moveType').value;if(!p||q<=0)return;if(!cloudReady||!activeHousehold)return $('#moveFeedback').textContent='Nuvem indisponível. Faça login e confirme a residência.';if(t!=='adjustment'&&q>productBalance(pid))return $('#moveFeedback').textContent='Saldo insuficiente. Confira o estoque antes de registrar a saída.';let delta=t==='adjustment'?q:-q;let row={household_id:activeHousehold,product_id:pid,movement_type:t,quantity_delta:delta,unit:p.unit,note:$('#moveNote').value||null,moved_at:$('#moveDate').value||today(),created_by:(await supabaseClient.auth.getUser()).data.user.id};let {error}=await supabaseClient.from('stock_movements').insert(row);if(error)return $('#moveFeedback').textContent='Falha ao gravar na nuvem: '+error.message;addMovement(pid,delta,t,$('#moveDate').value,$('#moveNote').value);localStorage.setItem(KEY,JSON.stringify(db));render();e.target.reset();$('#moveDate').value=today();$('#moveFeedback').textContent='Movimentação gravada no Supabase.';toast('Estoque atualizado na nuvem.');};
let purchaseDraft=[];
function itemRow(){let opts=db.products.map(p=>`<option value="${p.id}">${esc(p.name)}</option>`).join('');let tr=document.createElement('tr');tr.innerHTML=`<td><select class="it-product"><option value="">Produto...</option>${opts}</select></td><td><input class="it-count" type="number" min=".001" step=".001" value="1" style="width:75px"></td><td><input class="it-pack" type="number" min=".001" step=".001" value="1" style="width:80px"></td><td><select class="it-unit"><option>kg</option><option>g</option><option>L</option><option>ml</option><option>un</option></select></td><td><input class="it-price" type="number" min="0" step=".01" placeholder="0,00" style="width:90px"></td><td><button type="button" class="text-btn remove-item">Remover</button></td>`;tr.querySelector('.it-product').onchange=()=>{let p=product(tr.querySelector('.it-product').value);if(p){tr.querySelector('.it-pack').value=p.pack_size;tr.querySelector('.it-unit').value=p.pack_unit}};tr.querySelector('.remove-item').onclick=()=>tr.remove();return tr}
$('#addPurchaseItem').onclick=()=>$('#purchaseItems').append(itemRow());
function addItemIfEmpty(){if(!$('#purchaseItems').children.length)$('#purchaseItems').append(itemRow())}addItemIfEmpty();
$('#postPurchase').onclick=async()=>{
 if(!cloudReady||!activeHousehold||!supabaseClient)return toast('Nuvem indisponível. Faça login e confirme a residência.');
 const market=$('#market').value.trim(),date=$('#purchaseDate').value;
 if(!market||!date)return toast('Informe mercado e data da compra.');
 const rows=$$('#purchaseItems tr'),items=[];let sum=0;
 for(const tr of rows){
  const pid=tr.querySelector('.it-product').value,p=product(pid);
  const count=num(tr.querySelector('.it-count').value),pack=num(tr.querySelector('.it-pack').value),u=tr.querySelector('.it-unit').value,price=num(tr.querySelector('.it-price').value);
  if(!pid)continue;
  if(!p||count<=0||pack<=0||price<0)return toast('Confira produto, quantidade, conteúdo e preço de cada item.');
  if(u!==p.unit&&!((u==='g'&&p.unit==='kg')||(u==='kg'&&p.unit==='g')||(u==='ml'&&p.unit==='L')||(u==='L'&&p.unit==='ml')))return toast('Unidade incompatível para '+p.name+'.');
  let content=pack;
  if((p.unit==='kg'&&u==='g')||(p.unit==='L'&&u==='ml'))content=pack/1000;
  else if((p.unit==='g'&&u==='kg')||(p.unit==='ml'&&u==='L'))content=pack*1000;
  const quantity=count*content,total=count*price;sum+=total;
  items.push({product_id:pid,description_original:tr.dataset.originalDescription||p.name,package_count:count,content_per_package:pack,content_unit:u,normalized_quantity:quantity,base_unit:p.unit,unit_price:price,line_total:total,reviewed:true});
 }
 if(!items.length)return toast('Adicione ao menos um item válido.');
 const invoiceTotal=num($('#invoiceTotal').value)||sum;
 if(Math.abs(invoiceTotal-sum)>0.01)return toast('O total da nota difere da soma dos itens. Confira os valores antes de lançar.');
 const button=$('#postPurchase');button.disabled=true;button.textContent='Gravando compra…';
 try{
  const {data:purchaseId,error}=await supabaseClient.rpc('register_purchase_with_stock',{p_household_id:activeHousehold,p_market_name:market,p_purchased_at:date,p_invoice_total:invoiceTotal,p_items:items});
  if(error)throw error;
  await loadCloudData();
  $('#purchaseFeedback').textContent=`Compra de ${money(invoiceTotal)} gravada integralmente no Supabase. ${items.length} produto(s) adicionados ao estoque. ID: ${purchaseId}`;
  $('#purchaseNote').value='';toast('Compra e movimentações gravadas na nuvem.');
 }catch(err){
  console.error('Falha transacional no registro da compra:',err);
  $('#purchaseFeedback').textContent='Compra não concluída. Nenhum lançamento parcial foi confirmado. Detalhe: '+(err.message||String(err));
  toast('Falha ao registrar compra. Consulte a mensagem na tela.');
 }finally{button.disabled=false;button.textContent='Conferir e lançar no estoque';}
};
$('#purchaseForm').onsubmit=e=>{e.preventDefault();toast('Dados da compra preparados. Adicione os itens e use “Conferir e lançar no estoque”.')};
$('#stockSearch').oninput=renderStock;$('#stockFilter').onchange=renderStock;$('#reportPeriod').onchange=render;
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
function matchProduct(item){
 // Associação automática conservadora: só aceita nome exato ou nome completo do catálogo
 // presente na descrição fiscal. Não usa confiança do OCR nem similaridade vaga.
 const clean=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9 ]/g,' ').replace(/\s+/g,' ').trim();
 const target=clean(item.description);if(!target)return null;
 const exact=db.products.find(p=>clean(p.name)===target);if(exact)return exact;
 const candidates=db.products.filter(p=>{const name=clean(p.name);return name.length>=4&&(` ${target} `).includes(` ${name} `);});
 // Se mais de um nome do catálogo aparecer na descrição, exigir escolha manual.
 return candidates.length===1?candidates[0]:null;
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
  pendingAiExtraction=normalized;$('#aiMerchant').value=normalized.merchant;$('#aiDate').value = /^\d{4}-\d{2}-\d{2}$/.test(normalized.date) ? normalized.date : today();$('#aiTotal').value=normalized.total.toFixed(2);renderAiItems(normalized.items);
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
 const active=aiReviewState.map((x,i)=>({...x,i})).filter(x=>!x.canceled);
 if(!active.length){$('#aiItemCard').innerHTML='<div class="ai-empty-state"><strong>Todos os itens foram cancelados.</strong><p>Nenhum produto será incluído na compra ou no estoque.</p></div>';$('#aiProgress').textContent='Nenhum item ativo';$('#aiProgressBar').style.width='100%';$('#applyAi').disabled=true;updateAiTotalCheck();return}
 let current=active.find(x=>!x.confirmed);if(!current)current=active[active.length-1];aiReviewIndex=current.i;const it=current;
 const opts=db.products.map(p=>`<option value="${p.id}" ${it.pid===p.id?'selected':''}>${esc(p.name)}${p.brand?' — '+esc(p.brand):''}</option>`).join('');
 $('#aiProgress').textContent=`Item ${active.findIndex(x=>x.i===it.i)+1} de ${active.length} · ${active.filter(x=>x.confirmed).length} confirmados`;
 $('#aiProgressBar').style.width=`${active.filter(x=>x.confirmed).length/active.length*100}%`;
 $('#aiItemCard').innerHTML=`<article class="ai-product-card ai-enter"><div class="ai-card-heading"><div><small>DESCRIÇÃO NA NOTA</small><h3>${esc(it.description||'Produto sem descrição')}</h3></div><span class="ai-status-tag ${it.edited?'edited':it.confirmed?'confirmed':'pending'}">${it.edited?'Editado':it.confirmed?'Confirmado':it.pid?'Aguardando confirmação':'Produto não identificado'}</span></div><p class="muted">${it.brand?'Marca identificada: '+esc(it.brand)+' · ':''}${it.confidence?`Confiança da leitura: ${(it.confidence*100).toFixed(0)}%`:'Confira os dados extraídos.'}</p><div class="ai-edit-grid"><label>Produto do catálogo<select id="stepProduct"><option value="">Selecione um produto existente…</option>${opts}</select></label><label>Quantidade<input id="stepCount" type="number" min="0.001" step="0.001" value="${it.count}"></label><label>Conteúdo por embalagem<input id="stepContent" type="number" min="0.001" step="0.001" value="${it.content}"></label><label>Unidade<select id="stepUnit">${['kg','g','L','ml','un'].map(u=>`<option ${it.unit===u?'selected':''}>${u}</option>`).join('')}</select></label><label>Preço unitário (R$)<input id="stepPrice" type="number" min="0" step="0.01" value="${Number(it.price||0).toFixed(2)}"></label><label>Valor total do item (R$)<input id="stepLine" type="number" min="0" step="0.01" value="${Number(it.line||0).toFixed(2)}"></label></div><div class="ai-new-product"><button type="button" class="text-btn" id="toggleNewProduct">＋ Cadastrar novo produto no catálogo</button><div id="newProductFields" hidden><div class="ai-edit-grid"><label>Nome do produto<input id="newProductName" value="${esc(it.description||'')}" maxlength="120"></label><label>Marca (opcional)<input id="newProductBrand" value="${esc(it.brand||'')}" maxlength="80"></label><label>Categoria<select id="newProductCategory"><option>Outros</option><option>Alimentos</option><option>Bebidas</option><option>Limpeza</option><option>Higiene</option><option>Pet</option></select></label><label>Unidade base<select id="newProductUnit"><option value="un">unidade</option><option value="kg">kg</option><option value="g">g</option><option value="L">L</option><option value="ml">ml</option></select></label></div><button type="button" class="primary" id="saveNewProduct">Salvar produto e associar</button><p class="muted">O produto será cadastrado na residência após sua confirmação neste botão. Não haverá entrada automática no estoque.</p></div></div><div class="ai-card-total">Valor deste item: <strong>${aiMoney(it.line)}</strong></div><div class="ai-card-actions"><button type="button" class="danger-outline" id="cancelStepItem">Cancelar item</button><button type="button" class="primary" id="confirmStepItem">${it.confirmed?'Confirmado ✓':'Confirmar item'}</button></div></article>`;
 const readFields=()=>{it.pid=$('#stepProduct').value;it.count=parseAiNumber($('#stepCount').value,0);it.content=parseAiNumber($('#stepContent').value,0);it.unit=$('#stepUnit').value;it.price=parseAiNumber($('#stepPrice').value,0);it.line=parseAiNumber($('#stepLine').value,0);};
 $('#stepProduct').addEventListener('change',()=>{readFields();it.edited=true;it.confirmed=false;updateAiTotalCheck()});
 ['stepCount','stepContent','stepUnit','stepPrice','stepLine'].forEach(id=>$('#'+id).addEventListener('change',()=>{readFields();it.edited=true;it.confirmed=false;updateAiTotalCheck()}));
 $('#toggleNewProduct').onclick=()=>{$('#newProductFields').hidden=!$('#newProductFields').hidden;};
 $('#saveNewProduct').onclick=async()=>{const name=$('#newProductName').value.trim();if(!name)return toast('Informe o nome do produto.');if(!cloudReady||!activeHousehold||!supabaseClient)return toast('Entre na residência antes de cadastrar um produto.');if(db.products.some(p=>p.name.toLowerCase()===name.toLowerCase()))return toast('Esse produto já existe no catálogo. Selecione-o na lista.');const unit=$('#newProductUnit').value;const productData={id:id(),name,brand:$('#newProductBrand').value.trim(),category:$('#newProductCategory').value,unit,pack_size:1,pack_unit:unit,min:0,barcode:''};const {error}=await supabaseClient.from('products').insert({id:productData.id,household_id:activeHousehold,name:productData.name,brand:productData.brand||null,category:productData.category,base_unit:unit,pack_size:1,pack_unit:unit,min_stock:0,barcode:null});if(error){console.error(error);return toast('Falha ao cadastrar produto: '+error.message)}db.products.push(productData);localStorage.setItem(KEY,JSON.stringify(db));it.pid=productData.id;it.edited=true;it.confirmed=false;render();renderAiStep();toast('Produto cadastrado e associado. Confirme o item para continuar.');};
 $('#cancelStepItem').onclick=(ev)=>{ev.preventDefault();ev.stopPropagation();it.canceled=true;it.confirmed=false;renderAiStep();toast('Item cancelado. Ele não será incluído na compra.');};
 $('#confirmStepItem').onclick=(ev)=>{ev.preventDefault();readFields();if(!it.pid)return toast('Associe o item a um produto existente ou cadastre um novo.');if(it.count<=0||it.content<=0||it.price<0||it.line<0)return toast('Revise quantidade e valores do item.');it.confirmed=true;renderAiStep();toast('Item confirmado.');};
 updateAiTotalCheck();
}
function renderAiItems(items){aiReviewState=items.map(it=>({...it,pid:matchProduct(it)?.id||'',confirmed:false,canceled:false,edited:false}));aiSummaryConfirmed=false;aiReviewIndex=0;$('#aiSummary').hidden=false;$('#aiItemReview').hidden=true;$('#aiSummaryCount').textContent=`A IA identificou ${items.length} itens. Confirme estabelecimento, data e total antes de revisar cada produto.`;$('#applyAi').disabled=true;}
$('#aiTotal').addEventListener('input',()=>{if(aiSummaryConfirmed)updateAiTotalCheck()});
$('#confirmAiSummary').onclick=()=>{if(!$('#aiMerchant').value.trim())return toast('Confirme o estabelecimento da compra.');if(!$('#aiDate').value)return toast('Confirme a data da compra.');if(parseAiNumber($('#aiTotal').value,0)<=0)return toast('Informe um total válido para a nota.');aiSummaryConfirmed=true;$('#aiSummary').hidden=true;$('#aiItemReview').hidden=false;renderAiStep()};
$('#discardAi').onclick=()=>{pendingAiExtraction=null;aiReviewState=[];$('#aiReviewPanel').hidden=true;$('#aiSummary').hidden=false;$('#aiItemReview').hidden=true;$('#aiItemCard').innerHTML='';$('#fileNames').textContent='';toast('Leitura descartada. Nenhuma compra foi registrada.')};
$('#applyAi').onclick=()=>{if(!pendingAiExtraction||!aiSummaryConfirmed)return;const active=aiReviewState.filter(x=>!x.canceled);if(!active.length||active.some(x=>!x.confirmed))return toast('Confirme ou cancele individualmente todos os itens.');const mapped=[];for(const it of active){if(!it.pid||it.count<=0||it.content<=0||it.price<0||it.line<0)return toast('Há item com dados inválidos.');mapped.push({pid:it.pid,count:it.count,content:it.content,unit:it.unit,price:it.price,line:it.line,description:it.description,edited:it.edited})}$('#market').value=$('#aiMerchant').value.trim();$('#purchaseDate').value=$('#aiDate').value||today();$('#invoiceTotal').value=num($('#aiTotal').value).toFixed(2);$('#purchaseItems').innerHTML='';for(const it of mapped){const tr=itemRow();tr.querySelector('.it-product').value=it.pid;tr.querySelector('.it-count').value=it.count;tr.querySelector('.it-pack').value=it.content;tr.querySelector('.it-unit').value=it.unit;tr.querySelector('.it-price').value=it.price.toFixed(2);tr.dataset.originalDescription=it.description+(it.edited?' [EDITADO NA REVISÃO]':'');$('#purchaseItems').append(tr)}$('#purchaseNote').value='Importado por IA; todos os itens foram revisados individualmente.';const sum=mapped.reduce((a,x)=>a+x.line,0),total=num($('#aiTotal').value),diff=Math.round((sum-total)*100)/100;$('#purchaseFeedback').textContent=`Revisão concluída: ${mapped.length} item(ns). Soma dos itens: ${money(sum)}; total da nota: ${money(total)}; diferença: ${money(Math.abs(diff))}. ${Math.abs(diff)<0.01?'Valores conferem.':'ATENÇÃO: os valores não conferem; revise antes de lançar.'}`;$('#aiReviewPanel').hidden=true;page('notas');$('#purchaseForm').scrollIntoView({behavior:'smooth',block:'center'});toast('Revisão concluída. A compra ainda não foi gravada.');pendingAiExtraction=null;};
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
async function loadCloudData(){if(!supabaseClient||!activeHousehold)return;cloudBusy=true;try{const [pr,pu,mv]=await Promise.all([supabaseClient.from('products').select('*').eq('household_id',activeHousehold),supabaseClient.from('purchases').select('*,purchase_items(*)').eq('household_id',activeHousehold).order('purchased_at',{ascending:false}),supabaseClient.from('stock_movements').select('*').eq('household_id',activeHousehold).order('moved_at',{ascending:false})]);for(const r of [pr,pu,mv])if(r.error)throw r.error;db.products=(pr.data||[]).map(x=>({id:x.id,name:x.name,brand:x.brand||'',category:x.category,unit:x.base_unit,pack_size:Number(x.pack_size),pack_unit:x.pack_unit,min:Number(x.min_stock),barcode:x.barcode||''}));db.purchases=(pu.data||[]).map(x=>({id:x.id,market:x.market_name,date:x.purchased_at,total:Number(x.invoice_total),items:(x.purchase_items||[]).map(i=>({product_id:i.product_id,quantity:Number(i.normalized_quantity),unit:i.base_unit,unit_price:Number(i.unit_price),total:Number(i.line_total)}))}));db.movements=(mv.data||[]).map(x=>({id:x.id,product_id:x.product_id,delta:Number(x.quantity_delta),type:x.movement_type,date:x.moved_at,note:x.note||'',price:Number(x.unit_cost||0),market:x.market_name||''}));localStorage.setItem(KEY,JSON.stringify(db));cloudReady=true;render();$('#householdFeedback').textContent+=' Dados sincronizados com o Supabase.';}catch(err){cloudReady=false;$('#householdFeedback').textContent='Residência encontrada, mas falhou a sincronização: '+err.message;console.error(err);}finally{cloudBusy=false;}}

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
