const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const {test} = require('node:test');
const root = path.resolve(__dirname,'..');
test('pin deployed assets and reject changed network or cached HTML', async () => {
  const storage = new Map(), listeners = {};
  let online = true, changed = false;
  const scope = 'https://example.test/freeauth/';
  const ctx = {URL,Response,crypto:require('node:crypto').webcrypto,
    caches:{open:async()=>({put:async(k,v)=>storage.set(k,v.clone()),match:async k=>storage.get(k)?.clone()})},
    self:{registration:{scope},addEventListener:(k,v)=>listeners[k]=v},
    fetch:async url=>{
      if (!online) throw Error('offline');
      const bytes = fs.readFileSync(path.join(root,new URL(url).pathname.slice('/freeauth/'.length)));
      if(changed) bytes[0]^=1;
      return new Response(bytes);
    }};
  vm.runInNewContext(fs.readFileSync(path.join(root,'sw.js'),'utf8'),ctx);
  const install = ()=>new Promise((resolve,reject)=>listeners.install({waitUntil:p=>p.then(resolve,reject)}));
  const get = ()=>new Promise(resolve=>listeners.fetch({request:{url:scope,method:'GET',mode:'navigate'},respondWith:resolve}));
  await install();
  assert.equal((await get()).status,200);
  changed=true;
  assert.equal((await get()).status,503);
  await assert.rejects(install());
  online=false;
  assert.equal((await get()).status,200);
  storage.set(scope+'index.html',new Response('invalid'));
  assert.equal((await get()).status,503);
});
