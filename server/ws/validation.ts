import { ClientEvent, MAX_PLAYERS, MIN_PLAYERS, ROLE_META, needsRoomContext, type Message } from '@avalon/shared';

const record = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const text = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0 && value.length <= 128;
const config = (value: unknown): boolean => record(value) && Object.entries(value).every(([key, item]) => {
  if (key === 'playerCount') return Number.isInteger(item) && Number(item) >= MIN_PLAYERS && Number(item) <= MAX_PLAYERS;
  return (key === 'useLancelot' || key === 'useLadyOfLake') && typeof item === 'boolean';
});

/** Validate untrusted JSON before any handler can read or mutate room state. */
export function validClientMessage(value: unknown): value is Message {
  if (!record(value) || typeof value.type !== 'string' || !Object.values(ClientEvent).includes(value.type as ClientEvent) || !record(value.payload)) return false;
  if (needsRoomContext(value.type) && (!record(value.context) || !text(value.context.roomId) || !text(value.context.actionId))) return false;
  const p = value.payload;
  switch (value.type) {
    case ClientEvent.CREATE_ROOM: return p.config === undefined || config(p.config);
    case ClientEvent.UPDATE_CONFIG: return config(p.config);
    case ClientEvent.JOIN_ROOM: return text(p.roomId) && (p.switchFrom === undefined ||
      (record(p.switchFrom) && text(p.switchFrom.roomId) && text(p.switchFrom.actionId)));
    case ClientEvent.PROPOSE_TEAM: return Array.isArray(p.seats) && p.seats.length <= MAX_PLAYERS &&
      p.seats.every(seat => Number.isInteger(seat) && seat >= 0 && seat < MAX_PLAYERS) && new Set(p.seats).size === p.seats.length;
    case ClientEvent.VOTE: return typeof p.approve === 'boolean';
    case ClientEvent.QUEST_ACTION: return typeof p.fail === 'boolean';
    case ClientEvent.REMOVE_PLAYER:
    case ClientEvent.LADY_INSPECT:
    case ClientEvent.ASSASSINATE: return text(p.targetOpenid);
    case ClientEvent.DEBUG_SET_ROLES: return Array.isArray(p.assignments) && p.assignments.length <= MAX_PLAYERS &&
      p.assignments.every(item => record(item) && text(item.openid) && typeof item.role === 'string' && Object.hasOwn(ROLE_META, item.role)) &&
      new Set(p.assignments.map(item => item.openid)).size === p.assignments.length;
    default: return Object.keys(p).length === 0;
  }
}
