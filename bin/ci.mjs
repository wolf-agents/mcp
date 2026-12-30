#!/usr/bin/env node
import { nodeMessage, supportsNode } from '../src/config.mjs';
import { publicError } from '../src/errors.mjs';

if (!supportsNode()) {
  const error = { code: 'unsupported_node', message: nodeMessage(), temporary: false, uncertain: false };
  process.stdout.write(`${JSON.stringify({ outcome: 'error', error })}\n`);
  process.exitCode = 1;
} else try {
  const { cli } = await import('../src/ci.mjs');
  process.exitCode = await cli();
}
catch (error) { process.stdout.write(`${JSON.stringify({ outcome: 'error', error: publicError(error) })}\n`); process.exitCode = 1; }
