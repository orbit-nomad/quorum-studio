import { X509Certificate } from 'node:crypto';
import { execFile } from 'node:child_process';
import { chmod, mkdir, readFile, rename, rm, mkdtemp } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';

export async function tlsIdentity(home: string,daemonId: string) {
  const dir=join(home,'tls');
  await mkdir(dir,{recursive:true,mode:0o700});
  const keyPath=join(dir,'key.pem'), certPath=join(dir,'cert.pem');
  const current=async()=>{
    const [key,cert]=await Promise.all([readFile(keyPath),readFile(certPath)]);
    return { key,cert,certFingerprint:new X509Certificate(cert).fingerprint256.toLowerCase().replaceAll(':','') };
  };
  try { return await current(); }
  catch (error) { if ((error as NodeJS.ErrnoException).code!=='ENOENT') throw error; }
  const tmp=await mkdtemp(join(dir,'create-'));
  try {
    const key=join(tmp,'key.pem'), cert=join(tmp,'cert.pem');
    await promisify(execFile)('openssl',['req','-x509','-newkey','ec','-pkeyopt','ec_paramgen_curve:prime256v1','-nodes','-days','825','-subj','/CN=Quorum '+daemonId,'-keyout',key,'-out',cert],{timeout:10000});
    await chmod(key,0o600);
    await rename(key,keyPath); await rename(cert,certPath);
    return await current();
  } finally { await rm(tmp,{recursive:true,force:true}); }
}
