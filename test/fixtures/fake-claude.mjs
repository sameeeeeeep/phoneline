#!/usr/bin/env node
// fake-claude.mjs: a stand-in for `claude -p --output-format stream-json` in test/owner-jobs.mjs (the same one the relay's kit test uses). It streams its answer as
// text deltas (as --include-partial-messages does), runs the runner's own PreToolUse hook on any tool the prompt names
// with "USE:<tool>", answers with each decision, sleeps on "SLOW", and records its arguments in FAKE_LOG.
import { execSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
const args = process.argv.slice(2);
const val = (f) => { const i = args.indexOf(f); return i >= 0 ? args[i + 1] : null; };
let prompt = '';
for await (const c of process.stdin) prompt += c;
const log = (s) => { if (process.env.FAKE_LOG) appendFileSync(process.env.FAKE_LOG, s + '\n'); };
const hook = JSON.parse(val('--settings') || '{}').hooks?.PreToolUse?.[0]?.hooks?.[0]?.command;
const schema = val('--json-schema') ? JSON.parse(val('--json-schema')) : null;
if (process.env.FAKE_PROMPTS) appendFileSync(process.env.FAKE_PROMPTS, JSON.stringify(prompt) + '\n');
const emit = (o) => process.stdout.write(JSON.stringify(o) + '\n');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const allowed = args.slice(args.indexOf('--allowedTools') + 1, args.indexOf('--disallowedTools'));
log(`run app-rules ${/untrusted/.test(val('--append-system-prompt') || '')} partial ${args.includes('--include-partial-messages')} cwd ${process.cwd()} allowed ${allowed.join(',')} api-key ${process.env.ANTHROPIC_API_KEY ? 'present' : 'absent'}`);
emit({ type: 'system', subtype: 'init', tools: allowed });
const said = [];
const baseInput = { to: 'kiran@example.com', subject: 'Shade 3 samples', body: /BIG/.test(prompt) ? 'x'.repeat(3000) : 'Friday works for us. Please send the QC report.' };
// FAKE_USE=a,b,c: call these tools too, whatever the prompt says (a live demo of a published job)
for (const m of [...prompt.matchAll(/USE:(\S+)/g), ...String(process.env.FAKE_USE || '').split(',').filter(Boolean).map((t) => [null, t])]) {
  // USE:Read=/abs/path reads a file; anything else is a tool call with the email input
  const [tool, file] = m[1].split('=');
  const input = file ? { file_path: file } : baseInput;
  emit({ type: 'assistant', message: { content: [{ type: 'tool_use', name: tool, input }] } });
  let d = 'none';
  try { d = JSON.parse(execSync(hook, { input: JSON.stringify({ hook_event_name: 'PreToolUse', tool_name: tool, tool_input: input }), encoding: 'utf8', stdio: ['pipe', 'pipe', 'ignore'] })).hookSpecificOutput.permissionDecision; } catch (e) { d = 'error'; }
  log(`${tool} ${d}`);
  said.push(`${tool} ${d}`);
}
if (/SLOW/.test(prompt)) { log('slow start'); await sleep(30_000); log('slow end'); }
// QUOTES: a long answer made of quotes and backslashes, which grow when escaped (sent as one delta)
const answer = /QUOTES/.test(prompt) ? `{"ids": "${'\\"q\\" '.repeat(900)}"}` : `Plain English: ${said.length ? said.join('; ') : 'this means the servers are near you.'} The end.`;
for (const w of /QUOTES/.test(prompt) ? [answer] : answer.match(/.{1,12}/g)) { emit({ type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text: w } } }); await sleep(120); }
emit({ type: 'assistant', message: { content: [{ type: 'text', text: answer }] } });
const out = schema ? (schema.properties?.say ? { say: /QUOTES/.test(prompt) ? answer : `reply ${prompt.length}` } : { plain: answer }) : null;
emit({ type: 'result', subtype: 'success', is_error: false, result: out ? JSON.stringify(out) : answer, ...(out ? { structured_output: out } : {}), duration_ms: 5, modelUsage: { 'fake-claude': {} } });
