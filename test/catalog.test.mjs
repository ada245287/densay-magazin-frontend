import test from 'node:test';
import assert from 'node:assert/strict';
import { API_ORIGIN, loadCatalog, normalizeCatalog } from '../public/catalog-client.mjs';
const product = { id:'uid-1', name:{ru:'Продукт'}, pack:{ru:'500 г'}, photo:'https://storage.paloma365.com/test.png', priceMinor:125050, stockUnits:2, stepUnits:1 };
test('loads configured backend directly, without credentials or customer data', async () => {
  const calls=[];
  const result=await loadCatalog(async (url, options) => {
    calls.push({url,options});
    return new Response(JSON.stringify(url === '/config.json' ? {apiOrigin:API_ORIGIN} : {products:[product]}));
  });
  assert.equal(result.products[0].price,1250.5);
  assert.equal(calls[1].url,`${API_ORIGIN}/api/catalog`);
  assert.equal(calls[1].options.credentials,'omit');
});
test('unconfigured/failed API does not substitute sample products', async () => {
  await assert.rejects(loadCatalog(async url => url === '/config.json'
    ? new Response(JSON.stringify({apiOrigin:API_ORIGIN})) : new Response('{}',{status:503})),/CATALOG_NOT_SYNCED/);
  assert.deepEqual(normalizeCatalog({products:[]}),[]);
});
test('rejects duplicate IDs and unsafe image URLs; stock disables add controls', () => {
  assert.throws(()=>normalizeCatalog({products:[product,product]}));
  assert.throws(()=>normalizeCatalog({products:[{...product,photo:'javascript:alert(1)'}]}));
  assert.equal(normalizeCatalog({products:[{...product,stockUnits:0}]})[0].canAdd,false);
});
test('unconfirmed Paloma preview cannot be ordered or interpreted as zero price',()=>{
  const [p]=normalizeCatalog({products:[{...product,previewOnly:true,priceMinor:null,stockUnits:null,stepUnits:null}]});
  assert.equal(p.price,null);assert.equal(p.canAdd,false);assert.equal(p.preview,true);
});
test('confirmed retail price is displayed while unconfirmed stock keeps ordering off',()=>{
  const [p]=normalizeCatalog({products:[{...product,previewOnly:true,stockUnits:null,stepUnits:null}]});
  assert.equal(p.price,1250.5);assert.equal(p.canAdd,false);
});
