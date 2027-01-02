import {isIPv4,isIPv6} from 'node:net';

// The visitor address, as the Node delivery layer saw it from the edge, handed
// to routes in this internal header. A client-sent copy is always removed first.
export const CLIENT_ADDRESS_HEADER='x-kfm-client-address';

// Cloudflare fronts kansasfrontiermatrix.com and overwrites CF-Connecting-IP
// on every request it forwards. The socket peer and the last X-Forwarded-For
// hop are the hosting supervisor or a Cloudflare edge, shared by many
// visitors, so they are never used: a missing header means "no address",
// never one shared bucket. KFM_CLIENT_ADDRESS_HEADER names another edge
// header; "none" turns address keying off.
export const clientAddressHeader=(env=process.env)=>{
 const value=String(env.KFM_CLIENT_ADDRESS_HEADER??'cf-connecting-ip').trim().toLowerCase();
 return value==='none'||!/^[a-z0-9-]{1,64}$/.test(value)?null:value;
};

// One IPv4 address, or the /64 network of an IPv6 address: one subscriber
// normally holds a whole /64, so per-address keys must not rotate within it.
export function normalizeClientAddress(value){
 if(typeof value!=='string')return null;
 let text=value.trim();
 if(text.length===0||text.length>64||text.includes(','))return null;
 if(text.startsWith('[')&&text.endsWith(']'))text=text.slice(1,-1);
 const mapped=/^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(text);
 if(mapped)text=mapped[1];
 if(isIPv4(text))return text;
 if(!isIPv6(text)||text.includes('%'))return null;
 const [head,tail='']=text.toLowerCase().split('::');
 const left=head?head.split(':'):[],right=tail?tail.split(':'):[];
 if(right.some(part=>part.includes('.'))||left.some(part=>part.includes('.')))return null;
 const groups=text.includes('::')?[...left,...Array(8-left.length-right.length).fill('0'),...right]:left;
 if(groups.length!==8)return null;
 return groups.slice(0,4).map(part=>part.replace(/^0+(?=.)/,'')).join(':')+'::/64';
}

// Called for every request before the application sees it.
export function stampClientAddress(request,env=process.env){
 delete request.headers[CLIENT_ADDRESS_HEADER];
 const header=clientAddressHeader(env);
 if(!header)return null;
 const address=normalizeClientAddress(request.headers[header]);
 if(address)request.headers[CLIENT_ADDRESS_HEADER]=address;
 return address;
}

// Routes read only what stampClientAddress wrote: an IPv4 address or an IPv6 /64 key.
export function clientAddressKey(value){
 if(typeof value!=='string'||value.length>64)return null;
 if(isIPv4(value))return value;
 return /^(?:[0-9a-f]{1,4}:){4}:\/64$/.test(value)?value:null;
}
