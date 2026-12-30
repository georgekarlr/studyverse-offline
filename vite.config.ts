import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import {resolveBuildMetadata, writeOfflineShell} from './scripts/build-offline-shell.mjs';
import {
  buildLocalPlayCanvasBundle,PLAYCANVAS_ASSET_PATH,
  buildAmmoBundle,AMMO_ASSET_PATH,
  buildBasisBundle,BASIS_ASSET_PATH,
} from './scripts/build-renderer-packages.mjs';
import {buildLocalSessionHostBundle,SESSION_HOST_ASSET_PATH} from './scripts/build-session-host-bundle.mjs';

import {buildLocalAdventureHostBundle,ADVENTURE_HOST_ASSET_PATH} from './scripts/build-adventure-host-bundle.mjs';
import {buildLocalIndependentHostBundle,INDEPENDENT_HOST_ASSET_PATH} from './scripts/build-independent-host-bundle.mjs';
const localEngineAssets=[
  {path:AMMO_ASSET_PATH,build:buildAmmoBundle},
  {path:BASIS_ASSET_PATH,build:buildBasisBundle},
  {path:PLAYCANVAS_ASSET_PATH,build:buildLocalPlayCanvasBundle},
  {path:SESSION_HOST_ASSET_PATH,build:buildLocalSessionHostBundle},
  {path:ADVENTURE_HOST_ASSET_PATH,build:buildLocalAdventureHostBundle},
  {path:INDEPENDENT_HOST_ASSET_PATH,build:buildLocalIndependentHostBundle},
];

export default defineConfig(() => {
  const buildMeta = resolveBuildMetadata(import.meta.dirname);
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
          const distDir = path.resolve(import.meta.dirname, 'dist');
          const srcAssets = path.resolve(import.meta.dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
          writeOfflineShell(distDir,path.resolve(import.meta.dirname,'src/pwa/sw.js'),buildMeta);
        }}
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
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
