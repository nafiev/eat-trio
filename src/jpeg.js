// Canvas encoders can attach an ICC APP2 segment even after a fresh pixel
// re-encode (observed Chromium). Remove nonessential metadata before storing
// new images and before uploading existing locally stored normalized images.
// Preserve only the standard fixed-size JFIF/Adobe markers needed by decoders.
// The gateway independently validates the resulting single-scan JPEG.
const MAX_BYTES=1572864,MAX_SIDE=1280;
const bad=()=>{throw Error('Prepared JPEG is invalid or unsupported. Choose another photo.');};
const signature=(b,i,s)=>[...s].every((c,j)=>b[i+j]===c.charCodeAt(0));
export function stripJpegMetadata(input){
 const b=input instanceof Uint8Array?input:new Uint8Array(input);
 if(b.length<12||b.length>MAX_BYTES||b[0]!==255||b[1]!==216||b.at(-2)!==255||b.at(-1)!==217)bad();
 const view=new DataView(b.buffer,b.byteOffset,b.byteLength),parts=[b.subarray(0,2)];
 let p=2,dimensions=false,scanned=false;
 while(p<b.length-2){
  const start=p;if(b[p++]!==255)bad();while(p<b.length-2&&b[p]===255)p++;
  const marker=b[p++];if(p+2>b.length-2)bad();const n=view.getUint16(p);if(n<2||p+n>b.length-2)bad();
  if(marker===0xc0||marker===0xc1){
   if(n<8||dimensions)bad();const h=view.getUint16(p+3),w=view.getUint16(p+5);if(w<1||h<1||w>MAX_SIDE||h>MAX_SIDE)bad();dimensions=true;
  }
  if(marker===0xda){
   if(!dimensions||n<6)bad();
   for(let i=p+n;i<b.length-2;i++)if(b[i]===255){const next=b[++i];if(next!==0&&!(next>=0xd0&&next<=0xd7))bad();}
   parts.push(b.subarray(start));scanned=true;break;
  }
  if(marker>=0xe0&&marker<=0xef){
   // Retain only fixed signatures, no extra JFIF thumbnails or APP payloads.
   if(marker===0xe0&&n===16&&signature(b,p+2,'JFIF\0')&&b[p+14]===0&&b[p+15]===0||marker===0xee&&n===14&&signature(b,p+2,'Adobe'))parts.push(b.subarray(start,p+n));
  }else if(marker===0xfe){/* comments are metadata, never transmitted */}
  else if([0xc0,0xc1,0xc4,0xdb,0xdd].includes(marker))parts.push(b.subarray(start,p+n));
  else bad();
  p+=n;
 }
 if(!dimensions||!scanned)bad();
 const out=new Uint8Array(parts.reduce((n,x)=>n+x.byteLength,0));let at=0;for(const part of parts){out.set(part,at);at+=part.byteLength;}return out;
}
export function jpegBase64(b){let text='';for(let i=0;i<b.length;i+=8192)text+=String.fromCharCode(...b.subarray(i,i+8192));return btoa(text);}
export function cleanJpegBase64(data){
 if(typeof data!=='string'||data.length>Math.ceil(MAX_BYTES/3)*4||data.length%4||!/^[A-Za-z0-9+/]+={0,2}$/.test(data))bad();
 let binary;try{binary=atob(data);}catch{bad()};if(btoa(binary)!==data)bad();return jpegBase64(stripJpegMetadata(Uint8Array.from(binary,c=>c.charCodeAt(0))));
}
