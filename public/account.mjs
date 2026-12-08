import {getConfig} from './catalog-client.mjs';
import {legalLinks, shopApi} from './checkout.mjs';

export function accountUI({dialog,loginPage,tr,language,escape,onSession,onRepeat,onFavorites,onAddresses,onReturn}) {
  const dialogBody=dialog.querySelector('#account-body');
  let body=dialogBody;
  let user = null;
  let status = {};
  let emailToken = null;
  let shouldReturn = false;
  let lastEmail = '';
  const localized = {
    INVALID_CREDENTIALS:['Проверьте почту и пароль.','Пошта мен құпиясөзді тексеріңіз.'],
    EMAIL_UNVERIFIED:['Подтвердите почту. Письмо можно запросить ещё раз.','Поштаңызды растаңыз. Хатты қайта сұратуға болады.'],
    INVALID_EMAIL_LINK:['Ссылка недействительна, истекла или указан неверный пароль.','Сілтеме жарамсыз, мерзімі өткен немесе құпиясөз қате.'],
    ACCOUNTS_UNAVAILABLE:['Личный кабинет пока недоступен.','Жеке кабинет әзірге қолжетімсіз.'],
    INVALID_PASSWORD:['Используйте не менее 12 символов.','Кемінде 12 таңба қолданыңыз.'],
    TOO_MANY_ATTEMPTS:['Слишком много попыток. Повторите позже.','Тым көп әрекет. Кейінірек қайталаңыз.']
  };
  const report = error => {
    const target = body.querySelector('[role="alert"]');
    if (target) target.textContent = tr(...(localized[error.message]||['Не удалось выполнить действие. Попробуйте ещё раз.','Әрекет орындалмады. Қайталап көріңіз.']));
  };
  async function applySession(next) {
    user = next;
    onSession(user);
    if (user) {
      const [favoriteResponse,addressResponse] = await Promise.all([shopApi('customer/favorites'),shopApi('customer/addresses')]);
      onFavorites(favoriteResponse.ids);
      onAddresses(addressResponse.addresses);
    } else { onFavorites([]); onAddresses([]); }
  }
  const modes = {
    login:['Войти','Кіру'], register:['Создать аккаунт','Тіркелу'],
    forgot:['Забыли пароль?','Құпиясөзді ұмыттыңыз ба?'], resend:['Выслать письмо повторно','Хатты қайта жіберу'],
    verify:['Подтвердить почту','Поштаны растау'], reset:['Задать новый пароль','Жаңа құпиясөз қою']
  };
  function showMode(mode) {
    const heading = tr(...modes[mode]);
    if (status.enabled === false && mode !== 'login') {
      body.innerHTML = `<h2>${heading}</h2><p>${tr('Личный кабинет появится после подключения сервиса. Корзина доступна и без аккаунта.','Сервис қосылғаннан кейін жеке кабинет қолжетімді болады. Себетті аккаунтсыз да пайдалануға болады.')}</p><button data-mode="login">${tr('Ко входу','Кіру бетіне')}</button>`;
      return;
    }
    const tokenMode = mode==='verify'||mode==='reset';
    const needsPassword = !['forgot','resend'].includes(mode);
    body.innerHTML = `<h2>${heading}</h2><form id="account-form" class="checkout-form">
      ${tokenMode?'':`<label>${mode==='login'?tr('Email или логин сотрудника','Email немесе қызметкер логині'):'Email'}<input type="${mode==='login'?'text':'email'}" name="email" required autocomplete="username" value="${escape(lastEmail)}" maxlength="254"></label>`}
      ${needsPassword?`<label>${mode==='reset'?tr('Новый пароль','Жаңа құпиясөз'):tr('Пароль','Құпиясөз')}<input type="password" name="password" required minlength="${mode==='login'?1:12}" maxlength="${mode==='login'?200:160}" autocomplete="${['register','reset'].includes(mode)?'new-password':'current-password'}"></label>`:''}
      ${mode==='register'?`<div class="consent"><input id="account-consent" type="checkbox" name="consent" required><div><label for="account-consent">${tr('Согласен на обработку email и данных кабинета для работы аккаунта.','Аккаунтты жүргізу үшін email мен жеке кабинет деректерін өңдеуге келісемін.')}</label>${legalLinks(language(),tr)}</div></div>`:''}
      <button class="primary">${heading}</button><p role="alert"></p>
    </form><div class="account-actions">${Object.keys(modes).filter(key=>key!==mode&&!['verify','reset'].includes(key)).map(key=>`<button data-mode="${key}">${tr(...modes[key])}</button>`).join('')}</div>`;
    body.querySelector('form').onsubmit = async e => {
      e.preventDefault();
      const form = e.currentTarget, button = form.querySelector('.primary');
      button.disabled = true;
      const input = Object.fromEntries(new FormData(form));
      if (input.email) lastEmail = input.email;
      try {
        const orderId=new URLSearchParams(location.search).get('order');
        const result = await shopApi('customer/'+(mode==='login'?'sign-in':mode),'POST',mode==='login'
          ?{identifier:input.email,password:input.password,orderId}
          :{...input,token:emailToken,language:language(),consent:form.elements.consent?.checked,policyVersion:status.policyVersion});
        if(result.role==='owner'||result.role==='seller'){
          if(!/^[a-f0-9]{64}$/.test(result.grant))throw Error('INVALID_CREDENTIALS');
          const {apiOrigin}=await getConfig();
          const transfer=document.createElement('form');
          transfer.action=apiOrigin+'/admin/sign-in';
          transfer.method='POST';
          const grant=document.createElement('input');
          grant.type='hidden';grant.name='grant';grant.value=result.grant;
          transfer.append(grant);document.body.append(transfer);
          transfer.submit();
          return;
        }
        if (result.email) {
          emailToken = null;
          await applySession(result);
          if(dialog.open)dialog.close();
          if (shouldReturn||body===loginPage) onReturn();
          shouldReturn = false;
        } else {
          showMode('login');
          body.querySelector('[role="alert"]').textContent = tr('Если указанная почта подходит для этого действия, на неё придёт письмо со ссылкой.','Көрсетілген пошта осы әрекетке жараса, сілтемесі бар хат келеді.');
        }
      } catch (error) { report(error); }
      finally { button.disabled = false; }
    };
  }
  function dashboard() {
    body.innerHTML = `<h2>${tr('Личный кабинет','Жеке кабинет')}</h2><p>${escape(user.email)}</p>
      <div class="account-actions">
        <button data-panel="orders">${tr('Мои заказы','Тапсырыстарым')}</button>
        <button data-panel="favorites">${tr('Избранное','Таңдаулылар')}</button>
        <button data-panel="addresses">${tr('Адреса доставки','Жеткізу мекенжайлары')}</button>
        <button data-panel="logout">${tr('Выйти','Шығу')}</button>
      </div><p role="alert"></p><section id="account-panel"></section>`;
  }
  async function showPanel(panel) {
    const target = body.querySelector('#account-panel');
    if (panel==='logout') {
      await shopApi('customer/logout','POST',{});
      await applySession(null);
      dialog.close();
    }
    if (panel==='favorites') { dialog.close(); onFavorites(null); }
    if (panel==='orders') {
      const {orders} = await shopApi('customer/orders');
      const statusLabels = {new:['Новый','Жаңа'],confirmed:['Подтверждён','Расталған'],assembling:['Собирается','Жиналуда'],completed:['Выполнен','Орындалды'],cancelled:['Отменён','Күші жойылды']};
      target.innerHTML = orders.map((order,index)=>`<article><strong>№${escape(order.number)}</strong> · ${tr(...statusLabels[order.status])}
        <p>${order.items.map(item=>escape(item.name[language()]||item.name.ru)+' × '+item.units/item.stepUnits).join(', ')}</p>
        <button data-repeat="${index}">${tr('Повторить заказ','Тапсырысты қайталау')}</button></article>`).join('')||`<p>${tr('У аккаунта пока нет заказов.','Аккаунтта әзірге тапсырыс жоқ.')}</p>`;
      target.querySelectorAll('[data-repeat]').forEach(button=>button.onclick=()=>{dialog.close();onRepeat(orders[Number(button.dataset.repeat)].items);});
    }
    if (panel==='addresses') {
      const {addresses} = await shopApi('customer/addresses');
      onAddresses(addresses);
      target.innerHTML = addresses.map(row=>addressForm(row)).join('') + addressForm();
      target.querySelectorAll('form').forEach(form=>form.onsubmit=async e=>{
        e.preventDefault();
        try {
          await shopApi('customer/addresses','POST',{id:form.dataset.id,address:form.elements.address.value});
          await showPanel('addresses');
        } catch (error) { report(error); }
      });
      target.querySelectorAll('[data-remove]').forEach(button=>button.onclick=async()=>{
        try { await shopApi('customer/addresses/'+button.dataset.remove,'DELETE'); await showPanel('addresses'); }
        catch (error) { report(error); }
      });
    }
  }
  function addressForm(row) {
    return `<form class="checkout-form" data-id="${row?escape(row.id):''}">
      <label>${row?tr('Сохранённый адрес','Сақталған мекенжай'):tr('Новый адрес','Жаңа мекенжай')}<input name="address" required maxlength="500" value="${escape(row?.address)}"></label>
      <div class="account-actions"><button type="submit">${tr('Сохранить','Сақтау')}</button>${row?`<button type="button" data-remove="${escape(row.id)}">${tr('Удалить','Жою')}</button>`:''}</div>
    </form>`;
  }
  const actions = async e => {
    const {mode,panel} = e.target.closest('button')?.dataset||{};
    if (mode) showMode(mode);
    if (panel) try { await showPanel(panel); } catch (error) { report(error); }
  };
  dialogBody.onclick=actions;loginPage.onclick=actions;
  async function init() {
    try { status = await shopApi('customer/status'); } catch { status={enabled:false}; }
    if (!status.enabled) return;
    try { await applySession(await shopApi('customer/me')); } catch {}
    const match = /^#(verify|reset)=([a-f0-9]{64})$/.exec(location.hash);
    if (match) {
      emailToken = match[2];
      history.replaceState(history.state,'',location.pathname+location.search);
      body=dialogBody;
      shouldReturn = true;
      showMode(match[1]);
      if (!dialog.open) dialog.showModal();
    }
  }
  return {
    init,
    showLogin(){body=loginPage;showMode('login');},
    open(returnToCart=false) { body=dialogBody;shouldReturn=returnToCart; if(user)dashboard();else showMode('login'); if(!dialog.open)dialog.showModal(); },
    async favorite(id, selected) { if(user)await shopApi('customer/favorites','PUT',{id,selected}); },
  };
}
