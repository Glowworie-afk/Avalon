import Taro from '@tarojs/taro'
import { getToken } from './request'
import { makeMessage, ServerEvent, type Message, type EventType, type PublicRoom } from '@avalon/shared'

const WS_BASE = __WS_ORIGIN__
type Listener = (msg: Message) => void
let task: Taro.SocketTask | null = null
let connectedToken = ''
let pending: Promise<Taro.SocketTask> | null = null
const listeners = new Set<Listener>()

/** Resolve only after authenticated WELCOME, not the transport's onOpen. */
export function connectSocket(): Promise<Taro.SocketTask> {
  const token = getToken()
  if (!token) return Promise.reject(new Error('未登录，无法连接房间'))
  return new Promise((resolve, reject) => {
    let socket: Taro.SocketTask | null = null
    let expired = false
    const timer = setTimeout(() => {
      expired = true
      reject(new Error('连接超时，请返回首页后重新打开邀请'))
      socket?.close({})
    }, 10000)
    Taro.connectSocket({ url: `${WS_BASE}?token=${encodeURIComponent(token)}` }).then(s => {
      if (expired) { s.close({}); return }
      socket = s
      task = s
      connectedToken = token
      s.onMessage(res => {
        if (task !== s) return
        let msg: Message
        try { msg = JSON.parse(res.data as string) } catch { return }
        if (msg.type === ServerEvent.WELCOME) { clearTimeout(timer); resolve(s) }
        listeners.forEach(fn => fn(msg))
      })
      s.onClose(() => {
        clearTimeout(timer)
        if (task === s) { task = null; connectedToken = '' }
        reject(new Error('连接已断开，请返回首页后重新打开邀请'))
      })
      s.onError(() => {
        clearTimeout(timer)
        reject(new Error('无法连接房间，请检查网络'))
        if (task === s) { task = null; connectedToken = '' }
        s.close({})
      })
    }).catch(error => { clearTimeout(timer); reject(error) })
  })
}

export function ensureSocket(): Promise<Taro.SocketTask> {
  if (pending) return pending
  if (task && connectedToken === getToken()) return Promise.resolve(task)
  closeSocket()
  pending = connectSocket().finally(() => { pending = null })
  return pending
}

export function sendMessage<T>(type: EventType, payload: T, room?: PublicRoom | null): void {
  if (!task) {
    listeners.forEach(fn => fn(makeMessage(ServerEvent.ERROR, { message: '连接已断开，请重新进入房间' })))
    return
  }
  const message = makeMessage(type, payload)
  if (room?.actionId) message.context = { roomId: room.roomId, actionId: room.actionId }
  task.send({ data: JSON.stringify(message), fail: () => {
    listeners.forEach(fn => fn(makeMessage(ServerEvent.ERROR, { message: '发送失败，请检查网络并重新进入房间' })))
  } })
}

export function onMessage(fn: Listener): () => void {
  listeners.add(fn)
  return () => { listeners.delete(fn) }
}

export function closeSocket(): void {
  task?.close({})
  task = null
  connectedToken = ''
}
