// Source: studyverse-hyperdrive-worker b13e5eae02368da0200a31b91ea78362bd0f11fb / private-game-runtime/player/private-css-v2.mjs
/** Creator-private opt-in-by-qualification responsive CSS. No external URLs,
 * parent DOM, CSSOM selector requests, or user-authorized public admission.
 * The old narrow compiler remains preferred for stable simple source.
 */
import {compilePrivateCss} from './private-css.mjs';
import {scopeStyledGameCssV2Core} from './public-styled-css-v2-core.mjs';

export function compileQualifiedPrivateCss(style){
  try{
    return compilePrivateCss(style);
  }catch{
    const result=scopeStyledGameCssV2Core(style);
    if(result.status!=='bounded_scoped_css_v2'||
       typeof result.scopedCss!=='string'||!result.scopedCss)
      throw new Error('Unsupported creator-private stylesheet');
    return result.scopedCss;
  }
}
