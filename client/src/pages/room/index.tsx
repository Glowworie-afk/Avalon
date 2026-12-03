import { useEffect, useRef, useState } from 'react'
import { View, Text, Button, Image } from '@tarojs/components'
import Taro, { useRouter, useShareAppMessage, useDidHide, useDidShow } from '@tarojs/taro'
import { ensureSocket, sendMessage, onMessage } from '../../utils/socket'
import { ensureLogin, whoAmI } from '../../utils/auth'
import { invitationPath, prepareInvitation } from '../../utils/invitation'
import { getProfile } from '../../utils/profile'
import RoleDeal from '../../components/RoleDeal'
import GameBoard from '../../components/GameBoard'
import DebugControls from '../../components/DebugControls'
import {
  ClientEvent,
  ServerEvent,
  buildRoleList,
  type PublicRoom,
  type GameConfig,
  type RoomUpdatePayload,
  type ErrorPayload,
  type QuestResultPayload,
  type GameOverPayload,
  type LadyResultPayload,
  type RoleInfoPayload,
  type RoleInfo,
  type Role,
} from '@avalon/shared'
import './index.scss'


export default function Room() {
  const router = useRouter()
  const mode = router.params.mode ?? 'join'
  const targetRoomId = router.params.roomId
  const lan = router.params.lan
  const lake = router.params.lake
  const visible = useRef(true)
  useDidHide(() => { visible.current = false })
  useDidShow(() => { visible.current = true })

  const [room, setRoom] = useState<PublicRoom | null>(null)
  const [myOpenid, setMyOpenid] = useState('')
  const [roleInfo, setRoleInfo] = useState<RoleInfo | null>(null)
  const [questResult, setQuestResult] = useState<QuestResultPayload | null>(null)
  const [gameOver, setGameOver] = useState<GameOverPayload | null>(null)
  const [ladyResult, setLadyResult] = useState<LadyResultPayload | null>(null)
  const [dealDone, setDealDone] = useState(false)
  const [debugRoles, setDebugRoles] = useState<Record<string, Role>>({})
  const roomIdRef = useRef('')
  const [error, setError] = useState('')
  const [now, setNow] = useState(Date.now())
  const [leaving, setLeaving] = useState(false)

  useEffect(() => {
    if (!room?.hostReconnectDeadline) return
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [room?.hostReconnectDeadline])

  useShareAppMessage(() => ({
    title: '快来玩阿瓦隆！点我直接加入房间',
    path: roomIdRef.current
      ? invitationPath(roomIdRef.current)
      : '/pages/index/index',
  }))

  useEffect(() => {
    setRoom(null)
    setRoleInfo(null)
    setDealDone(false)
    setGameOver(null)
    setQuestResult(null)
    setLadyResult(null)
    roomIdRef.current = ''
    let unsub = () => {}
    let cancelled = false
    let waiting = true
    let confirming = false
    let invitationId = ''
    let timer: ReturnType<typeof setTimeout> | undefined
    const armTimeout = () => {
      clearTimeout(timer)
      timer = setTimeout(() => { if (!cancelled && waiting) setError('加入房间超时，请返回首页后重新打开邀请') }, 10000)
    }
    ;(async () => {
      try {
        if (mode === 'join') {
          const invitation = await prepareInvitation(targetRoomId, ensureLogin, getProfile)
          if (cancelled) return
          invitationId = invitation.roomId
          if (invitation.needsNickname) {
            await Taro.redirectTo({ url: invitationPath(invitationId, true) })
            return
          }
        } else { await ensureLogin() }
        if (cancelled) return
        setMyOpenid(await whoAmI())
        await ensureSocket()
        if (cancelled) return
        unsub = onMessage((msg) => {
          if (cancelled || !visible.current) return
          if (msg.type === ServerEvent.ROOM_UPDATE) {
            const r = (msg.payload as RoomUpdatePayload).room
            if (mode === 'join' && r.roomId !== invitationId) return
            waiting = false
            clearTimeout(timer)
            roomIdRef.current = r.roomId
            setRoom(r)
            setError('')
          } else if (msg.type === ServerEvent.ROOM_LEFT && roomIdRef.current) {
            setLeaving(false)
            setRoom(null)
            roomIdRef.current = ''
            if ((msg.payload as { reason: string }).reason === 'removed') {
              Taro.reLaunch({ url: '/pages/index/index?notice=removed' })
            } else {
              Taro.reLaunch({ url: '/pages/index/index' })
            }
          } else if (msg.type === ServerEvent.ERROR) {
            clearTimeout(timer)
            const failure = msg.payload as ErrorPayload
            if (failure.code === 'ROOM_CONFLICT' && failure.currentRoom && failure.targetRoomId === invitationId) {
              if (confirming) return
              confirming = true
              const previous = failure.currentRoom
              Taro.showModal({ title: '切换房间', content: '是否退出当前大厅并加入好友邀请的房间？' }).then(result => {
                if (cancelled || !visible.current) return
                if (!result.confirm) { setError('已取消换房，你仍在原大厅'); return }
                armTimeout()
                sendMessage(ClientEvent.JOIN_ROOM, { roomId: invitationId, switchFrom: { roomId: previous.roomId, actionId: previous.actionId } })
              }).catch(() => { if (!cancelled) setError('未能完成换房，请返回首页后重新打开邀请') })
                .finally(() => { confirming = false })
              return
            }
            setLeaving(false)
            setError(failure.message)
          } else if (!roomIdRef.current) {
            return
          } else if (msg.type === ServerEvent.GAME_STARTED) {
            setDealDone(false)
            Taro.showToast({ title: '游戏开始', icon: 'none' })
          } else if (msg.type === ServerEvent.ROLE_INFO) {
            const payload = msg.payload as RoleInfoPayload
            setRoleInfo(payload.info)
            if (payload.restored) setDealDone(true)
          } else if (msg.type === ServerEvent.QUEST_RESULT) {
            setQuestResult(msg.payload as QuestResultPayload)
          } else if (msg.type === ServerEvent.GAME_OVER) {
            setGameOver(msg.payload as GameOverPayload)
          } else if (msg.type === ServerEvent.LADY_RESULT) {
            const result = msg.payload as LadyResultPayload
            setLadyResult(result)
          }
        })

        armTimeout()
        if (mode === 'create') {
          const config: GameConfig = {
            playerCount: lan === '1' ? 7 : 5,
            useLancelot: lan === '1',
            useLadyOfLake: lake === '1',
          }
          sendMessage(ClientEvent.CREATE_ROOM, { config })
        } else {
          sendMessage(ClientEvent.JOIN_ROOM, { roomId: invitationId })
        }
      } catch (e: any) {
        if (cancelled) return
        clearTimeout(timer)
        setError(e?.message || '连接失败')
        Taro.showToast({ title: e?.message || '连接失败', icon: 'none' })
      }
    })()
    return () => { cancelled = true; clearTimeout(timer); unsub() }
  }, [mode, targetRoomId, lan, lake])

  useEffect(() => {
    if (!room || room.status !== 'waiting' || room.players.length < (room.config.useLancelot ? 7 : 5)) return

    const rolePool = buildRoleList(room.players.length, room.config)
    if (rolePool.length !== room.players.length) return

    setDebugRoles((prev) => {
      const next: Record<string, Role> = {}
      room.players
        .slice()
        .sort((a, b) => a.seat - b.seat)
        .forEach((player, index) => {
          next[player.openid] = prev[player.openid] ?? rolePool[index]!
        })
      return next
    })
  }, [room])


  const me = room?.players.find((p) => p.openid === myOpenid)
  const isHost = !!me?.isHost
  const total = 10
  const minimum = room?.config.useLancelot ? 7 : 5
  const joined = room?.players.length ?? 0

  const roleOptions = room && joined >= minimum ? buildRoleList(room.players.length, room.config) : []
  const showDebugRolePicker = process.env.NODE_ENV === 'development' && isHost && joined >= minimum && roleOptions.length === joined && room?.status === 'waiting'

  const toggleReady = () => sendMessage(ClientEvent.TOGGLE_READY, {}, room)
  const startGame = () => {
    if (showDebugRolePicker) {
      sendMessage(ClientEvent.DEBUG_SET_ROLES, {
        assignments: room!.players.map((p) => ({
          openid: p.openid,
          role: debugRoles[p.openid] ?? roleOptions[p.seat]!,
        })),
      }, room)
    }
    sendMessage(ClientEvent.START_GAME, {}, room)
  }
  const debugFillBots = () => sendMessage(ClientEvent.DEBUG_FILL_BOTS, {}, room)

  const leave = () => {
    sendMessage(ClientEvent.LEAVE_ROOM, {}, room)
    setLeaving(true)
  }

  if (!room) {
    return (
      <View className='room-page loading'>
        <Text className='loading-icon'>🛡️</Text>
        <Text>{error || '集结骑士中…'}</Text>
        {error && <Button onClick={() => Taro.reLaunch({ url: '/pages/index/index' })}>返回首页</Button>}
      </View>
    )
  }
  if ((room.status === 'playing' || gameOver) && room.game) {
    
    // 分支 A：发牌抽卡动画
    if (!gameOver && !dealDone && roleInfo) {
      // 👉 直接 return 组件，不要套在任何 View 里
      return <RoleDeal room={room} roleInfo={roleInfo} onComplete={() => setDealDone(true)} />
    }

    // 分支 B：正式进入对局主盘面
    // 👉 直接 return GameBoard，彻底摆脱 room-page 的样式束缚！
    return (
      <GameBoard
        room={room}
        myOpenid={myOpenid}
        roleInfo={roleInfo}
        questResult={questResult}
        gameOver={gameOver}
        ladyResult={ladyResult}
      />
    )
  }

  const canStart = isHost && joined >= minimum && joined <= total && room.players.every((p) => p.connected && (p.isHost || p.isReady))
  const emptySlots = Array.from({ length: total - joined })

  return (
    <View className='room-page'>
      <View className='content'>
        {error && <Text>{error}</Text>}
        {room.hostReconnectDeadline && <Text>房主离线，等待重连：{Math.max(0, Math.ceil((room.hostReconnectDeadline - now) / 1000))} 秒</Text>}
        <View className='room-summary'>
          <Text>{room.config.useLancelot ? '扩展局 · 兰斯洛特 + 湖中仙女' : '基础局'} · 模式固定</Text>
          <Text className='status-text'>等待骑士入座 ({joined}/{total})</Text>
          <View className='tags'>
            <Text className='tag'>{minimum}–10 人</Text>
            {room.config.useLadyOfLake && <Text className='tag highlight'>湖中仙女</Text>}
            {room.config.useLancelot && <Text className='tag highlight'>兰斯洛特</Text>}
          </View>
        </View>

        <View className={`player-grid count-${total}`}>
          {room.players.map((p) => (
            <View key={p.openid} className={`seat occupied ${p.connected ? '' : 'offline'}`}>
              <View className={`avatar-wrap ${p.isReady ? 'is-ready' : ''}`}>
                {p.avatarUrl ? (
                  <Image className='avatar-img' src={p.avatarUrl} mode='aspectFill' />
                ) : (
                  <Text className='avatar-fallback'>{p.nickname.slice(0, 1)}</Text>
                )}
                {p.isHost && <Text className='host-crown'>👑</Text>}
              </View>
              <Text className='nickname'>{p.nickname}</Text>
              <Text className={`status-badge ${p.isReady ? 'ready' : 'waiting'}`}>
                {!p.connected ? '离线' : p.isHost ? '房主 · 无需准备' : p.isReady ? '已准备' : '未准备'}
              </Text>
              {isHost && !p.isHost && <Button size='mini' onClick={async () => {
                const result = await Taro.showModal({ title: '移除玩家', content: `将 ${p.nickname} 移出大厅？对方仍可通过邀请加入。` })
                if (result.confirm) sendMessage(ClientEvent.REMOVE_PLAYER, { targetOpenid: p.openid }, room)
              }}>移除</Button>}
            </View>
          ))}

          {emptySlots.map((_, idx) => (
            <Button key={`empty-${idx}`} className='seat empty' openType='share'>
              <View className='dashed-circle'>
                <Text className='plus-icon'>+</Text>
              </View>
              <Text className='invite-text'>邀请好友</Text>
            </Button>
          ))}
        </View>
        {showDebugRolePicker && (
          <DebugControls
            room={room}
            debugRoles={debugRoles}
            roleOptions={roleOptions}
            onRoleChange={(openid, role) => {
              setDebugRoles((prev) => ({ ...prev, [openid]: role }))
            }}
          />
        )}
      </View>

      <View className='footer'>
        <View className='lobby-actions'>
          <Button className='btn-secondary' openType='share'>邀请好友</Button>
          <Button className='btn-secondary' disabled={leaving} onClick={leave}>{leaving ? '正在退出…' : '退出房间'}</Button>
        </View>
        {isHost ? (
          <View className='host-actions'>
            {process.env.NODE_ENV === 'development' && <Button className='btn-secondary' disabled={joined >= minimum} onClick={debugFillBots}>
              补齐测试玩家
            </Button>}
            <Button className='btn-main' disabled={!canStart} onClick={startGame}>
              开始游戏 ({joined}/{total})
            </Button>
          </View>
        ) : (
          <Button className={`btn-main ${me?.isReady ? 'cancel' : ''}`} onClick={toggleReady}>
            {me?.isReady ? '取消准备' : '准备就绪'}
          </Button>
        )}
      </View>
    </View>
  )
}
