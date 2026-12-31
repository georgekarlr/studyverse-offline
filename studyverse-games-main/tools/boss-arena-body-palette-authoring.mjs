import {createCharacterRenderer} from '../study-session-games/boss-arena-3d/src/arena-characters.js';
import {renderFamiliar} from '../study-session-games/boss-arena-3d/src/arena-familiar-models.js';
import {guardianPoseTarget} from '../study-session-games/boss-arena-3d/src/arena-art.js';
import {transform,multiply,beginMatrixFrame,endMatrixFrame} from '../study-session-games/boss-arena-3d/src/math3d.js';
import {packCompositePart} from '../study-session-games/boss-arena-3d/src/arena-composite-format.js';
import {createBodyPaletteAuthor} from './boss-arena-body-palette-core.mjs';
export const {appendBodyPalette}=createBodyPaletteAuthor({createCharacterRenderer,renderFamiliar,guardianPoseTarget,transform,multiply,beginMatrixFrame,endMatrixFrame,packCompositePart});
