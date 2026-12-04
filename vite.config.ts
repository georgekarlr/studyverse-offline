import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';
import {buildLocalThreeBundle,THREE_ASSET_PATH} from './scripts/build-three-bundle.mjs';
import {buildLocalBabylonBundle,BABYLON_ASSET_PATH} from './scripts/build-babylon-bundle.mjs';

import {buildLocalSessionHostBundle,SESSION_HOST_ASSET_PATH} from './scripts/build-session-host-bundle.mjs';

const localEngineAssets=[{path:THREE_ASSET_PATH,build:buildLocalThreeBundle},{path:BABYLON_ASSET_PATH,build:buildLocalBabylonBundle},{path:SESSION_HOST_ASSET_PATH,build:buildLocalSessionHostBundle}];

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
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        }
      },
      VitePWA({
        // A single self-contained worker controls the production origin. No development worker.
        strategies: 'injectManifest',
        srcDir: 'src/pwa',
        filename: 'sw.js',
        injectRegister: null,
        registerType: 'autoUpdate',
        includeAssets: [
          'studyverse-icon.svg',
          'apple-touch-icon.png',
          'pwa-192x192.png',
          'pwa-512x512.png',
          'pwa-maskable-512x512.png',
          'sql-wasm.wasm',
          'sql-wasm-browser.wasm',
        ],
        manifest: {
          id: '/',
          name: 'StudyVerse Offline',
          short_name: 'StudyVerse',
          description:
            'Offline-first Study Sets, eight interactive learning activities, deterministic grading, and educational games powered by local SQLite.',
          theme_color: '#070C1A',
          background_color: '#070C1A',
          display: 'standalone',
          start_url: '/',
          scope: '/',
          icons: [
            {
              src: '/pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
            {
              src: '/studyverse-icon.svg',
              sizes: 'any',
              type: 'image/svg+xml',
              purpose: 'any',
            },
          ],
        },
        injectManifest: {
          globPatterns: ['**/*.{js,mjs,css,html,ico,png,svg,wasm,woff,woff2,webmanifest,json,jpg,jpeg,webp,gif,ttf,otf}'],
          globIgnores: ['**/*.map', '**/_*', '**/sw.js', '**/dev-sw.js'],
          maximumFileSizeToCacheInBytes: 16 * 1024 * 1024,
        },
        devOptions: { enabled: false },
      }),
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
