#!/usr/bin/env node
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { createServer } from '../src/server.mjs';
import { configuration } from '../src/config.mjs';
import { publicError } from '../src/errors.mjs';

try {
  const config = configuration();
  const handle = serveStdio(() => createServer(config));
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => { void handle.close(); });
} catch (error) {
  process.stderr.write(`wolf-agents-mcp: ${publicError(error).code}\n`);
  process.exitCode = 1;
}
