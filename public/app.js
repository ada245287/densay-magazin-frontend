const icons={heart:'<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z"/>',home:'<path d="m3 10 9-7 9 7v10H3Z"/><path d="M9 20v-7h6v7"/>',grid:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',bag:'<path d="M4 7h16l1 14H3Z"/><path d="M8 8V6a4 4 0 0 1 8 0v2"/>'};
const svg=name=>`<svg viewBox="0 0 24 24" aria-hidden="true">${icons[name]}</svg>`;
document.querySelectorAll('[data-icon]').forEach(e=>e.innerHTML=svg(e.dataset.icon));
import {loadCatalog} from './catalog-client.mjs';
import {loadHome,applyHome} from './home-content.mjs';
import {checkoutForm,showReceipt,shopApi} from './checkout.mjs';
import {accountUI} from './account.mjs';
import {indexProducts,searchProducts} from './search.mjs';
import {readView,viewPath,productLink} from './navigation.mjs';

const $ = selector => document.querySelector(selector);
const esc = value => String(value??'').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const readStorage = (store,key,fallback) => {
  try { return JSON.parse(store.getItem(key)) ?? fallback; } catch { return fallback; }
};
const writeStorage = (store,key,value) => {
  try { store.setItem(key,JSON.stringify(value)); } catch {}
};
const cartKey = 'densaulyq-cart-v2';
const guestFavoritesKey = 'densaulyq-favorites-v2';
let cart = Object.assign(Object.create(null),readStorage(localStorage,cartKey,{}));
let guestFavorites = new Set(readStorage(localStorage,guestFavoritesKey,[]));
let favorites = guestFavorites;
let addresses = [], customer = null;
let lang = readStorage(localStorage,'densaulyq-language','ru') === 'kk' ? 'kk' : 'ru';
let products = [], config = {}, checkoutEnabled = false, catalogState = 'loading', stockReportUpdatedAt = null;
let home, searchIndex=[], repeatOrders=[], repeatResult=[], cartNotice=[], deliveryChoice='';
let view = 'home', productId='', category = '', query = '', limit = 48, timer;
let checkoutDraft=null;
const initialView=readView(new URL(location.href));
view=initialView.view;
productId=initialView.id||'';
history.replaceState({...history.state,densaulyq:true,depth:history.state?.depth||0},'',location.href);
const tr = (ru,kk) => lang==='kk' ? kk : ru;
const money = minor => minor===null ? tr('Цена уточняется','Бағасы нақтыланады') : (minor/100).toLocaleString(lang==='kk'?'kk-KZ':'ru-KZ')+' ₸';
const itemName = p => tr(p.name,p.nameKk);
const itemCategory = p => tr(p.cat,p.catKk);
const selectable = p => p.canAdd || p.preview && p.priceMinor!==null && p.reportedAvailability!=='out_of_stock' && p.previewStockCount!==0;
const knownStock = p => p.preview ? p.previewStockCount : Math.floor(p.stockUnits/p.stepUnits);
const saleUnit = p => p.saleUnit?.[lang] || p.saleUnit?.ru || tr('шт.','дана');
const remaining = p => tr('Осталось','Қалды')+' '+knownStock(p)+' '+saleUnit(p);
function availabilityText(p) {
  if(knownStock(p)===0||p.reportedAvailability==='out_of_stock')return tr('Нет в наличии','Қолжетімді емес');
  if(Number.isInteger(knownStock(p)))return remaining(p);
  if(p.reportedAvailability==='in_stock')return tr('По отчёту: в наличии','Есеп бойынша: бар');
  return tr('Наличие уточняется','Қолжетімділігі нақтыланады');
}
const maxCount = p => Math.min(99,knownStock(p)??99);
const cartItems = () => products.filter(p=>cart[p.id]);
const cartTotal = () => cartItems().reduce((sum,p)=>sum+p.priceMinor*cart[p.id],0);
function saveCart() { writeStorage(localStorage,cartKey,cart); }
function notify(message) {
  const toast = $('#toast');
  toast.textContent = message;
  toast.classList.add('visible');
  clearTimeout(timer);
  timer = setTimeout(()=>toast.classList.remove('visible'),2600);
}
function setMenu(open,{restoreFocus=true}={}) {
  const drawer=$('#shop-menu');
  drawer.hidden=!open;
  $('#menu-scrim').hidden=!open;
  $('#menu-toggle').setAttribute('aria-expanded',String(open));
  document.body.classList.toggle('drawer-open',open);
  if(open)$('#menu-close').focus();
  else if(restoreFocus&&drawer.contains(document.activeElement))$('#menu-toggle').focus();
}
function snapshotCheckout() {
  const form=$('#checkout-form');
  if(!form)return;
  checkoutDraft=Object.fromEntries(['name','phone','address','comment','method','consent'].map(key=>[
    key,key==='consent'?form.elements[key].checked:form.elements[key].value
  ]));
}
function applyView(next,id='') {
  snapshotCheckout();
  view=next;productId=id;category='';query='';limit=48;$('#search').value='';
  setMenu(false);
  render();
  window.scrollTo({top:0});
}
function navigate(next,id='',{replace=false}={}) {
  const path=viewPath(next,id);
  if(location.pathname!==path)history[replace?'replaceState':'pushState']({densaulyq:true,depth:(history.state?.depth||0)+(replace?0:1)},'',path);
  applyView(next,id);
}
window.addEventListener('popstate',()=>{
  const route=readView(new URL(location.href));applyView(route.view,route.id);
});
$('#shop-back').onclick=()=>{
  if(history.state?.densaulyq&&history.state.depth>0)history.back();
  else navigate(view==='product'?'catalog':'home','',{replace:true});
};
$('#menu-scrim').onclick=()=>setMenu(false);
$('#menu-close').onclick=()=>setMenu(false);
function card(product) {
  const name = itemName(product), id = esc(product.id), count = cart[product.id]||0, chosen = favorites.has(product.id);
  const availability=availabilityText(product);
  const label = suffix=>esc(suffix+': '+name);
  const change = (delta,text,description,className='') => `<button class="${className}" data-change="${id}" data-delta="${delta}" aria-label="${label(description)}">${text}</button>`;
  const controls = count ? `<div class="stepper">${change(-1,'−',tr('Уменьшить количество','Санын азайту'))}<span>${count}</span>${change(1,'+',tr('Увеличить количество','Санын арттыру'))}</div>`
    : selectable(product) ? change(1,'+',tr('В корзину','Себетке'),'add') : '';
  return `<article class="product"><a class="product-image" href="${esc(productLink(product.id))}" data-product="${id}"><img src="${esc(product.photo)}" alt="${esc(name)}" loading="lazy"></a>
    <button class="favorite ${chosen?'chosen':''}" data-favorite="${id}" aria-label="${label(chosen?tr('Убрать из избранного','Таңдаулыдан алу'):tr('В избранное','Таңдаулыға'))}" aria-pressed="${chosen}">${svg('heart')}</button>
    <div class="product-body"><h3><a href="${esc(productLink(product.id))}" data-product="${id}">${esc(name)}</a></h3><span class="unit">${esc(tr(product.unit,product.unitKk))}</span>
    <div class="buy-row"><div class="price">${money(product.priceMinor)}<small class="snapshot">${availability}</small></div>${controls||(!product.preview?`<span class="unit">${tr('Недоступно','Қолжетімсіз')}</span>`:'')}</div></div></article>`;
}
function deliveryProgress(subtotal,threshold){
  const difference=Math.max(0,threshold-subtotal);
  return difference>0?tr('До бесплатной доставки осталось ','Тегін жеткізуге дейін ')+money(difference):tr('Доставка бесплатная','Жеткізу тегін');
}
function updateDelivery() {
  const form=$('#checkout-form'), previewMethod=$('#preview-method');
  const method=form?.elements.method||previewMethod;
  if(!method)return;
  deliveryChoice=method.value;
  const delivery=method.value==='delivery';
  const subtotal=cartTotal(),threshold=config.freeDeliveryThresholdMinor??2000000;
  if(form){
    $('#delivery-fields').hidden=!delivery;
    form.elements.address.required=delivery;
    form.elements.address.disabled=!delivery;
    const fee=!delivery||subtotal>=threshold?0:config.deliveryFeeMinor;
    $('#delivery-estimate').textContent=delivery
      ? (fee==null?tr('Стоимость доставки уточнит продавец.','Жеткізу құнын сатушы нақтылайды.')
        :tr('Итого с доставкой','Жеткізуді қосқанда')+' — '+money(subtotal+fee))
      : tr('Итого','Барлығы')+' — '+money(subtotal);
  }
  const progress=$('#delivery-progress');
  progress.hidden=!delivery;
  progress.textContent=delivery?deliveryProgress(subtotal,threshold):'';
}
function renderProduct() {
  const section=$('#product-detail');
  if(view!=='product')return;
  const p=products.find(product=>product.id===productId);
  if(!p){
    section.innerHTML='<p>'+ (catalogState==='loading'?tr('Загружаем товар…','Тауар жүктелуде…'):tr('Товар недоступен.','Тауар қолжетімсіз.'))+
      '</p><button data-view="catalog" class="secondary-action">'+tr('Открыть каталог','Каталогты ашу')+'</button>';
    return;
  }
  const photos=p.photos?.length?p.photos:[p.photo];
  const related=products.filter(other=>other.id!==p.id&&other.cat===p.cat).slice(0,6);
  const metadata=[
    [tr('Описание','Сипаттама'),p.description],[tr('Состав','Құрамы'),p.ingredients],
    [tr('Аллергены','Аллергендер'),p.allergens],[tr('Условия хранения','Сақтау шарттары'),p.storage]
  ].map(([label,value])=>[label,typeof value==='string'?value:value?.[lang]||value?.ru])
    .filter(([,value])=>typeof value==='string'&&value.trim())
    .map(([label,value])=>`<section><h2>${label}</h2><p>${esc(value)}</p></section>`).join('');
  section.innerHTML=`<div class="detail-layout"><div class="detail-photos">
    <img id="detail-image" src="${esc(photos[0])}" alt="${esc(itemName(p))}">
    ${photos.length>1?`<div class="detail-thumbs">${photos.map(src=>`<button type="button" data-photo="${esc(src)}" aria-label="${tr('Показать фото','Фотосуретті көрсету')}"><img src="${esc(src)}" alt=""></button>`).join('')}</div>`:''}
    </div><div class="detail-information"><h1>${esc(itemName(p))}</h1><p>${esc(tr(p.unit,p.unitKk))}</p><strong class="detail-price">${money(p.priceMinor)}</strong>
    <p class="detail-stock">${availabilityText(p)}</p>
    ${selectable(p)?`<form id="product-quantity"><label>${tr('Количество','Саны')}<input name="count" type="number" inputmode="numeric" min="1" value="1" required></label>
        <button class="primary" type="submit">${tr('В корзину','Себетке')}</button></form><p id="product-message" role="status"></p>`:''}
    ${metadata}</div></div>
    ${related.length?`<h2>${tr('Похожие товары','Ұқсас тауарлар')}</h2><div class="products">${related.map(card).join('')}</div>`:''}`;
}
function renderRepeat(){
  const section=$('#repeat-orders');
  if(view!=='home')return;
  const heading=tr('Повторить заказ','Тапсырысты қайталау');
  section.innerHTML=`<h2>${heading}</h2>`+(customer
    ? repeatOrders.length
      ? `<div class="repeat-list">${repeatOrders.slice(0,4).map((order,i)=>`<article><b>№${esc(order.number)}</b><p>${order.items.slice(0,4).map(item=>esc(item.name[lang]||item.name.ru)).join(', ')}</p><button class="secondary-action" data-repeat-home="${i}">${heading}</button></article>`).join('')}</div>`
      : '<p>'+tr('У вас пока нет заказов.','Тапсырыстарыңыз әлі жоқ.')+'</p>'
    : '<p>'+tr('Войдите, чтобы выбрать прошлый заказ. Ваша корзина сохранится.','Алдыңғы тапсырысты таңдау үшін кіріңіз. Себетіңіз сақталады.')+'</p><button data-view="login" class="secondary-action">'+tr('Войти','Кіру')+'</button>');
}
function render() {
  const isCart = view==='cart', detail=view==='product', login=view==='login';
  snapshotCheckout();
  $('#product-detail').hidden=!detail;
  $('#sign-in-page').hidden=!login;
  $('#repeat-orders').hidden=view!=='home';
  $('.catalog').hidden=detail||login;
  $('#about').hidden=detail||login;
  renderProduct();renderRepeat();
  $('.intro').hidden = view!=='home';
  $('#banner').hidden = view!=='home';
  $('.search-wrap').hidden = isCart||detail||login;
  $('#filters').hidden = isCart||view==='favorites';
  const titles = {home:tr('Выбирайте к столу','Дастарқанға таңдаңыз'),catalog:tr('Каталог продуктов','Өнімдер каталогы'),
    favorites:tr('Ваше избранное','Таңдаулыларыңыз'),cart:tr('Ваша корзина','Себетіңіз')};
  $('#view-title').textContent = titles[view];
  $('#section-label').hidden = true;
  const list = isCart ? cartItems() : searchProducts(searchIndex,query).filter(p=>(view!=='favorites'||favorites.has(p.id))&&(!category||category===itemCategory(p)));
  $('#filters').innerHTML = ['',...new Set(products.map(itemCategory))].map(c=>
    `<button data-category="${esc(c)}" class="${c===category?'selected':''}" aria-pressed="${c===category}">${esc(c||tr('Все','Барлығы'))}</button>`).join('');
  if (catalogState !== 'ready') {
    const message = catalogState==='loading'?tr('Загружаем каталог…','Каталог жүктелуде…'):tr('Не удалось загрузить каталог','Каталог жүктелмеді');
    $('#products').innerHTML = `<div class="empty"><b>${message}</b>${catalogState==='loading'?'':`<button class="primary" id="retry-catalog">${tr('Обновить каталог','Каталогты жаңарту')}</button>`}</div>`;
  } else {
    const empty = isCart?tr('Корзина пуста','Себет бос'):view==='favorites'?tr('Избранное пока пусто','Таңдаулылар бос'):tr('Товары не найдены','Тауар табылмады');
    $('#products').innerHTML = list.length ? list.slice(0,limit).map(card).join('') : `<div class="empty"><b>${empty}</b><button class="primary" data-reset>${tr('Открыть каталог','Каталогты ашу')}</button></div>`;
    if (list.length>limit) $('#products').insertAdjacentHTML('beforeend',`<button class="primary show-more" id="show-more">${tr('Показать ещё','Тағы көрсету')}</button>`);
  }
  const count = cartItems().reduce((sum,p)=>sum+cart[p.id],0);
  const showShortcut = count>0&&!isCart;
  $('#cart-shortcut').hidden = !showShortcut;
  document.body.classList.toggle('has-cart-shortcut',showShortcut);
  $('#shortcut-count').textContent = count;
  $('#shortcut-total').textContent = money(cartTotal());
  $('#cart-count').textContent = count||'';
  $('#top-count').textContent = count;
  $('#fav-count').textContent = favorites.size||'';
  document.querySelectorAll('.bottom-nav button').forEach(b=>{
    b.classList.toggle('active',b.dataset.view===view);
    b.setAttribute('aria-current',b.dataset.view===view?'page':'false');
  });
  const fresh = checkoutEnabled && cartItems().every(p=>p.canAdd);
  const notices=isCart&&(cartNotice.length||repeatResult.length)?`<ul class="cart-notices" aria-live="polite">${[...repeatResult,...cartNotice].map(line=>`<li>${esc(line)}</li>`).join('')}</ul>`:'';
  $('#cart-summary').innerHTML = notices + (isCart&&count ? `<div class="total"><span>${tr('Сумма товаров','Тауарлар сомасы')}</span><strong>${money(cartTotal())}</strong></div>
    <div class="bonus-action"><button id="use-bonuses" class="secondary-action">${tr('Использовать бонусы','Бонустарды пайдалану')}</button>
    <p id="bonus-note">${tr('Списание бонусов пока недоступно. Можно оформить обычный заказ.','Бонустарды жұмсау әзірге қолжетімсіз. Тапсырысты әдеттегідей рәсімдеуге болады.')}</p></div>
    ${fresh?checkoutForm({config,lang,tr,escape:esc,addresses}):`<label class="preview-method">${tr('Способ получения','Алу тәсілі')}<select id="preview-method"><option value="delivery">${tr('Доставка','Жеткізу')}</option><option value="pickup">${tr('Самовывоз','Алып кету')}</option></select></label><p id="delivery-progress" class="delivery-progress"></p><p>${tr('Оформление пока недоступно. Выбранные товары останутся в корзине.','Рәсімдеу әзірге қолжетімсіз. Таңдалған тауарлар себетте қалады.')}</p>`}` : '');
  const form=$('#checkout-form');
  if(form&&checkoutDraft)for(const [key,value] of Object.entries(checkoutDraft)){
    if(key==='consent')form.elements[key].checked=value;
    else if(key!=='method')form.elements[key].value=value;
  }
  const method=form?.elements.method||$('#preview-method');
  if(method&&[...method.options].some(option=>option.value===deliveryChoice))method.value=deliveryChoice;
  updateDelivery();
}
function translatePage() {
  document.documentElement.lang = lang;
  document.querySelectorAll('[data-language]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.language===lang)));
  $('#shop-back').setAttribute('aria-label',tr('Назад','Артқа'));
  $('#menu-close').setAttribute('aria-label',tr('Закрыть меню','Мәзірді жабу'));
  const labels = {home:tr('Главная','Басты бет'),catalog:tr('Каталог','Каталог'),favorites:tr('Избранное','Таңдаулылар'),cart:tr('Корзина','Себет')};
  document.querySelectorAll('#shop-menu [data-view]').forEach(b=>b.textContent=labels[b.dataset.view]);
  document.querySelectorAll('.bottom-nav [data-view]').forEach(b=>{b.lastElementChild.firstChild.nodeValue=labels[b.dataset.view]+' ';});
  $('.desktop-cart').firstChild.nodeValue = labels.cart+' ';
  $('#account-open').textContent = customer ? tr('Личный кабинет','Жеке кабинет') : tr('Войти','Кіру');
  $('#search').placeholder = tr('Найти что-нибудь вкусное','Дәмді өнім іздеу');
  $('#search').setAttribute('aria-label',tr('Поиск товаров','Тауар іздеу'));
  $('#cart-shortcut').children[1].textContent = tr('Перейти в корзину','Себетке өту');
  $('.delivery small').textContent = tr('ДОСТАВКА ПРОДУКТОВ','АЗЫҚ-ТҮЛІК ЖЕТКІЗУ');
  $('.delivery b').textContent = tr('Астана · доставка и самовывоз','Астана · жеткізу және алып кету');
  $('.intro .eyebrow').textContent = tr('ДЛЯ БОЛЬШИХ И МАЛЕНЬКИХ.','ҮЛКЕНДЕРГЕ ДЕ, КІШІЛЕРГЕ ДЕ.');
  $('.search-wrap kbd').textContent = tr('ПОИСК','ІЗДЕУ');
  const about = $('#about');
  about.children[0].querySelector('.eyebrow').textContent = tr('ЗНАКОМИМСЯ БЛИЖЕ','ТАНЫС БОЛЫҢЫЗ');
  about.children[0].querySelector('h2').textContent = tr('О Densaulyq','Densaulyq туралы');
  about.children[0].querySelector('p:last-child').textContent = tr('Densaulyq производит полуфабрикаты для всей семьи. В нашем интернет-магазине можно выбрать продукцию собственного производства и другие продукты из ассортимента магазина.','Densaulyq бүкіл отбасыға арналған жартылай дайын өнімдер шығарады. Интернет-дүкеннен өзіміз өндірген және дүкен ассортиментіндегі басқа да өнімдерді таңдауға болады.');
  const contact = about.children[1];
  contact.querySelector('.eyebrow').textContent = tr('МЫ РЯДОМ','БІЗ ЖАҚЫНБЫЗ');
  contact.querySelector('h2').textContent = tr('Доставка и самовывоз','Жеткізу және алып кету');
  contact.querySelector('h2+p').textContent = tr('Астана · ул. Ә. Бөкейхан, 25В. Самовывоз по согласованию с продавцом.','Астана · Ә. Бөкейхан көшесі, 25В. Алып кету үшін сатушымен келісіңіз.');
  contact.querySelector('h2+p+p').textContent = tr('Доставка по городу бесплатна при заказе от 20 000 ₸. Зону и время уточняет продавец.','Қала ішінде 20 000 ₸ бастап жеткізу тегін. Аймақ пен уақытты сатушы нақтылайды.');
  $('footer p').textContent = tr('Продукты для всей семьи. Астана.','Бүкіл отбасыға арналған өнімдер. Астана.');
  for (const [id,page,ru,kk] of [['footer-privacy','privacy','Конфиденциальность','Құпиялылық'],['footer-consent','consent','Согласие на обработку данных','Деректерді өңдеуге келісім']]) {
    const link=$('#'+id);link.textContent=tr(ru,kk);link.href=`/${page}.html?lang=${lang}`;
  }
  $('.preview-note').hidden = checkoutEnabled;
  $('.preview-note').textContent = tr('Каталог и цены доступны. Приём заказов пока отключён.','Каталог пен бағалар қолжетімді. Тапсырыс қабылдау әзірге өшірулі.');
  const reportLine = $('#stock-report-date');
  reportLine.hidden = !stockReportUpdatedAt;
  if (stockReportUpdatedAt) {
    const time = reportLine.querySelector('time');
    time.dateTime = new Date(stockReportUpdatedAt).toISOString();
    time.textContent = new Intl.DateTimeFormat(tr('ru-KZ','kk-KZ'),{dateStyle:'short',timeStyle:'short',timeZone:'Asia/Almaty'}).format(stockReportUpdatedAt);
    reportLine.firstChild.nodeValue = tr('Отчёт об остатках загружен ','Қалдық есебі жүктелген уақыт ');
  }
  $('#continue').textContent = tr('Продолжить покупки','Сатып алуды жалғастыру');
  if (home) applyHome(home.home,home.origin,lang);
}
async function refreshCatalog() {
  catalogState='loading';
  render();
  try {
    const data=await loadCatalog();
    products=data.products;
    searchIndex=indexProducts(products);
    config=data.checkout;
    checkoutEnabled=data.checkoutEnabled;
    stockReportUpdatedAt=data.stockReportUpdatedAt;
    catalogState='ready';
    const current = new Map(products.filter(selectable).map(p=>[p.id,p]));
    for (const [id,count] of Object.entries(cart)) {
      const product=current.get(id);
      if (!product||!Number.isInteger(count)||count<1) {
        if(products.some(p=>p.id===id))cartNotice.push(itemName(products.find(p=>p.id===id))+' — '+tr('теперь недоступен','енді қолжетімсіз'));
        delete cart[id];
      } else {
        cart[id] = Math.min(count,maxCount(product));
        if(cart[id]<count)cartNotice.push(itemName(product)+' — '+remaining(product));
      }
    }
    saveCart();
  } catch { catalogState='error'; }
  translatePage();
  render();
}
let loginReturn=null;
async function repeatOrder(items) {
  repeatResult=[];
  await refreshCatalog();
  if(catalogState!=='ready'){notify(tr('Не удалось сверить наличие.','Қолжетімділікті тексеру мүмкін болмады.'));return;}
  for(const item of items) {
    const p=products.find(product=>product.id===item.id);
    const label=p?itemName(p):item.name[lang]||item.name.ru;
    if(!p?.canAdd&&!(p?.preview&&Number.isInteger(p.previewStockCount)&&selectable(p))){
      repeatResult.push(label+' — '+(p?availabilityText(p):tr('товар недоступен','тауар қолжетімсіз')));
      continue;
    }
    const requested=Math.floor(item.units/(item.stepUnits||1)), previous=cart[p.id]||0;
    const count=Math.min(maxCount(p),previous+requested);
    if(count>0)cart[p.id]=count;
    if(count-previous<requested)repeatResult.push(label+' — '+remaining(p));
    if(p.priceMinor!==item.priceMinor)repeatResult.push(label+' — '+tr('цена изменилась','бағасы өзгерді')+': '+money(item.priceMinor)+' → '+money(p.priceMinor));
  }
  saveCart();navigate('cart');notify(tr('Проверьте товары в корзине.','Себеттегі тауарларды тексеріңіз.'));
}
const account=accountUI({
  dialog:$('#account-dialog'),loginPage:$('#sign-in-page'),tr,language:()=>lang,escape:esc,
  onSession(user){
    customer=user; repeatOrders=[]; translatePage();render();
    if(user)shopApi('customer/orders').then(result=>{if(customer===user){repeatOrders=result.orders;renderRepeat();}}).catch(()=>{});
  },
  onFavorites(ids){if(ids===null){navigate('favorites');return;} favorites=customer?new Set(ids):guestFavorites;render();},
  onAddresses(rows){addresses=rows;render();},
  onReturn(){
    const target=loginReturn||(Object.keys(cart).length?{view:'cart'}:{view:'home'});
    loginReturn=null;navigate(target.view,target.id,{replace:true});account.open(false);
  },
  onRepeat:repeatOrder
});
function openLogin(){
  if(customer){account.open(false);return;}
  if(view!=='login')loginReturn={view,id:productId};
  navigate('login');
  account.showLogin();
}
function addProduct(product,delta){
  if(!product)return;
  const wanted=(cart[product.id]||0)+delta;
  if(delta>0&&!selectable(product))return;
  const count=Math.min(maxCount(product),Math.max(0,wanted));
  if(count)cart[product.id]=count;else delete cart[product.id];
  const clipped=count<wanted;
  saveCart();render();
  if(delta>0){
    const message=clipped?tr('Доступно не больше ','Ең көп қолжетімді саны ')+maxCount(product)+' '+saleUnit(product):tr('Добавлено в корзину','Себетке қосылды');
    notify(message);
    const status=$('#product-message');if(status)status.textContent=message;
  }
}
let submitting = false;
async function submitOrder(form) {
  if (submitting || !checkoutEnabled) return;
  submitting = true;
  const button = form.querySelector('[type=submit]');
  button.disabled = true;
  const f=form.elements;
  const cartIdentity = JSON.stringify(cartItems().map(p=>[p.id,cart[p.id]]).sort());
  let attempt=readStorage(sessionStorage,'densaulyq-checkout-attempt',null);
  if (!attempt || attempt.cartIdentity!==cartIdentity) {
    attempt={ key:crypto.randomUUID(),cartIdentity };
    writeStorage(sessionStorage,'densaulyq-checkout-attempt',attempt);
  }
  try {
    const input = { requestKey:attempt.key,language:lang,consent:f.consent.checked,consentVersion:config.consentVersion,
      method:f.method.value,customer:{name:f.name.value.trim(),phone:f.phone.value.trim(),address:f.method.value==='delivery'?f.address.value.trim():null,comment:f.comment.value.trim()},
      items:cartItems().map(p=>({id:p.id,units:p.stepUnits*cart[p.id],expectedPriceMinor:p.priceMinor})) };
    let order;
    try { order=await shopApi('orders','POST',input); }
    catch (error) {
      if(error.message!=='REQUEST_KEY_REUSED')throw error;
      order=await shopApi('orders/receipt','POST',{requestKey:attempt.key});
    }
    writeStorage(sessionStorage,'densaulyq-checkout-attempt',null);
    cart=Object.create(null);saveCart();render();checkoutDraft=null;repeatResult=[];cartNotice=[];
    showReceipt({order,key:attempt.key,config,dialog:$('#checkout'),tr,money});
  } catch (error) {
    const messages = {PRICE_CHANGED:['Цена изменилась. Обновите каталог.','Баға өзгерді. Каталогты жаңартыңыз.'],
      QUANTITY_UNAVAILABLE:['Выбранное количество недоступно. Обновите каталог.','Таңдалған сан қолжетімсіз. Каталогты жаңартыңыз.'],
      INVALID_CUSTOMER:['Проверьте имя и телефон.','Аты-жөніңіз бен телефонды тексеріңіз.'],
      CONSENT_REQUIRED:['Подтвердите согласие с актуальной редакцией документов.','Құжаттардың қолданыстағы нұсқасымен келісіңіз.'],
      DELIVERY_UNCONFIRMED:['Проверьте адрес доставки.','Жеткізу мекенжайын тексеріңіз.']};
    const alert=$('#checkout-error');
    if(alert){
      const available=error.details?.availableCount;
      alert.textContent=error.message==='QUANTITY_UNAVAILABLE'&&Number.isInteger(available)
        ? tr('Остаток изменился. Сейчас доступно: ','Қалдық өзгерді. Қазір қолжетімді: ')+available+'.'
        : tr(...(messages[error.message]||['Не удалось получить подтверждение. Повторите отправку из этой корзины.','Растау алынбады. Осы себеттен қайта жіберіңіз.']));
      if(['QUANTITY_UNAVAILABLE','PRICE_CHANGED','STALE_CATALOG'].includes(error.message)){
        const refresh=document.createElement('button');refresh.type='button';refresh.className='secondary-action';
        refresh.textContent=tr('Обновить корзину','Себетті жаңарту');
        refresh.onclick=()=>{writeStorage(sessionStorage,'densaulyq-checkout-attempt',null);void refreshCatalog();};
        alert.append(' ',refresh);
      }
    }
  } finally { submitting=false;button.disabled=false; }
}
document.addEventListener('submit',e=>{
  if(e.target.id==='checkout-form'){e.preventDefault();void submitOrder(e.target);}
  if(e.target.id==='product-quantity'){
    e.preventDefault();
    const count=Number(e.target.elements.count.value);
    if(Number.isSafeInteger(count)&&count>0)addProduct(products.find(p=>p.id===productId),count);
  }
});
document.addEventListener('change',e=>{if(e.target.name==='method'||e.target.id==='preview-method')updateDelivery();});
document.addEventListener('click',async e=>{
  const link=e.target.closest('a[data-product]');
  if(link&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!e.shiftKey){e.preventDefault();navigate('product',link.dataset.product);return;}
  const button=e.target.closest('button');
  if(!button)return;
  if(button.dataset.language){
    lang=button.dataset.language;writeStorage(localStorage,'densaulyq-language',lang);
    if(view==='login')account.showLogin();translatePage();render();return;
  }
  if(button.dataset.photo){$('#detail-image').src=button.dataset.photo;return;}
  if(button.dataset.repeatHome!==undefined){const order=repeatOrders[Number(button.dataset.repeatHome)];if(order)await repeatOrder(order.items);return;}
  if(button.dataset.view==='login'){openLogin();return;}
  if(button.id==='menu-toggle'){setMenu($('#shop-menu').hidden);return;}
  if(button.id==='account-open'||button.id==='use-bonuses'){
    setMenu(false);
    if(button.id==='use-bonuses'&&customer)notify(tr('Списание бонусов пока недоступно.','Бонустарды жұмсау әзірге қолжетімсіз.'));
    else openLogin();
    return;
  }
  if(button.id==='close-account')$('#account-dialog').close();
  if(button.id==='close-dialog'||button.id==='continue')$('#checkout').close();
  if(button.id==='continue'||button.id==='promo'||button.hasAttribute('data-reset'))navigate('catalog');
  if(button.dataset.view)navigate(button.dataset.view);
  if(button.hasAttribute('data-category')){category=button.dataset.category;limit=48;render();}
  if(button.id==='show-more'){limit+=48;render();}
  if(button.id==='retry-catalog')void refreshCatalog();
  if(button.dataset.change&&!submitting)addProduct(products.find(p=>p.id===button.dataset.change),Number(button.dataset.delta));
  if(button.dataset.favorite){
    const id=button.dataset.favorite, selected=!favorites.has(id);
    button.disabled=true;
    try{
      await account.favorite(id,selected);
      if(selected)favorites.add(id);else favorites.delete(id);
      if(!customer)writeStorage(localStorage,guestFavoritesKey,[...favorites]);
      render();
    }catch{notify(tr('Не удалось сохранить избранное.','Таңдаулыны сақтау мүмкін болмады.'));button.disabled=false;}
  }
});
$('#search').addEventListener('input',e=>{
  query=e.target.value.trim();limit=48;
  if(view==='home'){view='catalog';history.pushState({densaulyq:true,depth:(history.state?.depth||0)+1},'','/catalog');}
  render();
});
document.querySelectorAll('a.logo').forEach(a=>a.onclick=e=>{e.preventDefault();navigate('home');});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('#shop-menu').hidden)setMenu(false);});
loadHome().then(data=>{home=data;translatePage();}).catch(()=>{});
void refreshCatalog();
void account.init().then(()=>{if(view==='login')account.showLogin();});
