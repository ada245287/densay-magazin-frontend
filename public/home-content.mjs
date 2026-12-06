import { getConfig } from './catalog-client.mjs';
export function imageUrl(value,origin){const url=new URL(value,origin);if(url.protocol!=='https:'&&!(url.origin===origin&&url.pathname.startsWith('/media/')))throw Error('INVALID_IMAGE');if(url.username||url.password)throw Error('INVALID_IMAGE');return url.href;}
export function applyHome(home,origin,lang='ru',doc=document){
  const text=(value)=>value?.[lang]||value?.ru||'';
  doc.documentElement.lang=lang;
  doc.querySelector('header .logo>span:last-child').textContent=text(home.storeName);
  doc.querySelector('footer .logo').textContent=text(home.storeName);
  doc.title=text(home.storeName)+' — '+text(home.headline);
  doc.querySelector('.intro h1').textContent=text(home.headline);
  doc.querySelector('.intro-note').textContent=text(home.intro);
  const host=doc.querySelector('#banner');host.className='home-banners';host.replaceChildren();
  for(const b of home.banners){
    const section=doc.createElement('section');section.className='banner';
    const content=doc.createElement('div'),tag=doc.createElement('span');tag.className='banner-tag';tag.textContent=text(home.storeName)+' · Астана';
    const h=doc.createElement('h2'),p=doc.createElement('p'),button=doc.createElement('button');h.textContent=text(b.title);p.textContent=text(b.text);button.textContent=text(b.button);button.dataset.view='catalog';content.append(tag,h,p,button);
    const photo=doc.createElement('div'),img=doc.createElement('img');photo.className='banner-photo';img.src=imageUrl(b.image,origin);img.alt=text(b.title);photo.append(img);section.append(content,photo);host.append(section);
  }
}
export async function loadHome(fetcher=fetch){const config=await getConfig(fetcher);const r=await fetcher(config.apiOrigin+'/api/site-content',{credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error('HOME_UNAVAILABLE');return {home:await r.json(),origin:config.apiOrigin};}
