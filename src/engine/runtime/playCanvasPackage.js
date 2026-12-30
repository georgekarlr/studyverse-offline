import manifest from '../../../package.json' with { type: 'json' };

// The offline inventory, build and guest runtime must use the same immutable URL.
export const LOCAL_PLAYCANVAS_VERSION = manifest.devDependencies.playcanvas;
export const LOCAL_PLAYCANVAS_PATH = `/assets/studyverse-playcanvas-${LOCAL_PLAYCANVAS_VERSION}-appbase.js`;
