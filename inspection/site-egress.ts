import dns from 'node:dns/promises';
import { createServer, request, type IncomingHttpHeaders, type IncomingMessage, type ServerResponse } from 'node:http';
import https from 'node:https';
import { BlockList, connect, isIP, type Socket } from 'node:net';

export class InputError extends Error {}
const studioPorts = new Set(['4183', '4184']);
export function webUrl(raw: string, base?: string) {
  let url: URL;
  try { url = new URL(raw, base); }
  catch { throw new InputError('Enter an HTTP or HTTPS URL, or a path with a default base site.'); }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new InputError('Use HTTP or HTTPS URLs without embedded credentials.');
  const host = url.hostname.replace(/\.+$/, '');
  if (/^(?:admin|backoffice)(?:[.-][a-z0-9-]+)*\.aimee\.shop$/.test(host) ||
      /^aimee-admin(?:-[a-z0-9-]+)?\.vercel\.app$/.test(host)) {
    throw new InputError('Aimee admin is refused.');
  }
  if (studioPorts.has(url.port) && (host === 'localhost' || host.endsWith('.localhost') || host.startsWith('127.') ||
      host === '[::1]' || host === '0.0.0.0' || host.startsWith('[::ffff:'))) {
    throw new InputError('The Studio control server is not an external journey target.');
  }
  return url;
}

const nonPublic = new BlockList();
for (const [base, bits] of [['0.0.0.0',8],['10.0.0.0',8],['100.64.0.0',10],['127.0.0.0',8],['169.254.0.0',16],
  ['172.16.0.0',12],['192.0.0.0',24],['192.168.0.0',16],['198.18.0.0',15],['224.0.0.0',3]] as const) {
  nonPublic.addSubnet(base,bits,'ipv4');
}
for (const [base,bits] of [['::',96],['::ffff:0:0:0',96],['64:ff9b::',96],['64:ff9b:1::',48],['2002::',16],
  ['fc00::',7],['fe80::',10],['fec0::',10],['ff00::',8]] as const) nonPublic.addSubnet(base,bits,'ipv6');

const privateIP = ({address,family}: {address:string;family:number}) => nonPublic.check(address,family===6?'ipv6':'ipv4');
const metadata = new BlockList();
metadata.addAddress('168.63.129.16','ipv4');
const blockedStylesheetIP = (ip: {address:string;family:number}) =>
  privateIP(ip) || metadata.check(ip.address,ip.family === 6 ? 'ipv6' : 'ipv4');
const port = (url:URL) => Number(url.port || (url.protocol==='https:'?443:80));
const addresses = (url:URL) => dns.lookup(url.hostname.replace(/^\[|\]$/g,''),{all:true});

// Keep the authenticated browser behind its single-origin proxy. Fetch public
// assets without a cookie jar, redirects, or any headers from the browser.
// Keep one buffered response and its concatenated copy within 32 MiB.
// Give assets the same 8 s budget as browser startup, below the 15 s
// navigation deadline. Exceeding either limit sends the check to the browser.
const MAX_ASSET_BYTES = 16 * 1024 * 1024;
export const ASSET_TIMEOUT_MS = 8000;
export function publicAsset(raw: string, origin: string | undefined, signal: AbortSignal) {
  return readAsset(raw, origin, AbortSignal.any([signal, AbortSignal.timeout(ASSET_TIMEOUT_MS)]), MAX_ASSET_BYTES);
}

export async function publicStylesheet(raw: string) {
  const signal = AbortSignal.timeout(5000);
  const {body} = await readAsset(raw, undefined, signal, 1024 * 1024, true);
  return body.toString('utf8');
}

async function readAsset(raw: string, origin: string | undefined, signal: AbortSignal, limit: number, stylesheet = false) {
  const url = webUrl(raw);
  if (url.protocol !== 'https:') throw new InputError('HTTPS asset required.');
  const hostname = url.hostname.replace(/^\[|\]$/g, '');
  const family = isIP(hostname);
  if (stylesheet && (/(^|\.)(localhost|local|internal|metadata)(\.|$)/.test(hostname) ||
      (family && blockedStylesheetIP({address:hostname,family})))) throw new InputError('Public stylesheet required.');
  // DNS itself is not cancellable. Stop waiting at the same deadline and
  // never reconnect by name after validating the returned addresses.
  signal.throwIfAborted();
  const resolved = await Promise.race([
    addresses(url),
    new Promise<never>((_,reject) => signal.addEventListener('abort', () => reject(signal.reason), {once:true})),
  ]);
  if (stylesheet && resolved.some(blockedStylesheetIP)) {
    throw new InputError('Public stylesheet required.');
  }
  const ip = resolved.find(address => !privateIP(address));
  if (!ip) throw new InputError('Public asset required.');
  const response = await new Promise<IncomingMessage>((resolve, reject) => {
    https.get({
      hostname:ip.address, port:port(url), path:url.pathname + url.search,
      servername:family ? '' : hostname, agent:false, signal,
      headers:{host:url.host, ...(origin && {origin}), ...(stylesheet && {'user-agent':'Mozilla/5.0', accept:'text/css'})},
    }, resolve).once('error', reject);
  });
  // Playwright adds permissive CORS headers during fulfillment if absent.
  // Require the CDN's own grant first. Chromium checks credential mode.
  const allowed = response.headers['access-control-allow-origin'];
  if (response.statusCode !== 200 || response.headers['content-encoding'] ||
      (stylesheet && !/^text\/css(?:\s*;|$)/i.test(response.headers['content-type'] ?? '')) ||
      (origin && allowed !== '*' && allowed !== origin)) {
    response.destroy();
    throw new InputError('Public asset unavailable.');
  }
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of response) {
    size += chunk.length;
    if (size > limit) throw new InputError('Asset too large.');
    chunks.push(chunk);
  }
  const headers: Record<string,string> = {};
  for (const name of ['content-type','access-control-allow-origin','access-control-allow-credentials',
    'cross-origin-resource-policy','x-content-type-options']) {
    const value = response.headers[name];
    if (typeof value === 'string') headers[name] = value;
  }
  return {headers, body:Buffer.concat(chunks)};
}
const hopHeaders = new Set(['connection','keep-alive','proxy-authenticate','proxy-authorization','proxy-connection','te','trailer','transfer-encoding','upgrade']);
function endToEnd(headers:IncomingHttpHeaders) {
  const nominated=new Set(headers.connection?.toLowerCase().split(',').map(v=>v.trim()));
  return Object.fromEntries(Object.entries(headers).filter(([key])=>!hopHeaders.has(key)&&!nominated.has(key)));
}
function unavailable(res:ServerResponse,status:number) {
  if (res.headersSent) res.destroy();
  else res.writeHead(status).end();
}

/** Chromium uses this loopback proxy.
 * Resolve once per new upstream connection and dial that checked address,
 * not the hostname. A selected private site does not grant access to its
 * neighboring ports, other aliases, DNS rebinds or local services. */
export async function siteEgress(start:string, sameOrigin = false) {
  const root=webUrl(start);
  const initial=await addresses(root).catch(()=>[]);
  const initiallyPrivate=new Set(initial.every(privateIP)?initial.map(a=>a.address):[]);
  async function destination(url:URL) {
    // Route callbacks only see the first hop. Enforce the boundary on
    // every tunnel, including redirects and same-host port changes.
    if (sameOrigin && url.origin !== root.origin) throw new InputError('Outside the approved origin.');
    const resolved=await addresses(url);
    const selectedPrivate=initiallyPrivate.size>0 && url.hostname===root.hostname && port(url)===port(root);
    const selected=resolved.find(a=>selectedPrivate ? initiallyPrivate.has(a.address) : !privateIP(a));
    if (!selected) throw new InputError('A site tried to reach a private address other than the selected target.');
    return selected;
  }
  const sockets=new Set<Socket>();
  const server=createServer((incoming,res)=>{
    void (async()=>{
      const url=webUrl(incoming.url??'');
      if (url.protocol!=='http:') return unavailable(res,403);
      const ip=await destination(url);
      if (incoming.destroyed || res.destroyed) return;
      const upstream=request({host:ip.address,family:ip.family,port:port(url),path:url.pathname+url.search,
        method:incoming.method,headers:{...endToEnd(incoming.headers),host:url.host},agent:false},answer=>{
        res.writeHead(answer.statusCode??502,endToEnd(answer.headers));
        answer.once('error',()=>res.destroy());
        answer.pipe(res);
      });
      upstream.setTimeout(20_000,()=>upstream.destroy());
      upstream.once('error',()=>unavailable(res,502));
      res.once('close',()=>upstream.destroy());
      incoming.pipe(upstream);
    })().catch(error=>unavailable(res,error instanceof InputError?403:502));
  });
  server.on('connect',(incoming,client,head)=>{
    client.on('error',()=>client.destroy());
    void (async()=>{
      const authority=incoming.url??'';
      if (!/^(?:[^:/?#@]+|\[[a-f\d:]+\]):\d{1,5}$/i.test(authority)) return client.end('HTTP/1.1 403 Forbidden\r\n\r\n');
      const url=webUrl('https://'+authority),ip=await destination(url);
      if (client.destroyed) return;
      const upstream=connect({host:ip.address,family:ip.family,port:port(url)});
      upstream.setTimeout(25_000,()=>upstream.destroy());
      client.once('close',()=>upstream.destroy());
      upstream.once('close',()=>client.destroy());
      upstream.once('error',()=>client.destroy());
      upstream.once('connect',()=>{
        client.write('HTTP/1.1 200 Connection Established\r\n\r\n');
        if (head.length) upstream.write(head);
        upstream.pipe(client);
        client.pipe(upstream);
      });
    })().catch(()=>client.end('HTTP/1.1 403 Forbidden\r\n\r\n'));
  });
  server.on('connection',socket=>{sockets.add(socket);socket.once('close',()=>sockets.delete(socket));});
  await new Promise<void>((resolve,reject)=>{
    server.once('error',reject);
    server.listen(0,'127.0.0.1',()=>{server.removeListener('error',reject);resolve();});
  });
  const address=server.address();
  if (!address || typeof address==='string') throw new InputError('Could not start the local network guard.');
  return {
    proxy:{server:'http://127.0.0.1:'+address.port},
    close:()=>{ for (const socket of sockets) socket.destroy(); server.close(); },
  };
}
