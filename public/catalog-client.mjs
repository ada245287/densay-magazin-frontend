export const API_ORIGIN = 'https://densay-magazin-backend-production.up.railway.app';

export function normalizeCatalog(payload) {
  if (!payload || !Array.isArray(payload.products)) throw new Error('INVALID_CATALOG');
  const ids = new Set();
  return payload.products.map(p => {
    const preview=p?.previewOnly===true && (p.priceMinor===null || Number.isSafeInteger(p.priceMinor)&&p.priceMinor>0) && p.stockUnits===null && p.stepUnits===null;
    if (!p || typeof p.id !== 'string' || !p.id || ids.has(p.id) ||
      typeof p.name?.ru !== 'string' || !p.name.ru.trim() ||
      (!preview && (!Number.isSafeInteger(p.priceMinor) || p.priceMinor <= 0 ||
      !Number.isSafeInteger(p.stockUnits) || p.stockUnits < 0 ||
      !Number.isSafeInteger(p.stepUnits) || p.stepUnits <= 0))) throw new Error('INVALID_CATALOG');
    ids.add(p.id);
    const url = new URL(p.photo);
    if (url.protocol !== 'https:' || url.username || url.password) throw new Error('INVALID_PHOTO');
    const photos=[url.href];
    for(const value of Array.isArray(p.photos)?p.photos.slice(0,10):[]){
      try{const u=new URL(value);if(u.protocol==='https:'&&!u.username&&!u.password&&!photos.includes(u.href))photos.push(u.href);}catch{}
    }
    return { id: p.id, name: p.name.ru, unit: p.pack?.ru || 'Фасовка уточняется',
      nameKk:p.name.kk||p.name.ru,unitKk:p.pack?.kk||p.pack?.ru||'Қаптамасы нақтыланады',
      catKk:typeof p.category==='string'?p.category:p.category?.kk||p.category?.ru||'Басқа өнімдер',
      photos,description:p.description,ingredients:p.ingredients,allergens:p.allergens,storage:p.storage,saleUnit:p.saleUnit,
      previewStockCount:preview&&Number.isSafeInteger(p.previewStockCount)&&p.previewStockCount>=0?p.previewStockCount:null,
      price: p.priceMinor===null?null:p.priceMinor / 100, photo: url.href,
      cat: typeof p.category === 'string' ? p.category : p.category?.ru || 'Другие продукты',
      available: !preview && p.stockUnits >= p.stepUnits,
      preview,
      reportedAvailability: preview && ['in_stock','out_of_stock'].includes(p.reportedAvailability) ? p.reportedAvailability : null,
      canAdd: !preview && p.stockUnits >= p.stepUnits,
      priceMinor:p.priceMinor,stockUnits:p.stockUnits,stepUnits:p.stepUnits,
    };
  });
}

export async function getConfig(fetcher=fetch){
  const configResponse = await fetcher('/config.json', { cache: 'no-store' });
  if (!configResponse.ok) throw new Error('CONFIG_UNAVAILABLE');
  const config = await configResponse.json();
  const local=typeof location!=='undefined'&&['localhost','127.0.0.1'].includes(location.hostname)&&/^http:\/\/127\.0\.0\.1:\d+$/.test(config.apiOrigin);
  if (config.apiOrigin !== API_ORIGIN&&!local) throw new Error('INVALID_API_ORIGIN');
  return config;
}
export async function loadCatalog(fetcher = fetch) {
  const config=await getConfig(fetcher);
  const response = await fetcher(`${config.apiOrigin}/api/catalog`, {
    mode: 'cors', credentials: 'omit', cache: 'no-store',
    referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) throw new Error(response.status === 503 ? 'CATALOG_NOT_SYNCED' : 'CATALOG_UNAVAILABLE');
  const data = await response.json();
  const stockReportUpdatedAt = Number.isSafeInteger(data.stockReportUpdatedAt) && data.stockReportUpdatedAt>0 && data.stockReportUpdatedAt<=8640000000000000 ? data.stockReportUpdatedAt : null;
  return { products: normalizeCatalog(data), updatedAt: data.updatedAt,stockReportUpdatedAt,apiOrigin:config.apiOrigin,checkoutEnabled:data.checkoutEnabled===true,checkout:data.checkout||{} };
}
