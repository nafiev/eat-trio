// Device/browser-local permission for exact optional outbound data scopes.
// This is not diary content, is not included in backup, and never triggers a request.
export const CONSENT_POLICY=Object.freeze({
 photo:Object.freeze({version:'2026-12-27.v1',provider:'cloudflare-workers-ai/gemma-4-26b-a4b-it',scope:'selected-normalized-jpeg-plus-optional-note'}),
 text:Object.freeze({version:'2026-12-27.v1',provider:'cloudflare-workers-ai/gemma-4-26b-a4b-it',scope:'selected-food-description-only'}),
 voice:Object.freeze({version:'2026-12-27.v1',provider:'cloudflare-workers-ai/whisper-large-v3-turbo',scope:'selected-short-audio-only'}),
 'groq-text':Object.freeze({version:'2026-12-27.v1',provider:'groq/openai/gpt-oss-120b',scope:'selected-food-description-only'}),
 'groq-voice':Object.freeze({version:'2026-12-27.v1',provider:'groq/whisper-large-v3',scope:'selected-short-audio-only'}),
 'groq-photo':Object.freeze({version:'2026-12-27.v1',provider:'groq/qwen/qwen3.8-27b-preview',scope:'selected-normalized-jpeg-plus-optional-note'})
});
const KINDS=Object.freeze(['photo','text','voice','groq-text','groq-voice','groq-photo']);
export const AI_CONSENT_PREFIX='eattrio:ai-consent:';
function browserStorage(){try{return globalThis.localStorage??null;}catch{return null;}}
export function createConsentStore(storage=browserStorage(),policy=CONSENT_POLICY){
 const defined=kind=>KINDS.includes(kind)&&!!policy[kind];
 const token=kind=>JSON.stringify([policy[kind].version,policy[kind].provider,policy[kind].scope]);
 const has=kind=>{try{return defined(kind)&&storage?.getItem(AI_CONSENT_PREFIX+kind)===token(kind);}catch{return false;}};
 return {
  has,
  snapshot:()=>Object.fromEntries(KINDS.map(kind=>[kind,has(kind)])),
  enable(kind){if(!defined(kind))return false;try{storage.setItem(AI_CONSENT_PREFIX+kind,token(kind));return has(kind);}catch{return false;}},
  revoke(kind){if(!defined(kind))return false;try{storage.removeItem(AI_CONSENT_PREFIX+kind);return !has(kind);}catch{return false;}}
 };
}
