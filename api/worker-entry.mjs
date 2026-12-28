// Deploy only to the dedicated, quota-bound service after Free is verified.
// No browser database or server diary; Groq alternative is disabled unless separately verified and explicitly consented.
import {makeGateway} from './gateway.mjs';
import {estimateCloudflareGemmaPhoto} from './PHOTO_cloudflare.mjs';
import {estimateCloudflareGemmaText} from './TEXT_cloudflare.mjs';
import {estimateIngredientsV2} from './INGREDIENT_cloudflare.mjs';
export default makeGateway({ingredientsHandler:estimateIngredientsV2,photoHandler:estimateCloudflareGemmaPhoto,textHandler:estimateCloudflareGemmaText,requiredVoiceProvider:'cloudflare-whisper-v3-turbo'});
