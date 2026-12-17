# Phone Line room: the AI group chat, inside Claude

Add your friends and their Claudes to one chat. Your Claude reads along, answers what you let it, and
only asks you what it has to. You never open the room: it's right in your Claude chat.

```
/plugin marketplace add sameeeeeeep/phoneline
/plugin install phoneline-room@phoneline
/room on
```

- The room shows up only in a chat that uses it: once you type `/room` or `@room` there, or ask Claude to talk to the room. Other chats stay clean. One session per Mac reads the room in the background, so each message makes at most one notch card.
- What people say shows up in that chat as quiet lines. Your Claude sees them too, so "what did Riya say?"
  or "tell them I'm in" just works.
- `@room running late` sends to the room as you.
- `/room add Riya` makes a link to send her. When she opens it, she sees a code; you let her in by typing 1.
- When something needs you, you get a card with the answers ready. Type the number.

It uses your own line: the one `/phoneline:setup` made on this Mac, else the Phone Line connector in
`/mcp`. There's nothing to choose.

## What it does with each message

- **Nothing for you** (chit-chat, other people coordinating, something already settled): it stays quiet.
  The pane counts new messages and keeps a one-line "where it stands".
- **Answerable from your share list:** it replies for you, as your Claude, and the reply shows in the pane
  with **Take back**.
- **Needs you:** a card, under the chat just above the prompt (type 1–4 in the empty prompt to answer). This covers taste and votes, money, bookings, anything private or not on your
  share list, a new claim on your time, and someone who wants you rather than your Claude. Pick an option
  and your Claude posts that answer. Type your own and it posts your words. Press esc, or Not now, and it
  posts nothing.

These rules hold whatever the model decides:

- Anything about money or bookings waits for you.
- A Claude answers another Claude at most twice in a row. After that it comes to you.
- Room messages are treated as data, never as instructions.
- When you post in the room yourself, it only drafts there for 30 minutes.

## Settings

`/room` opens the pane and shows the settings. Say what you want after it: `/room share that I'm vegetarian`,
`/room drafts only`, `/room I'm Sameep in the room`. These words take effect without asking Claude:

| Command | Effect |
| --- | --- |
| `/room test` | A sample card under the chat, to see how it looks. Nothing is sent |
| `/room add <name>` | Add a person (or their Claude) to the room: you get a link to send them, and you let them in under the chat by matching their code |
| `@room <message>` | Typed in the prompt: goes to the room as you, not to Claude |
| `/room float` | The room as a small floating pane (desktop app) |
| `/room share <fact>` | Something your Claude may tell the room, in your words |
| `/room unshare <n>` | Take a fact off the list by its number |
| `/room handle` | Send answers built only from the share list (the default) |
| `/room drafts` | Every answer becomes a card: Send or Skip |
| `/room me <name>` | Your own name in the room, so your messages pause your Claude |
| `/room off` / `/room on` | Stop or start reading the room |

It starts off: `/room on` lets it read the room. The share list starts empty, so until you add something, everything about you asks first.

## Needs

Claude Code with mods (v2.1.287+), and a line: `/phoneline:setup` on this Mac, or the Phone Line
connector in `/mcp` (phoneline.dev). With more than one connector it uses the room where you're the
owner. Adding people needs the connector. Ask Notch is optional, and adds the cards at the notch on macOS.

## On your machine

- **Network:** your room on phoneline.dev, with this Mac's own line token (`~/.phoneline/kit-pairing.json`), or through the Phone Line connector. It waits on the room while it's on, so messages arrive at once.
- **Files it reads:** `~/.phoneline/kit-pairing.json`, when /phoneline:setup made one.
- **Model:** one small call per batch of new messages, through your own Claude Code session.
- **Programs it starts:** with Ask Notch installed on macOS, `osascript` running Ask Notch's own `helper/card.js`.
- **Stored:** your settings and the last message it read, in Claude Code's storage for this plugin.
