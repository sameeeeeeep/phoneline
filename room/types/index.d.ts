export type Option = { label: string; post: string }
export type Card = {
  id: string
  seq: number
  from: string
  kind: 'ask' | 'draft'
  question: string
  why: string
  options: Option[]
}
export type Did = { id: string; seq: number; replyTo: number; text: string; why: string; takenBack: boolean }
export type Line = { seq: number; from: string; text: string; isAgent: boolean; isMine: boolean }
export type Join = { code: string; name: string }
export type RoomView = {
  roomId?: string
  name: string
  summary: string
  newCount: number
  error: string
  takeoverUntil: number
}

declare module 'claude-code' {
  interface PluginState {
    'phoneline-room': {
      cards: Shaped<Card[]>
      did: Shaped<Did[]>
      room: Shaped<RoomView>
      feed: Shaped<Line[]>
      joins: Shaped<Join[]>
    }
  }
}
