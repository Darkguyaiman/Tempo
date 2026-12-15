import { databaseOptions } from '../src/config/env.js';
import { runDatabase } from './database-runner.mjs';
await runDatabase(databaseOptions,{schema:true});
