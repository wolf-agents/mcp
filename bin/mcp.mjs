#!/usr/bin/env node
import { configuration, nodeMessage, supportsNode } from '../src/config.mjs';
import { publicError } from '../src/errors.mjs';

if (!supportsNode()) {
  process.stderr.write(`${nodeMessage()}\n`);
  process.exitCode = 1;
} else if (process.argv[2] === 'setup') {
  const { setup } = await import('../src/setup.mjs');
  process.exitCode = await setup({ args: process.argv.slice(3) });
} else try {
  const config = configuration();
  const { serveStdio } = await import('@modelcontextprotocol/server/stdio');
  const { createServer } = await import('../src/server.mjs');
  const handle = serveStdio(() => createServer(config));
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => { void handle.close(); });
} catch (error) {
  process.stderr.write(`wolf-agents-mcp: ${publicError(error).code}\n`);
  process.exitCode = 1;
}
