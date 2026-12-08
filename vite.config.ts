import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import {writeOfflineShell} from './scripts/build-offline-shell.mjs';
import {buildLocalThreeBundle,THREE_ASSET_PATH} from './scripts/build-three-bundle.mjs';
import {buildLocalBabylonBundle,BABYLON_ASSET_PATH} from './scripts/build-babylon-bundle.mjs';

import {buildLocalSessionHostBundle,SESSION_HOST_ASSET_PATH} from './scripts/build-session-host-bundle.mjs';

import {buildLocalAdventureHostBundle,ADVENTURE_HOST_ASSET_PATH} from './scripts/build-adventure-host-bundle.mjs';
import {buildLocalIndependentHostBundle,INDEPENDENT_HOST_ASSET_PATH} from './scripts/build-independent-host-bundle.mjs';
const localEngineAssets=[{path:THREE_ASSET_PATH,build:buildLocalThreeBundle},{path:BABYLON_ASSET_PATH,build:buildLocalBabylonBundle},{path:SESSION_HOST_ASSET_PATH,build:buildLocalSessionHostBundle},{path:ADVENTURE_HOST_ASSET_PATH,build:buildLocalAdventureHostBundle},{path:INDEPENDENT_HOST_ASSET_PATH,build:buildLocalIndependentHostBundle}];

export default defineConfig(() => {
  // Only the explicitly isolated loopback build may include the acceptance page.
  const fixture=process.env.STUDYVERSE_P06_RESTART_FIXTURE==='1';
  if(fixture&&(process.env.VITE_SUPABASE_URL!=='http://127.0.0.1:4175'||process.env.VITE_STUDYVERSE_API_URL!=='http://127.0.0.1:4175'||process.env.VITE_SUPABASE_PUBLISHABLE_KEY!=='p05-disposable-public-fixture-key'))throw Error('P06 restart fixture requires the disposable loopback environment.');
  return {
    ...(fixture?{build:{rollupOptions:{input:{main:path.resolve(__dirname,'index.html'),p06Restart:path.resolve(__dirname,'tests/browser/p06-restart.html')}}}}:{}),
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
          writeOfflineShell(distDir,path.resolve(__dirname,'src/pwa/sw.js'),fixture);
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
