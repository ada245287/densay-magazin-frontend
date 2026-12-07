const icons={heart:'<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z"/>',home:'<path d="m3 10 9-7 9 7v10H3Z"/><path d="M9 20v-7h6v7"/>',grid:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',bag:'<path d="M4 7h16l1 14H3Z"/><path d="M8 8V6a4 4 0 0 1 8 0v2"/>'};
const svg=name=>`<svg viewBox="0 0 24 24" aria-hidden="true">${icons[name]}</svg>`;
document.querySelectorAll('[data-icon]').forEach(e=>e.innerHTML=svg(e.dataset.icon));
import {loadCatalog,getConfig} from './catalog-client.mjs';
import {loadHome,applyHome} from './home-content.mjs';
import {checkoutForm,showReceipt,shopApi} from './checkout.mjs';
import {accountUI} from './account.mjs';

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
let home, view = 'home', category = '', query = '', limit = 48, timer;
const tr = (ru,kk) => lang==='kk' ? kk : ru;
const money = minor => minor===null ? tr('Цена уточняется','Бағасы нақтыланады') : (minor/100).toLocaleString(lang==='kk'?'kk-KZ':'ru-KZ')+' ₸';
const itemName = p => tr(p.name,p.nameKk);
const itemCategory = p => tr(p.cat,p.catKk);
const selectable = p => p.canAdd || p.preview && p.priceMinor!==null && p.reportedAvailability!=='out_of_stock';
const maxCount = p => p.preview ? 99 : Math.min(99,Math.floor(p.stockUnits/p.stepUnits));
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
function setMenu(open) {
  $('#shop-menu').hidden = !open;
  $('#menu-toggle').setAttribute('aria-expanded',String(open));
}
function navigate(next) {
  view = next;
  category = '';
  query = '';
  limit = 48;
  $('#search').value = '';
  setMenu(false);
  render();
  window.scrollTo({top:0});
}
function card(product) {
  const name = itemName(product), id = esc(product.id), count = cart[product.id]||0, chosen = favorites.has(product.id);
  const availability = {
    in_stock:tr('По отчёту: в наличии','Есеп бойынша: бар'),
    out_of_stock:tr('По отчёту: нет в наличии','Есеп бойынша: жоқ')
  }[product.reportedAvailability] || tr('Наличие уточняется','Қолжетімділігі нақтыланады');
  const label = suffix=>esc(suffix+': '+name);
  const change = (delta,text,description,className='') => `<button class="${className}" data-change="${id}" data-delta="${delta}" aria-label="${label(description)}" ${delta>0&&count>=maxCount(product)?'disabled':''}>${text}</button>`;
  const controls = count ? `<div class="stepper">${change(-1,'−',tr('Уменьшить количество','Санын азайту'))}<span>${count}</span>${change(1,'+',tr('Увеличить количество','Санын арттыру'))}</div>`
    : selectable(product) ? change(1,'+',tr('В корзину','Себетке'),'add') : '';
  return `<article class="product"><div class="product-image"><img src="${esc(product.photo)}" alt="${esc(name)}" loading="lazy"></div>
    <button class="favorite ${chosen?'chosen':''}" data-favorite="${id}" aria-label="${label(chosen?tr('Убрать из избранного','Таңдаулыдан алу'):tr('В избранное','Таңдаулыға'))}" aria-pressed="${chosen}">${svg('heart')}</button>
    <div class="product-body"><h3>${esc(name)}</h3><span class="unit">${esc(tr(product.unit,product.unitKk))}</span>
    <div class="buy-row"><div class="price">${money(product.priceMinor)}${product.preview?'<small class="snapshot">'+availability+'</small>':''}</div>${controls||(!product.preview?`<span class="unit">${tr('Недоступно','Қолжетімсіз')}</span>`:'')}</div></div></article>`;
}
function updateDelivery() {
  const form = $('#checkout-form');
  if (!form) return;
  const delivery = form.elements.method.value==='delivery';
  $('#delivery-fields').hidden = !delivery;
  form.elements.address.required = delivery;
  form.elements.address.disabled = !delivery;
  const subtotal = cartTotal();
  const threshold = config.freeDeliveryThresholdMinor ?? 2000000;
  const fee = !delivery||subtotal>=threshold ? 0 : config.deliveryFeeMinor;
  $('#delivery-estimate').textContent = delivery
    ? `${tr('Бесплатная доставка от','Тегін жеткізу') } ${money(threshold)}. ${fee==null?tr('Стоимость доставки уточнит продавец.','Жеткізу құнын сатушы нақтылайды.'):`${tr('Доставка','Жеткізу')} — ${money(fee)}. ${tr('Итого','Барлығы')} — ${money(subtotal+fee)}.`}`
    : `${tr('Самовывоз бесплатно. Итого','Алып кету тегін. Барлығы')} — ${money(subtotal)}.`;
}
function render() {
  const isCart = view==='cart';
  $('.intro').hidden = view!=='home';
  $('#banner').hidden = view!=='home';
  $('.search-wrap').hidden = isCart;
  $('#filters').hidden = isCart||view==='favorites';
  const titles = {home:tr('Выбирайте к столу','Дастарқанға таңдаңыз'),catalog:tr('Каталог продуктов','Өнімдер каталогы'),
    favorites:tr('Ваше избранное','Таңдаулыларыңыз'),cart:tr('Ваша корзина','Себетіңіз')};
  $('#view-title').textContent = titles[view];
  $('#section-label').hidden = true;
  const list = isCart ? cartItems() : products.filter(p=>(view!=='favorites'||favorites.has(p.id))&&
    (!category||category===itemCategory(p))&&[p.name,p.nameKk].some(name=>name.toLowerCase().includes(query)));
  $('#result-count').textContent = `${list.length} ${tr('из','/')} ${products.length}`;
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
  $('#cart-summary').innerHTML = isCart&&count ? `<div class="total"><span>${tr('Сумма товаров','Тауарлар сомасы')}</span><strong>${money(cartTotal())}</strong></div>
    <div class="bonus-action"><button id="use-bonuses" class="secondary-action">${tr('Использовать бонусы','Бонустарды пайдалану')}</button>
    <p id="bonus-note">${tr('Списание бонусов пока недоступно. Можно оформить обычный заказ.','Бонустарды жұмсау әзірге қолжетімсіз. Тапсырысты әдеттегідей рәсімдеуге болады.')}</p></div>
    ${fresh?checkoutForm({config,lang,tr,escape:esc,addresses}):`<p>${tr('Оформление пока недоступно. Выбранные товары останутся в корзине.','Рәсімдеу әзірге қолжетімсіз. Таңдалған тауарлар себетте қалады.')}</p>`}` : '';
  updateDelivery();
}
function translatePage() {
  document.documentElement.lang = lang;
  $('#language-switch').textContent = tr('Қазақша','Русский');
  const labels = {home:tr('Главная','Басты бет'),catalog:tr('Каталог','Каталог'),favorites:tr('Избранное','Таңдаулылар'),cart:tr('Корзина','Себет')};
  document.querySelectorAll('#shop-menu [data-view]').forEach(b=>b.textContent=labels[b.dataset.view]);
  document.querySelectorAll('.bottom-nav [data-view]').forEach(b=>{b.lastElementChild.firstChild.nodeValue=labels[b.dataset.view]+' ';});
  $('.desktop-cart').firstChild.nodeValue = labels.cart+' ';
  $('#account-open').textContent = customer ? tr('Личный кабинет','Жеке кабинет') : tr('Войти','Кіру');
  $('#staff-login').textContent = tr('Вход для сотрудников','Қызметкерлерге кіру');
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
    config=data.checkout;
    checkoutEnabled=data.checkoutEnabled;
    stockReportUpdatedAt=data.stockReportUpdatedAt;
    catalogState='ready';
    const current = new Map(products.filter(selectable).map(p=>[p.id,p]));
    for (const [id,count] of Object.entries(cart)) {
      if (!current.has(id)||!Number.isInteger(count)||count<1) delete cart[id];
      else cart[id] = Math.min(count,maxCount(current.get(id)));
    }
    saveCart();
  } catch { catalogState='error'; }
  translatePage();
  render();
}
const account = accountUI({
  dialog:$('#account-dialog'),tr,language:()=>lang,escape:esc,
  onSession(user){ customer=user; translatePage(); },
  onFavorites(ids){ if(ids===null){navigate('favorites');return;} favorites=customer?new Set(ids):guestFavorites;render(); },
  onAddresses(rows){ addresses=rows;render(); },
  onReturn(){ if(Object.keys(cart).length)navigate('cart'); },
  async onRepeat(items){
    await refreshCatalog();
    if(catalogState!=='ready'){notify(tr('Не удалось сверить наличие.','Қолжетімділікті тексеру мүмкін болмады.'));return;}
    let changed=0;
    for (const item of items) {
      const product=products.find(p=>p.id===item.id&&p.canAdd);
      if(!product){changed++;continue;}
      const requested=Math.floor(item.units/product.stepUnits);
      const count=Math.min(maxCount(product),(cart[product.id]||0)+requested);
      if (count>0)cart[product.id]=count;
      if(count<requested||product.priceMinor!==item.priceMinor)changed++;
    }
    saveCart();navigate('cart');
    notify(changed?tr('Проверьте корзину: цены или наличие изменились.','Себетті тексеріңіз: баға немесе қолжетімділік өзгерді.'):tr('Товары добавлены по текущим ценам.','Тауарлар ағымдағы бағамен қосылды.'));
  }
});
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
    cart=Object.create(null);saveCart();render();
    showReceipt({order,key:attempt.key,config,dialog:$('#checkout'),tr,money});
  } catch (error) {
    const messages = {PRICE_CHANGED:['Цена изменилась. Обновите каталог.','Баға өзгерді. Каталогты жаңартыңыз.'],
      QUANTITY_UNAVAILABLE:['Выбранное количество недоступно. Обновите каталог.','Таңдалған сан қолжетімсіз. Каталогты жаңартыңыз.'],
      INVALID_CUSTOMER:['Проверьте имя и телефон.','Аты-жөніңіз бен телефонды тексеріңіз.'],
      CONSENT_REQUIRED:['Подтвердите согласие с актуальной редакцией документов.','Құжаттардың қолданыстағы нұсқасымен келісіңіз.'],
      DELIVERY_UNCONFIRMED:['Проверьте адрес доставки.','Жеткізу мекенжайын тексеріңіз.']};
    const alert = $('#checkout-error');
    if (alert) alert.textContent = tr(...(messages[error.message]||['Не удалось получить подтверждение. Повторите отправку из этой корзины.','Растау алынбады. Осы себеттен қайта жіберіңіз.']));
  } finally { submitting=false;button.disabled=false; }
}
document.addEventListener('submit',e=>{if(e.target.id==='checkout-form'){e.preventDefault();void submitOrder(e.target);}});
document.addEventListener('change',e=>{if(e.target.name==='method')updateDelivery();});
document.addEventListener('click',async e=>{
  const button=e.target.closest('button');
  if(!button)return;
  if(button.id==='menu-toggle'){setMenu($('#shop-menu').hidden);return;}
  if(button.id==='account-open'||button.id==='use-bonuses'){
    setMenu(false);
    if(button.id==='use-bonuses'&&customer)notify(tr('Списание бонусов пока недоступно.','Бонустарды жұмсау әзірге қолжетімсіз.'));
    else account.open(view==='cart');
    return;
  }
  if(button.id==='close-account')$('#account-dialog').close();
  if(button.id==='close-dialog'||button.id==='continue')$('#checkout').close();
  if(button.id==='continue'||button.id==='promo'||button.hasAttribute('data-reset'))navigate('catalog');
  if(button.dataset.view)navigate(button.dataset.view);
  if(button.hasAttribute('data-category')){category=button.dataset.category;limit=48;render();}
  if(button.id==='show-more'){limit+=48;render();}
  if(button.id==='retry-catalog')void refreshCatalog();
  if(button.dataset.change&&!submitting){
    const product=products.find(p=>p.id===button.dataset.change),delta=Number(button.dataset.delta);
    if(product&&(delta<0||selectable(product))){
      const count=Math.min(maxCount(product),Math.max(0,(cart[product.id]||0)+delta));
      if(count)cart[product.id]=count;else delete cart[product.id];
      saveCart();render();
      if(delta>0)notify(tr('Добавлено в корзину','Себетке қосылды'));
    }
  }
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
$('#search').addEventListener('input',e=>{query=e.target.value.trim().toLowerCase();limit=48;if(view==='home')view='catalog';render();});
document.querySelectorAll('a.logo').forEach(a=>a.onclick=e=>{e.preventDefault();navigate('home');});
$('#language-switch').onclick=()=>{lang=tr('kk','ru');writeStorage(localStorage,'densaulyq-language',lang);category='';translatePage();render();};
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('#shop-menu').hidden){setMenu(false);$('#menu-toggle').focus();}});
getConfig().then(({apiOrigin})=>{$('#staff-login').href=apiOrigin+'/admin';}).catch(()=>{});
loadHome().then(data=>{home=data;translatePage();}).catch(()=>{});
void refreshCatalog();
void account.init();
