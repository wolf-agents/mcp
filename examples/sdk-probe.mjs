#!/usr/bin/env node
// Official SDK probe. Install @modelcontextprotocol/client@2.3.1 beside this
// script's package for lab use; it is a dev dependency, not a runtime dependency.
// Default: list tools only. Optional stdin: {"name":"usage_get","arguments":{}}.
// The program started by stdio is the actual installed tarball entry, not a
// source checkout. No LLM service is involved.
import path from 'node:path';
import { configuration, nodeMessage, supportsNode } from '../src/config.mjs';
import { publicError, redact, WolfError } from '../src/errors.mjs';

let client;
if (!supportsNode()) {
  const error = { code: 'unsupported_node', message: nodeMessage() };
  process.stdout.write(`${JSON.stringify({ outcome: 'probe_error', error })}\n`);
  process.exitCode = 1;
} else try {
  const { Client } = await import('@modelcontextprotocol/client');
  const { StdioClientTransport } = await import('@modelcontextprotocol/client/stdio');
  const config = configuration(), entry = process.env.WOLF_AGENTS_MCP_ENTRY;
  if (!entry || !path.isAbsolute(entry)) throw new WolfError('probe_installed_entry_required');
  const allowedEnv = ['PATH', 'NODE_EXTRA_CA_CERTS', 'WOLF_AGENTS_API_ORIGIN', 'WOLF_AGENTS_API_KEY', 'WOLF_AGENTS_DOWNLOAD_DIR', 'WOLF_AGENTS_LAB_MODE'];
  const env = Object.fromEntries(allowedEnv.filter(key => process.env[key] !== undefined).map(key => [key, process.env[key]]));
  const transport = new StdioClientTransport({ command: process.execPath, args: [entry], env, stderr: 'pipe' });
  // Do not reproduce arbitrary child logs: log only whether any output occurred.
  let stderrBytes = 0;
  transport.stderr?.on('data', value => { stderrBytes += value.length; });
  client = new Client({ name: 'wolf-agents-package-probe', version: '1.0.0' });
  await client.connect(transport);
  let input = '';
  if (!process.stdin.isTTY) for await (const chunk of process.stdin) {
    input += chunk;
    if (Buffer.byteLength(input) > 16_384) throw new WolfError('probe_input_limit');
  }
  let result;
  if (input.trim()) {
    const request = JSON.parse(input);
    result = await client.callTool(request, undefined, { timeout: 155_000 });
  } else {
    const listed = await client.listTools();
    result = { server: client.getServerVersion(), tools: listed.tools.map(tool => ({ name: tool.name,
      annotations: tool.annotations, inputSchema: tool.inputSchema, outputSchema: tool.outputSchema })) };
  }
  process.stdout.write(`${JSON.stringify(redact({ result, stderr_bytes: stderrBytes }, config.token))}\n`);
  if (result.isError) process.exitCode = 1;
} catch (error) {
  process.stdout.write(`${JSON.stringify({ outcome: 'probe_error', error: publicError(error) })}\n`); process.exitCode = 1;
} finally { await client?.close(); }
