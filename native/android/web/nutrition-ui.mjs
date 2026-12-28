// Android-only presentation; canonical nutrition model owns all arithmetic.
const labels={kcal:'Calories',protein:'Protein',fiber:'Fiber',fat:'Fat',carbs:'Carbs'};
const keys=Object.keys(labels);
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const number=(n,d=2)=>{if(!Number.isFinite(n))return '—';const rounded=new Intl.NumberFormat('en-US',{maximumFractionDigits:d}).format(n);return n>0&&Number(rounded.replaceAll(',',''))===0?'<'+String(10**(-d)):rounded;};
const unit=k=>k==='kcal'?'kcal':'g';
const sourceLabel=s=>s==='estimated'?'Estimated':s==='user'?'Recorded':'Unknown';
export const formatMealMetric=(v,k,partial=false)=>Number.isFinite(v)?(partial?'≥ ':'')+number(v,k==='kcal'?1:2)+' '+unit(k):'Unknown';
export function isInitialLabelAllowed(d){
 return !!d&&!d.nutrition&&d.targetId===null&&!['repeat','edit','favorite','recent'].includes(d.mode)&&Object.values(d.base??{}).every(x=>x===null);
}
export function mealWeightLabel(view){
 if(!Number.isFinite(view?.grams))return 'Weight unspecified';
 const estimated=view.ingredients?.some(x=>x.weightSource==='estimated')===true;
 return (estimated?'~ ':'')+number(view.grams,3)+' g';
}
function weightInput(key,value,aria,disabled=false){
 return `<label class="native-weight-control"><span class="sr-only">${esc(aria)}</span><input aria-label="${esc(aria)}" data-draft-field="${esc(key)}" type="number" min="0" max="100000" step="any" inputmode="decimal" placeholder="Unknown" value="${Number.isFinite(value)?esc(value):''}" ${disabled?'disabled data-native-permanent-disabled':''}><span>g</span></label>`;
}
function metricRows(view){
 return `<div class="native-meal-totals" aria-label="Calculated meal nutrition">${keys.map(k=>`<div class="native-meal-metric"><span>${labels[k]}</span><strong data-native-meal-total="${k}">${esc(formatMealMetric(view.totals?.[k],k,view.partial?.[k]===true))}</strong>${view.partial?.[k]===true?'<small>Partial data</small>':''}</div>`).join('')}</div>`;
}
function manualLabel(view){
 return `<section class="native-initial-label" aria-label="Initial nutrition values"><h3>Meal weight</h3><p class="muted">Enter grams if known, or leave blank. Nutrition can stay unknown.</p>
 <label>Meal weight (g)<input aria-label="Initial meal weight (grams)" data-native-label-weight type="number" min="0.000001" max="100000" step="any" inputmode="decimal" placeholder="Unknown" value="${Number.isFinite(view.grams)?esc(view.grams):''}"></label>
 <details data-disclosure="native-initial-label"><summary>Initial nutrition from label (optional)</summary><p class="muted">One-time baseline only. Blank nutrients stay unknown; later changes use weight only.</p><div class="native-label-metrics">${keys.map(k=>`<label>${labels[k]} (${unit(k)})<input data-native-initial-metric="${k}" aria-label="Initial ${labels[k]} (${unit(k)})" type="number" min="0" max="${k==='kcal'?100000:10000}" step="any" inputmode="decimal" placeholder="Unknown"></label>`).join('')}</div></details>
 <button type="button" class="btn btn-outline" data-action="native-initialize-label">Use initial values</button></section>`;
}
export function renderNutritionReview(entry,view){
 const ingredients=Array.isArray(view?.ingredients)?view.ingredients:[];
 const initial=isInitialLabelAllowed(entry);
 const ingredientMode=!!entry.nutrition&&ingredients.some(i=>i.source==='estimate');
 const wholeEditable=ingredients.length<=1||Number.isFinite(view.grams)&&view.grams>0;
 const estimated=ingredients.some(x=>x.weightSource==='estimated');
 const hint=ingredientMode?(wholeEditable?'Change total grams to scale the ingredients proportionally; or edit an individual weight.':'Set individual ingredient weights before scaling the whole meal.'):Number.isFinite(view.grams)?'Change grams to scale these nutrient totals from their saved reference.':'Weight unspecified. Enter a positive weight when known; recorded legacy nutrition is preserved.';
 const row=(i,index)=>`<div class="native-ingredient-row"><div class="native-ingredient-name"><strong>${esc(i.name)}</strong><small>${esc(sourceLabel(i.weightSource))}</small></div>${weightInput('nutrition.ingredient.'+index,i.grams,'Weight of '+i.name+' (grams)')}</div>`;
 return `<div class="native-nutrition-review">${initial?manualLabel(view):`<section class="native-weight-section" aria-label="Meal weight"><h3>Whole meal weight</h3>${weightInput('nutrition.grams',view.grams,'Whole meal weight (grams)',!wholeEditable)}<small class="muted">${estimated?'Estimated weight; update when known.':''}</small><p class="muted">${esc(hint)}</p></section>${ingredientMode?`<section class="native-ingredients"><h3>Ingredients</h3>${ingredients.map(row).join('')}</section>`:''}`}${metricRows(view)}<p class="muted native-calculation-note">Nutrition is calculated locally from the saved reference. Unknown nutrients are not zero. Weight edits do not call AI.</p></div>`;
}
export function renderDailySecondary(view){
 return `<section class="native-secondary-intake" aria-label="Other nutrients"><h3>Other nutrients</h3><div>${['fat','carbs'].map(k=>`<span>${labels[k]} <strong data-native-daily-nutrient="${k}">${esc(formatMealMetric(view?.totals?.[k],k,view?.partial?.[k]===true))}</strong>${view?.partial?.[k]===true?(Number.isFinite(view?.totals?.[k])?'<small>Known subtotal / partial</small>':'<small>Incomplete data</small>'):''}</span>`).join('')}</div><p class="muted">Recorded meals only. Unknown values are not zero.</p></section>`;
}
