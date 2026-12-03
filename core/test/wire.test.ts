import assert from 'node:assert/strict';
import { readdirSync,readFileSync } from 'node:fs';
import { createPrivateKey } from 'node:crypto';
import test from 'node:test';
import type { z } from 'zod';
import * as wire from '../src/protocol/index.ts';
import { RelayCipher,relayKeys } from '../src/sync/relay-client.ts';

const root=new URL('./fixtures/wire/',import.meta.url);
for(const file of readdirSync(root).filter(name=>name.endsWith('.json')&&!name.startsWith('relay-e2ee')).sort()){
  test('wire '+file,()=>{
    const raw=readFileSync(new URL(file,root),'utf8');
    const json=JSON.parse(raw);
    const schema=(wire as unknown as Record<string,z.ZodType>)[file.split('.')[0]+'Schema'];
    assert.ok(schema);
    if(file.endsWith('.forward.json')){
      assert.equal(schema.safeParse(json).success,false);
      assert.ok((json.ts ?? json.startedAt ?? json.createdAt)>2**32);
      if(json.op==='event')assert.ok(json.seq>2**32);
    }else {
      const parsed=schema.parse(json);
      assert.deepEqual(parsed,json);
      assert.equal(JSON.stringify(json,null,2)+'\n',raw);
    }
  });
}

test('relay cryptographic vector matches agreed bytes and rejects replay',()=>{
  const vector=JSON.parse(readFileSync(new URL('relay-e2ee.vectors.json',root),'utf8'));
  const local=(item:{privateKey:string;publicKey:string})=>createPrivateKey({key:{kty:'OKP',crv:'X25519',d:item.privateKey,x:item.publicKey},format:'jwk'});
  const keys=relayKeys(local(vector.deviceEphemeral),vector.daemonEphemeral.publicKey,local(vector.deviceStatic),vector.daemonStatic.publicKey,vector.roomId,vector.deviceId);
  assert.equal(keys.subarray(0,32).toString('base64url'),vector.k_d2s);
  assert.equal(keys.subarray(32).toString('base64url'),vector.k_s2d);
  const frame=new RelayCipher(keys,vector.deviceId,'daemon').seal(vector.payload);
  assert.equal(frame.n,vector.n);
  assert.equal(frame.ct,vector.ct);
  const daemon=new RelayCipher(keys,'daemon',vector.deviceId);
  assert.deepEqual(daemon.open(frame),vector.payload);
  assert.throws(()=>daemon.open(frame),/Repeated relay frame/);
});
