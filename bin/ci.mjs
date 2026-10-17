#!/usr/bin/env node
import { cli } from '../src/ci.mjs';
import { publicError } from '../src/errors.mjs';

try { process.exitCode = await cli(); }
catch (error) { process.stdout.write(`${JSON.stringify({ outcome: 'error', error: publicError(error) })}\n`); process.exitCode = 1; }
