import test from 'node:test';
import assert from 'node:assert/strict';
import {indexProducts,searchProducts} from '../public/search.mjs';
import {readView,viewPath} from '../public/navigation.mjs';

test('exact names rank first; omitted and swapped letters match Russian and Kazakh names',()=>{
  const index=indexProducts([
    {id:'b',name:'Пельмени с курицей',nameKk:'Тауық тұшпарасы'},
    {id:'a',name:'Пельмени',nameKk:'Тұшпара'},
    {id:'c',name:'Манты',nameKk:'Манты'}
  ]);
  for(const query of ['пелмени','пельемни','тушпара','тұпшара'])assert.ok(searchProducts(index,query).some(p=>p.id==='a'),query);
  assert.deepEqual(searchProducts(index,'Пельмени').map(p=>p.id),['a','b']);
  assert.equal(searchProducts(index,'квас').length,0);
});
test('product IDs round-trip through direct store links',()=>{
  const id='{id / пример}';
  assert.deepEqual(readView(new URL(viewPath('product',id),'https://shop.test')),{view:'product',id});
});
