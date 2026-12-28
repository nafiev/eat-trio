import {promises as fs} from 'node:fs';
import path from 'node:path';

// Android-only overlay; applied to the generated bundle after existing transforms.
export async function packHomeHistory(out){
 const screenFile=path.join(out,'src/screens.js'),appFile=path.join(out,'src/app.js');
 let screens=await fs.readFile(screenFile,'utf8'),app=await fs.readFile(appFile,'utf8');
 function once(text,before,after){if(text.split(before).length!==2)throw Error('Unexpected Home/History anchor: '+before);return text.replace(before,after);}
 const lane=`function repeatLane(entries,kind){
 const label=kind==='favorite'?'Favorites':'Recent',view=kind==='favorite'?'favorites':'recent';
 return \`<section class="native-repeat-lane" aria-label="\${label}"><h2><button type="button" class="link-button native-lane-title" \${actionAttrs('nav',{view})} aria-label="Open all \${label.toLowerCase()}">\${label} <span aria-hidden="true">›</span></button></h2>\${entries.length?\`<div class="native-lane-track" role="region" aria-label="\${label} quick repeat" tabindex="0">\${entries.slice(0,12).map(e=>quickTile(e,kind,true)).join('')}</div>\`:\`<p class="native-lane-empty muted">\${kind==='favorite'?'Save a favorite from History.':'No recent meals yet.'}</p>\`}</section>\`;
}
function home(ctx){`;
 screens=once(screens,'function home(ctx){',lane);
 screens=once(screens,'favorite=state.favorites?.[0],recent=recentMeals(state)?.[0];','favorite=state.favorites||[],recent=recentMeals(state);');
 screens=once(screens,'<section class="home-repeat" aria-label="Quick repeat"><div class="quick-grid">${quickTile(favorite,\'favorite\',true)}${quickTile(recent,\'recent\',true)}</div></section>','<section class="home-repeat" aria-label="Quick repeat">${repeatLane(favorite,\'favorite\')}${repeatLane(recent,\'recent\')}</section>');
 screens=once(screens,'    ${(favorite||recent)?`<button type="button" class="link-button all-meals" ${actionAttrs(\'nav\',{view:\'repeat\'})}>More meals ${icon(\'arrow\')}</button>`:\'\'}\n','');
 const start=screens.indexOf('    ${drafts.length?');const end=screens.indexOf('\n',start);if(start<0||end<0)throw Error('Missing saved drafts');
 const drafts=screens.slice(start,end);screens=screens.slice(0,start)+screens.slice(end+1);
 screens=once(screens,'    ${actionDock()}',''+drafts+'\n    ${actionDock()}');
 // Both compact carousel cards and full category cards retain the same safe review action.
 screens=once(screens,'<span class="eyebrow">${cap}</span><strong class="quick-name">','${compact?\'\':`<span class="eyebrow">${cap}</span>`}<strong class="quick-name">');
 // Meal card: secondary read-only fats/carbs, never on Home hero or repeat lane.
 screens=once(screens,"import {mealWeightLabel,renderDailySecondary} from './nutrition-ui.mjs';","import {mealWeightLabel,renderDailySecondary,formatMealMetric} from './nutrition-ui.mjs';");
 screens=once(screens,'</p></div><strong class="meal-kcal">',"</p><p class=\"muted native-card-nutrients\"><span data-native-card-fat>Fat ${esc(formatMealMetric(t.fat,'fat',model.partial.fat))}</span> · <span data-native-card-carbs>Carbs ${esc(formatMealMetric(t.carbs,'carbs',model.partial.carbs))}</span></p></div><strong class=\"meal-kcal\">");
 screens=once(screens,'  ${calendar(state,date)}','  <div class="native-history-date">${dateJump(date)}</div>');
 screens=once(screens,'type="date" value="${esc(date)}" max="${todayKey()}"','type="date" value="${esc(date)}" min="1900-01-01" max="${todayKey()}"');
 screens=once(screens,'function repeatScreen(ctx){',`function categoryScreen(ctx,kind){
 const favorite=kind==='favorite',label=favorite?'Favorites':'Recent',entries=favorite?ctx.state.favorites:recentMeals(ctx.state);
 return wrap(ctx,\`\${title(label)}<div class="quick-library native-category-list">\${entries.length?entries.map(e=>\`<div class="library-item">\${quickTile(e,kind)}\${favorite?button('Remove favorite','remove-favorite',{id:e.id},'btn-danger',\`aria-label="Remove \${esc(portionName(e))} from favorites"\`):button('Edit logged meal','edit-meal',{id:e.id},'btn-soft',\`aria-label="Edit logged meal \${esc(portionName(e))}"\`)}</div>\`).join(''):\`<div class="card"><p class="muted">\${favorite?'No favorites yet. Save a meal from History.':'No recent meals yet.'}</p></div>\`}</div>\`,{back:'home'});
}
function repeatScreen(ctx){`);
 screens=once(screens," case 'repeat':return repeatScreen(ctx);"," case 'repeat':return repeatScreen(ctx);\n case 'favorites':return categoryScreen(ctx,'favorite');\n case 'recent':return categoryScreen(ctx,'recent');");
 app=once(app,"'history','rolling','repeat','expenditure'","'history','rolling','repeat','favorites','recent','expenditure'");
 app=once(app,"view!=='expenditure')date=todayKey();","view!=='expenditure'&&!['favorites','recent'].includes(view))date=todayKey();");
 await fs.writeFile(screenFile,screens);await fs.writeFile(appFile,app);
 await fs.appendFile(path.join(out,'native-panel.css'),`
/* Narrow touch-first repeat lanes; each lane scrolls independently. */
.page-home .home-repeat{display:grid;gap:5px;min-width:0}
.native-repeat-lane{min-width:0}
.native-repeat-lane h2{font:700 1rem var(--sans);margin:0}
.native-lane-title{display:inline-flex;justify-content:flex-start;align-items:center;gap:7px;min-height:44px;padding:0 3px;font-size:1rem;color:var(--ink);text-decoration:none}
.native-lane-title span{color:var(--secondary);font-size:1.35em}
.native-lane-track{display:flex;gap:7px;overflow-x:auto;overflow-y:hidden;min-width:0;overscroll-behavior-inline:contain;scroll-snap-type:x proximity;padding:0 2px 4px;scrollbar-width:thin}
.page-home .native-lane-track>.quick-card{flex:0 0 min(76%,11.5rem);min-width:0;min-height:75px;scroll-snap-align:start;padding:8px;gap:3px}
.native-lane-track .quick-name{padding-right:0;padding-bottom:0;font-size:.95rem;line-height:1.15;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.native-lane-track .quick-kcal,.native-lane-track .native-meal-weight{padding-right:45px}
.native-lane-track .quick-plus{bottom:5px;right:5px;width:44px;height:44px}
.native-lane-empty{margin:0;padding:2px 4px 5px;font-size:.85rem}
.native-card-nutrients{margin:3px 0 0;font-size:.82rem;line-height:1.2}
.native-history-date .date-jump{display:flex;align-items:center;justify-content:space-between;gap:10px;margin:0;font-weight:700}
.native-history-date .date-input-shell{flex:0 1 66%;min-width:0;font-weight:400}
.native-category-list .library-item{min-width:0;display:grid;gap:5px}
.native-category-list .library-item>.btn{font-size:.82rem;min-height:44px;padding:8px}
.native-category-list .quick-name{padding-right:0}
`);
}
