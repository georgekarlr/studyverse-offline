// Historical standalone candidate generator, using the production builder.
import {mkdirSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {buildLocalBabylonBundle} from './build-babylon-bundle.mjs';
const dir=fileURLToPath(new URL('../tests/browser/babylon-probe/',import.meta.url));
mkdirSync(dir,{recursive:true});
writeFileSync(dir+'engine.txt',await buildLocalBabylonBundle());
