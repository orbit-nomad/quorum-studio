import { createPrivateKey, createPublicKey, createHmac, generateKeyPairSync, randomBytes, randomInt } from 'node:crypto';
import type { JsonWebKey, KeyObject } from 'node:crypto';
import type { DelegateDeviceRequest, Device, DeviceScope, Endpoint, PairRequest, PairResponse, PairingOffer } from '../protocol/index.ts';
import type { SecretStore } from '../gateway/keychain.ts';
import { ApiError, digest, id } from '../store/repo.ts';
import type { Repo } from '../store/repo.ts';
import { equalSecret } from '../tools/invoke.ts';
import type { Caller } from '../tools/invoke.ts';

export interface Identity { daemonId:string; publicKey:string; agreementKey:string; signing:KeyObject; agreement:KeyObject }
export function publicKey(kind: 'ed25519'|'x25519',x: string): KeyObject {
  const raw=Buffer.from(x,'base64url');
  if (raw.length!==32 || raw.toString('base64url')!==x) throw new Error('Invalid public key');
  return createPublicKey({key:{kty:'OKP',crv:kind==='ed25519' ? 'Ed25519':'X25519',x},format:'jwk'});
}
export function daemonIdFor(key: string) { return digest(Buffer.from(key,'base64url')).slice(0,16); }
export async function loadIdentity(secrets: SecretStore): Promise<Identity> {
  const service='studio.quorum.identity', account='daemon';
  const raw=await secrets.get(service,account);
  let keys: {signing:JsonWebKey;agreement:JsonWebKey};
  if (raw) keys=JSON.parse(raw) as typeof keys;
  else {
    keys={signing:generateKeyPairSync('ed25519').privateKey.export({format:'jwk'}),agreement:generateKeyPairSync('x25519').privateKey.export({format:'jwk'})};
    await secrets.set(service,account,JSON.stringify(keys));
  }
  return {daemonId:daemonIdFor(keys.signing.x!),publicKey:keys.signing.x!,agreementKey:keys.agreement.x!,
    signing:createPrivateKey({key:keys.signing,format:'jwk'}),agreement:createPrivateKey({key:keys.agreement,format:'jwk'})};
}
export function pairingProof(key: string | Buffer,daemonId:string,fp:string,signing:string,agreement:string): string {
  return createHmac('sha256',key).update(['quorum-pair-v1',daemonId,fp,signing,agreement].join('|')).digest('base64url');
}
interface PendingOffer { expiresAt:number; scope:DeviceScope; secret:Buffer; attempts:number }
const attemptWindowMs=60000;
const globalFailureLimit=10;
const sourceFailureLimit=5;
interface PairingState {daemonName:string;certFingerprint:string;endpoints:Endpoint[];relayRoomId?:string}

export class Pairing {
  readonly identity: Identity;
  #repo: Repo;
  #state: ()=>PairingState;
  #offers=new Map<string,PendingOffer>();
  #manualFull: boolean;
  #failures:{source:string;at:number}[]=[];
  #blockedUntil=0;
  #onChange: (revoked: string[])=>void;
  constructor(repo:Repo,identity:Identity,state:()=>PairingState,manualFull=false,onChange:(revoked:string[])=>void=()=>{}) {
    this.#repo=repo; this.identity=identity; this.#state=state; this.#manualFull=manualFull; this.#onChange=onChange;
  }

  offer(scope:DeviceScope,ttl=120): PairingOffer {
    const now=Date.now();
    for (const [key,offer] of this.#offers) if (offer.expiresAt<=now) this.#offers.delete(key);
    if (this.#offers.size>=64) throw new ApiError(429,'rate_limited','Too many active pairing offers');
    let code: string;
    do { code=String(randomInt(1000000)).padStart(6,'0'); } while(this.#offers.has(code));
    const secret=randomBytes(32),expiresAt=now+ttl*1000;
    this.#offers.set(code,{scope,secret,expiresAt,attempts:0});
    const state=this.#state(), identity=this.identity;
    const query=new URLSearchParams({v:'1',d:identity.daemonId,n:state.daemonName,s:secret.toString('base64url'),c:code,fp:state.certFingerprint,ik:identity.publicKey,ak:identity.agreementKey,
      e:Buffer.from(JSON.stringify(state.endpoints.filter(endpoint=>endpoint.kind==='lan'||endpoint.kind==='tailscale'))).toString('base64url')});
    return {code,scope,expiresAt,qrPayload:'quorum://pair?'+query.toString()};
  }

  pair(request: PairRequest,source='unknown'): PairResponse {
    const now=Date.now();
    if (this.#blockedUntil>now) throw new ApiError(429,'rate_limited','Pairing temporarily blocked');
    this.#failures=this.#failures.filter(item=>item.at>now-attemptWindowMs);
    if (this.#failures.filter(item=>item.source===source).length>=sourceFailureLimit) throw new ApiError(429,'rate_limited','Too many pairing attempts from this address');
    const reject=() => {
      this.#failures.push({source,at:now});
      if (this.#failures.length>=globalFailureLimit) {
        this.#offers.clear();
        this.#blockedUntil=now+attemptWindowMs;
        throw new ApiError(429,'rate_limited','Pairing temporarily blocked');
      }
    };
    const offer=this.#offers.get(request.code);
    if (!offer || offer.expiresAt<=now) {
      reject();
      throw new ApiError(401,'unauthorized','Pairing offer is invalid or expired');
    }
    if (offer.attempts>=5) {
      reject();
      throw new ApiError(429,'rate_limited','Pairing offer is exhausted');
    }
    const state=this.#state();
    const key=request.method==='qr' ? offer.secret:request.code;
    let valid=equalSecret(request.proof,pairingProof(key,this.identity.daemonId,state.certFingerprint,request.devicePublicKey,request.deviceAgreementKey));
    if (request.method==='code' && offer.scope==='full' && !this.#manualFull) valid=false;
    try { this.#validate(request.devicePublicKey,request.deviceAgreementKey); } catch { valid=false; }
    if (!valid) {
      offer.attempts++;
      reject();
      throw new ApiError(offer.attempts>=5 ? 429:401,offer.attempts>=5 ? 'rate_limited':'unauthorized','Invalid pairing proof');
    }
    const response=this.#register(request.deviceName,request.platform,offer.scope,request.devicePublicKey,request.deviceAgreementKey);
    this.#offers.delete(request.code);
    return response;
  }

  #validate(signing:string,agreement:string) {
    try { publicKey('ed25519',signing); publicKey('x25519',agreement); }
    catch { throw new ApiError(422,'validation_failed','Invalid device key'); }
  }

  #register(name:string,platform:Device['platform'],scope:DeviceScope,signing:string,agreement:string,parent?:string): PairResponse {
    this.#validate(signing,agreement);
    const deviceId=id('dev'),deviceToken=randomBytes(32).toString('base64url'),time=Date.now();
    this.#repo.run('INSERT INTO devices VALUES(?,?,?,?,?,?,?,?,?,?,?)',deviceId,name,platform,scope,digest(deviceToken),signing,agreement,parent ?? null,0,time,time);
    this.#onChange([]);
    const {daemonName,certFingerprint,endpoints,relayRoomId}=this.#state();
    return {deviceId,deviceToken,scope,daemonId:this.identity.daemonId,daemonName,certFingerprint,identityPublicKey:this.identity.publicKey,
      agreementPublicKey:this.identity.agreementKey,endpoints:endpoints.filter(endpoint=>endpoint.kind!=='loopback'),...(relayRoomId ? {relayRoomId} : {})};
  }

  delegate(request: DelegateDeviceRequest,caller: Caller): PairResponse {
    if (caller.scope!=='full' || !this.#repo.get("SELECT id FROM devices WHERE id=? AND revoked=0 AND platform='ios'",caller.id)) throw new ApiError(403,'forbidden','Delegation requires a currently paired full-scope iPhone');
    return this.#register(request.deviceName,request.platform,request.scope,request.devicePublicKey,request.deviceAgreementKey,caller.id);
  }

  authenticate(token: string): Caller | undefined {
    const row=this.#repo.get('SELECT id,name,scope,last_seen_at FROM devices WHERE token_sha256=? AND revoked=0',digest(token));
    if (!row) return;
    if (Date.now()-Number(row.last_seen_at ?? 0)>60000) this.#repo.run('UPDATE devices SET last_seen_at=? WHERE id=?',Date.now(),String(row.id));
    return {id:String(row.id),name:String(row.name),scope:row.scope as DeviceScope};
  }

  devices(): Device[] {
    return this.#repo.all('SELECT id,name,scope,platform,created_at,last_seen_at,revoked FROM devices ORDER BY created_at DESC,id').map(row=>({
      id:String(row.id),name:String(row.name),scope:row.scope as DeviceScope,platform:row.platform as Device['platform'],createdAt:Number(row.created_at),
      ...(row.last_seen_at ? {lastSeenAt:Number(row.last_seen_at)} : {}),revoked:Boolean(row.revoked),
    }));
  }

  relayDevices() {
    return this.#repo.all('SELECT id,ed25519_pub,x25519_pub FROM devices WHERE revoked=0').map(row=>({deviceId:String(row.id),pub:String(row.ed25519_pub),agreement:String(row.x25519_pub)}));
  }

  revoke(deviceId: string): void {
    const revoked=this.#repo.transaction(()=>{
      const rows=this.#repo.all('WITH RECURSIVE descendants(id) AS (SELECT id FROM devices WHERE id=? UNION ALL SELECT d.id FROM devices d JOIN descendants a ON d.parent_device_id=a.id) SELECT id FROM descendants',deviceId);
      if (!rows.length) throw new ApiError(404,'not_found','Device not found');
      const keys=rows.map(row=>String(row.id));
      for (const key of keys) this.#repo.run('UPDATE devices SET revoked=1 WHERE id=?',key);
      return keys;
    });
    this.#onChange(revoked);
  }
}
