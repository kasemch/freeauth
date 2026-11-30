const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const {test} = require('node:test');
const root = path.resolve(__dirname,'..');
test('recover a synthetic vault across simulated integrity failures and reinstalls', async () => {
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
  const html = fs.readFileSync(path.join(root,'index.html'),'utf8');
  const core = html.match(/<script>(\/\* FreeAuth core:[\s\S]*?)<\/script>/)[1];
  function loadCore() {
    const env = {crypto:ctx.crypto,TextEncoder,TextDecoder,btoa,atob,URLSearchParams,Uint8Array,module:{exports:{}}};
    vm.runInNewContext(core,env);
    return env.module.exports;
  }
  const legacy = loadCore(), password = 'synthetic-upgrade-test';
  const account = legacy.parseOtpauth('otpauth://totp/Test?secret=JBSWY3DPEHPK3PXP');
  const key = await legacy.newKey(password);
  const original = JSON.stringify(await legacy.seal({accounts:[account]},key.key,key.salt));
  const backup = await legacy.backupText([account],password);
  async function recover() {
    const current = loadCore();
    const opened = await current.open(JSON.parse(original),password);
    assert.deepEqual(JSON.parse(JSON.stringify(opened.data.accounts)),[JSON.parse(JSON.stringify(account))]);
    const restored = await current.readBackup(backup,password);
    assert.equal(restored[0].secret,account.secret);
  }
  await recover();
  await install();
  await recover();
  assert.equal((await get()).status,200);
  changed=true;
  assert.equal((await get()).status,503);
  await assert.rejects(install());
  await recover();
  changed=false;
  assert.equal((await get()).status,200);
  online=false;
  assert.equal((await get()).status,200);
  await recover();
  storage.set(scope+'index.html',new Response('invalid'));
  assert.equal((await get()).status,503);
  online=true;
  await install();
  assert.equal((await get()).status,200);
  await recover();
});
