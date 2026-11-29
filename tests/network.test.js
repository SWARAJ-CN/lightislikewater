import test from 'node:test';
import assert from 'node:assert/strict';
import {networkDetails, trustedProxies} from '../server/services/network.js';

test('location uses the resolved IP, preserves IPv6 and tolerates private addresses and missing data', async () => {
  const req = {ip:'::ffff:8.8.8.8',headers:{'x-forwarded-for':'1.1.1.1'}};
  const hit = await networkDetails(req, async () => ({get(ip) {
    assert.equal(ip,'8.8.8.8');
    return {country:{iso_code:'US'},subdivisions:[{names:{en:'California'}}],city:{names:{en:'Mountain View'}}};
  }}));
  assert.deepEqual(hit,{ip:'8.8.8.8',source:'local-mmdb',country:'US',city:'Mountain View',region:'California',timezone:null});
  for (const ip of ['::1','::ffff:10.1.2.3','192.168.1.8','fd00::1']) {
    const local = await networkDetails({ip},()=>{throw Error('Unexpected lookup');});
    assert.equal(local.source,'non-public');
    assert.equal(local.city,null);
  }
  assert.equal((await networkDetails({ip:'invalid'})).ip,null);
  const noMatch=await networkDetails({ip:'2606:4700:4700::1111'},()=>({get:()=>null}));
  assert.equal(noMatch.ip,'2606:4700:4700::1111');
  assert.equal(noMatch.country,null);
  assert.equal((await networkDetails(req,()=>null)).source,'unavailable');
});

test('forwarded addresses need an explicit trusted proxy', () => {
  assert.equal(trustedProxies(),false);
  assert.deepEqual(trustedProxies('loopback,10.1.2.0/24,2001:db8::1'),['loopback','10.1.2.0/24','2001:db8::1']);
  for (const invalid of ['true','0.0.0.0/0','::/0','10.0.0.1/33','1','::1/129']) assert.throws(()=>trustedProxies(invalid));
});
