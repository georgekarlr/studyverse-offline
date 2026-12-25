import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import {resolveBuildMetadata, writeOfflineShell} from './scripts/build-offline-shell.mjs';
import {buildLocalThreeBundle,buildLocalThreeAddonsBundle,THREE_ASSET_PATH,THREE_ADDONS_ASSET_PATH} from './scripts/build-three-bundle.mjs';
import {buildLocalBabylonBundle,BABYLON_ASSET_PATH} from './scripts/build-babylon-bundle.mjs';
import {buildLocalDecoderBundle,DECODER_ASSET_PATH} from './scripts/build-decoder-bundle.mjs';
import {
  buildLocalPlayCanvasBundle,PLAYCANVAS_ASSET_PATH,
  buildLocalThreeWebGpuBundle,THREE_WEBGPU_ASSET_PATH,
} from './scripts/build-renderer-packages.mjs';
import {
  buildLocalBabylonLoadersBundle,BABYLON_LOADERS_ASSET_PATH,
  buildLocalBabylonGuiBundle,BABYLON_GUI_ASSET_PATH,
  buildLocalBabylonMaterialsBundle,BABYLON_MATERIALS_ASSET_PATH,
  buildLocalPixiBundle,PIXI_ASSET_PATH,
  buildLocalMatterBundle,MATTER_ASSET_PATH,
  buildLocalHowlerBundle,HOWLER_ASSET_PATH,
  buildLocalRapier2dBundle,RAPIER2D_ASSET_PATH,
  buildLocalRapier3dBundle,RAPIER3D_ASSET_PATH,
} from './scripts/build-universal-packages.mjs';

import {buildLocalSessionHostBundle,SESSION_HOST_ASSET_PATH} from './scripts/build-session-host-bundle.mjs';

import {buildLocalAdventureHostBundle,ADVENTURE_HOST_ASSET_PATH} from './scripts/build-adventure-host-bundle.mjs';
import {buildLocalIndependentHostBundle,INDEPENDENT_HOST_ASSET_PATH} from './scripts/build-independent-host-bundle.mjs';
const localEngineAssets=[
  {path:THREE_ASSET_PATH,build:buildLocalThreeBundle},
  {path:THREE_ADDONS_ASSET_PATH,build:buildLocalThreeAddonsBundle},
  {path:THREE_WEBGPU_ASSET_PATH,build:buildLocalThreeWebGpuBundle},
  {path:PLAYCANVAS_ASSET_PATH,build:buildLocalPlayCanvasBundle},
  {path:DECODER_ASSET_PATH,build:buildLocalDecoderBundle},
  {path:BABYLON_ASSET_PATH,build:buildLocalBabylonBundle},
  {path:BABYLON_LOADERS_ASSET_PATH,build:buildLocalBabylonLoadersBundle},
  {path:BABYLON_GUI_ASSET_PATH,build:buildLocalBabylonGuiBundle},
  {path:BABYLON_MATERIALS_ASSET_PATH,build:buildLocalBabylonMaterialsBundle},
  {path:PIXI_ASSET_PATH,build:buildLocalPixiBundle},
  {path:MATTER_ASSET_PATH,build:buildLocalMatterBundle},
  {path:HOWLER_ASSET_PATH,build:buildLocalHowlerBundle},
  {path:RAPIER2D_ASSET_PATH,build:buildLocalRapier2dBundle},
  {path:RAPIER3D_ASSET_PATH,build:buildLocalRapier3dBundle},
  {path:SESSION_HOST_ASSET_PATH,build:buildLocalSessionHostBundle},
  {path:ADVENTURE_HOST_ASSET_PATH,build:buildLocalAdventureHostBundle},
  {path:INDEPENDENT_HOST_ASSET_PATH,build:buildLocalIndependentHostBundle},
];

export default defineConfig(() => {
  const buildMeta = resolveBuildMetadata(__dirname);
  return {
    define: {
      'import.meta.env.VITE_STUDYVERSE_BUILD_ID': JSON.stringify(buildMeta.buildId),
      'import.meta.env.VITE_STUDYVERSE_BUILT_AT': JSON.stringify(buildMeta.builtAt),
    },
    plugins: [
      react(),
      tailwindcss(),
      {
        name:'local-engine-production-assets',apply:'build',
        async generateBundle(){
          for(const asset of localEngineAssets)this.emitFile({type:'asset',fileName:asset.path,source:await asset.build()});
        },
      },
      {
        name:'local-engine-development-assets',apply:'serve',
        configureServer(server){
          for(const asset of localEngineAssets){
            let bundle:Promise<string>|undefined;
            server.middlewares.use('/'+asset.path,(_req,res)=>{
              bundle??=asset.build().catch(error=>{bundle=undefined;throw error;});
              void bundle.then(code=>{res.setHeader('Content-Type','application/javascript; charset=utf-8');res.end(code);},()=>{res.statusCode=500;res.end('Local engine preparation failed.');});
            });
          }
        },
      },
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'finalize-offline-production-shell',
        apply: 'build',
        closeBundle: {order:'post',sequential:true,handler(error?: Error): void {
          if (error) return;
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
          writeOfflineShell(distDir,path.resolve(__dirname,'src/pwa/sw.js'),buildMeta);
        }}
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
