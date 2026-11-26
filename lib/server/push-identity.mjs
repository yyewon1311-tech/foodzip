function base64url(bytes) {
  return btoa(String.fromCharCode(...bytes)).replace(/=/g,'').replace(/\+/g,'-').replace(/\//g,'_');
}
export async function pushIdentity(env, owner, now = new Date()) {
  if (!env.ONESIGNAL_IDENTITY_PRIVATE_KEY || !env.ONESIGNAL_APP_ID) throw new Error('IDENTITY_NOT_CONFIGURED');
  const pem = env.ONESIGNAL_IDENTITY_PRIVATE_KEY.replace(/\\n/g,'\n').replace(/-----[^-]+-----/g,'').replace(/\s/g,'');
  const key = await crypto.subtle.importKey('pkcs8', Uint8Array.from(atob(pem),c=>c.charCodeAt(0)), {name:'ECDSA',namedCurve:'P-256'},false,['sign']);
  const encode = value=>base64url(new TextEncoder().encode(JSON.stringify(value)));
  const input = `${encode({alg:'ES256',typ:'JWT'})}.${encode({iss:env.ONESIGNAL_APP_ID,exp:Math.floor(new Date(now).getTime()/1000)+1800,identity:{external_id:owner}})}`;
  const signature = await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},key,new TextEncoder().encode(input));
  return {externalId:owner,jwt:`${input}.${base64url(new Uint8Array(signature))}`};
}
export async function verifyPushSubscription(env, subscriptionId, owner, fetcher = fetch) {
  const url = `https://api.onesignal.com/apps/${encodeURIComponent(env.ONESIGNAL_APP_ID)}/subscriptions/${encodeURIComponent(subscriptionId)}/user/identity`;
  const result = await fetcher(url,{headers:{Authorization:`Key ${env.ONESIGNAL_REST_API_KEY}`},signal:AbortSignal.timeout(8000)});
  if (!result.ok) throw new Error('SUBSCRIPTION_NOT_VERIFIED');
  const data = await result.json();
  if (data.identity?.external_id !== owner) throw new Error('SUBSCRIPTION_OWNER_MISMATCH');
}
