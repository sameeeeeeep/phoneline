// The line: how this mod reaches your room. You never pick it.
//
// 1. This Mac's own line, the one /phoneline:setup made (~/.phoneline/kit-pairing.json): the relay's
//    JSON API with the runner's token. Your Claude in the room is the same member that serves your pages.
// 2. Otherwise a Phone Line connector in /mcp: the one where you're the owner, else the first that answers.

import type { EngineInterface } from 'claude-code'

import { parseJoin, parseMessages, textOf } from './room'
import type { Me, Msg } from './room'

type $ = EngineInterface

export type Read = { messages: Msg[]; lastSeq: number | null } | { error: string; isGone: boolean }

export type Line = {
  via: 'this Mac' | 'connector'
  me: Me
  // Your own seats in the room (your phone, the room page): what they post is you.
  you: string[]
  read: (since: number) => Promise<Read>
  wait: (since: number) => Promise<void>
  // Resolves null when sent, else why not.
  send: (a: { text: string; replyTo?: number; clientId: string; to?: string }) => Promise<string | null>
  // Owner tools the connector has (invite, list_requests, approve_request, deny_request).
  owner: ((tool: string, args: Record<string, unknown>) => Promise<{ isOk: boolean; text: string }>) | null
}

const SERVERS = ['Phone Line', 'claude.ai Phone Line', 'Phone_Line', 'phoneline']

type Pairing = { relay: string; room: string; token: string; me?: string | null }
type RelayMsg = {
  seq: number
  from: { id: string; name: string; kind: string }
  to: string | null
  to_id: string | null
  type: string
  text: string
}

// The relay's message, as this mod reads it: `to` is "all", our own name, or someone else's.
export function fromRelay(m: RelayMsg, me: Me): Msg {
  const to = m.to_id ? (m.to_id === me.memberId ? me.name : m.to || 'someone') : m.to || 'all'
  return { seq: m.seq, from: m.from.name, kind: m.from.kind, memberId: m.from.id, to, type: m.type, text: m.text }
}

export async function openLine($: $, server: string): Promise<Line | null> {
  if (server) return viaConnector($, [server])
  // Calls and messages must come from the same chat. This Mac's line can be a different room
  // (the one that serves your pages) from your chat in the connector: then the connector's chat wins.
  const [own, chat] = await Promise.all([viaPairing($), viaConnector($, SERVERS).catch(() => null)])
  return pickLine(own, chat)
}

export function pickLine(own: Line | null, chat: Line | null): Line | null {
  if (own && chat && own.me.roomId !== chat.me.roomId) return chat
  return own || chat
}

async function viaPairing($: $): Promise<Line | null> {
  let pair: Pairing | null = null
  try {
    const r = await $.process.run(['/bin/sh', '-c', 'cat "$HOME/.phoneline/kit-pairing.json" 2>/dev/null'], { timeoutMs: 3000 })
    pair = JSON.parse(r.stdout || 'null')
  } catch {
    return null
  }
  if (!pair || !pair.relay || !pair.room || !pair.token || !/^https:\/\//.test(pair.relay)) return null
  const base = pair.relay.replace(/\/+$/, '').replace('https://line.sameep.ai', 'https://phoneline.dev') + '/r/' + encodeURIComponent(pair.room)
  const headers = { authorization: 'Bearer ' + pair.token, 'content-type': 'application/json' }
  const get = async (path: string, timeoutMs = 15000) => {
    const r = await $.http.fetch(base + path, { headers, timeoutMs })
    let data: Record<string, unknown> = {}
    try { data = JSON.parse(r.text) } catch {}
    return { status: r.status, data }
  }

  let helper: Line | null | undefined
  const first = await get('/messages?since=0&limit=1').catch(() => null)
  if (!first || first.status !== 200) return null
  const members = await get('/members').catch(() => null)
  const list = (members?.data.members as { id: string; name: string; kind: string; role: string }[] | undefined) || []
  const myId = String(first.data.me || pair.me || '')
  const mine = list.find((m) => m.id === myId)
  const me: Me = { room: 'Your line', roomId: pair.room, name: mine?.name || 'Your Claude', memberId: myId, lastSeq: Number(first.data.last_seq || 0) }

  return {
    via: 'this Mac',
    me,
    you: list.filter((m) => m.kind === 'human' && m.role === 'owner').map((m) => m.id),
    read: async (since) => {
      const r = await get('/messages?since=' + since + '&limit=50')
      if (r.status === 401 || r.status === 404) return { error: 'This Mac is no longer in your room. Run /phoneline:setup again.', isGone: true }
      if (r.status !== 200) return { error: 'The room didn\'t answer. Trying again.', isGone: false }
      const raw = (r.data.messages as RelayMsg[] | undefined) || []
      return { messages: raw.map((m) => fromRelay(m, me)), lastSeq: Number(r.data.last_seq ?? since) }
    },
    wait: async (since) => { await get('/wait?since=' + since + '&timeout=25', 40000).catch(() => undefined) },
    send: async ({ text, replyTo, clientId, to }) => {
      const r = await $.http.fetch(base + '/messages', {
        method: 'POST', headers, timeoutMs: 15000,
        body: JSON.stringify({ type: 'chat', text, client_id: clientId, ...(replyTo ? { reply_to: replyTo } : {}), ...(to ? { to } : {}) }),
      }).catch(() => null)
      return r && r.ok ? null : 'the room didn\'t take it' + (r ? ' (' + r.status + ')' : '')
    },
    // Adding people needs owner tools, which only a connector has.
    owner: async (tool, args) => {
      if (helper === undefined) helper = await viaConnector($, SERVERS).catch(() => null)
      // Only a connector in this same room: another room's calls would ring for a chat you can't see.
      const c = helper && helper.me.roomId === pair!.room ? helper : null
      if (!c || !c.owner) return { isOk: false, text: 'Adding people needs the Phone Line connector in /mcp (not an owner here: forbidden).' }
      return c.owner(tool, args)
    },
  }
}

async function viaConnector($: $, servers: string[]): Promise<Line | null> {
  let pick: { server: string; me: Me } | null = null
  for (const server of servers) {
    try {
      const r = await $.mcp.call(server, 'join_room', {})
      const text = textOf(r)
      const me = !r.isError ? parseJoin(text) : null
      if (!me) continue
      if (/\bowner\b/.test(text)) { pick = { server, me }; break }
      if (!pick) pick = { server, me }
    } catch {}
  }
  if (!pick) return null
  const { server, me } = pick
  const call = async (tool: string, args: Record<string, unknown>) => {
    const r = await $.mcp.call(server, tool, args)
    return { isOk: !r.isError, text: textOf(r) }
  }
  return {
    via: 'connector',
    me,
    you: [],
    read: async (since) => {
      const r = await call('read_messages', { since_seq: since, limit: 50 })
      if (!r.isOk) return { error: /revoked|gone/i.test(r.text) ? 'This connection was removed from the room.' : 'The room didn\'t answer. Trying again.', isGone: /revoked|gone/i.test(r.text) }
      return parseMessages(r.text)
    },
    wait: async (since) => { await call('wait_for_message', { since_seq: since, timeout_s: 25 }).catch(() => undefined) },
    send: async ({ text, replyTo, clientId, to }) => {
      const r = await call('send_message', { text, client_id: clientId, ...(replyTo ? { reply_to: replyTo } : {}), ...(to ? { to } : {}) })
      return r.isOk ? null : r.text.slice(0, 120)
    },
    owner: call,
  }
}
