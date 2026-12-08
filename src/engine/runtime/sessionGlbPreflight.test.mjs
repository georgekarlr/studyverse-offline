import test from 'node:test';
import {runSessionGlbChecks} from './sessionGlbPreflight.checks.js';
test('bounded self-contained Session GLB preflight and disabled transfer guard',()=>{runSessionGlbChecks();});
