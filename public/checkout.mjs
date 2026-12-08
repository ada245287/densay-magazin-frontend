export const legalLinks = (lang, tr) =>
  `<a href="/consent.html?lang=${lang}" target="_blank" rel="noopener">${tr('согласие на обработку данных','деректерді өңдеуге келісіммен')}</a>
   · <a href="/privacy.html?lang=${lang}" target="_blank" rel="noopener">${tr('политика конфиденциальности','құпиялылық саясатымен')}</a>`;

export async function shopApi(path, method = 'GET', input) {
  const response = await fetch('/api/'+path, {
    method, credentials:'same-origin', cache:'no-store', signal:AbortSignal.timeout(20000),
    headers:input === undefined ? {} : {'Content-Type':'application/json'},
    body:input === undefined ? undefined : JSON.stringify(input)
  });
  const body = await response.json();
  if (!response.ok) throw Object.assign(Error(body.error || 'REQUEST_FAILED'),{details:body.details});
  return body;
}

export function checkoutForm({config, lang, tr, escape, addresses}) {
  return `<form id="checkout-form" class="checkout-form">
    <h3>${tr('Оформление заказа','Тапсырысты рәсімдеу')}</h3>
    <label>${tr('Фамилия, имя и отчество (если есть)','Тегі, аты және әкесінің аты (бар болса)')}<input name="name" required maxlength="100" autocomplete="name"></label>
    <label>${tr('Телефон для связи','Байланыс телефоны')}<input name="phone" type="tel" required maxlength="24" autocomplete="tel"></label>
    <label>${tr('Способ получения','Алу тәсілі')}<select name="method">
      ${config.pickupEnabled?`<option value="pickup">${tr('Самовывоз','Алып кету')} · ${escape(config.pickupAddress)}</option>`:''}
      ${config.deliveryEnabled?`<option value="delivery">${tr('Доставка','Жеткізу')}</option>`:''}
    </select></label>
    <div id="delivery-fields" hidden>
      <label>${tr('Адрес доставки','Жеткізу мекенжайы')}<input name="address" maxlength="500" autocomplete="street-address" list="saved-addresses"></label>
      <datalist id="saved-addresses">${addresses.map(row=>`<option value="${escape(row.address)}"></option>`).join('')}</datalist>
    </div>
    <p id="delivery-progress" class="delivery-progress" aria-live="polite"></p><p id="delivery-estimate" aria-live="polite"></p>
    <label>${tr('Комментарий (необязательно)','Пікір (міндетті емес)')}<textarea name="comment" maxlength="1000"></textarea></label>
    <div class="consent"><input id="checkout-consent" name="consent" type="checkbox" required><div>
      <label for="checkout-consent">${tr('Даю согласие на обработку данных и подтверждаю, что ознакомился с политикой.','Деректерді өңдеуге келісемін және саясатпен танысқанымды растаймын.')}</label>
      ${legalLinks(lang,tr)}
    </div></div>
    <button class="primary" type="submit">${tr('Оформить заказ','Тапсырысты рәсімдеу')}</button>
    <p id="checkout-error" role="alert"></p>
  </form>`;
}

export function showReceipt({order, key, config, dialog, tr, money}) {
  dialog.querySelector('h2').textContent = tr('Заказ №','Тапсырыс №') + order.number;
  const result = dialog.querySelector('#order-info');
  result.textContent = order.deliveryMinor === null
    ? `${tr('Товары','Тауарлар')} — ${money(order.totalMinor)}. ${tr('Стоимость доставки уточнит продавец.','Жеткізу құнын сатушы нақтылайды.')}`
    : `${tr('Товары','Тауарлар')} — ${money(order.totalMinor)}. ${tr('Доставка','Жеткізу')} — ${money(order.deliveryMinor)}. ${tr('Итого','Барлығы')} — ${money(order.totalMinor+order.deliveryMinor)}.`;
  const notice = dialog.querySelector('#whatsapp-notice');
  notice.textContent = order.whatsappAvailable
    ? tr('По вашему выбору WhatsApp получит номер заказа, товары, количество, сумму, способ получения и ссылку на закрытую карточку для сотрудника. Сервис может обработать эту сводку за пределами Казахстана. Сообщение отправляете вы.',
      'Қаласаңыз, WhatsApp тапсырыс нөмірін, тауарларды, санын, сомасын, алу тәсілін және қызметкерге арналған жабық сілтемені алады. Сервис бұл мәліметтерді Қазақстаннан тыс жерде өңдеуі мүмкін. Хабарламаны өзіңіз жібересіз.')
    : tr('WhatsApp магазина пока не настроен. Заказ сохранён и уже виден продавцу.','Дүкеннің WhatsApp нөмірі әлі орнатылмаған. Тапсырыс сақталды және сатушыға көрінеді.');
  const button = dialog.querySelector('#whatsapp-order');
  button.hidden = !order.whatsappAvailable;
  button.textContent = tr('Передать заказ в WhatsApp','Тапсырысты WhatsApp арқылы жіберу');
  dialog.querySelector('#whatsapp-error').textContent = '';
  button.onclick = async () => {
    button.disabled = true;
    try {
      const result = await shopApi('orders/whatsapp','POST',{id:order.id,requestKey:key,noticeVersion:config.noticeVersion,choice:true});
      const url = new URL(result.url);
      if (url.origin!=='https://wa.me') throw Error('INVALID_LINK');
      location.assign(url.href);
    } catch {
      dialog.querySelector('#whatsapp-error').textContent = tr('Не удалось открыть WhatsApp. Заказ сохранён. Попробуйте ещё раз.','WhatsApp ашылмады. Тапсырыс сақталған. Қайталап көріңіз.');
    } finally { button.disabled = false; }
  };
  if (!dialog.open) dialog.showModal();
}
