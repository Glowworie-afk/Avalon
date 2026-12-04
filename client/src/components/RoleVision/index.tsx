import maskedAvatar from '../../assets/identity/masked-avatar.jpg'
import { View, Text, Image } from '@tarojs/components'
import type { PublicRoom, RoleInfo } from '@avalon/shared'
import { visiblePlayers } from './visiblePlayers'
import './index.scss'

export default function RoleVision({ room, roleInfo }: { room: PublicRoom; roleInfo: RoleInfo | null }) {
  const players = visiblePlayers(roleInfo).flatMap(item => {
    const player = room.players.find(p => p.openid === item.openid)
    return player ? [{ ...item, player }] : []
  })
  return (
    <View className='role-vision-panel'>
      {players.length > 0 && <Text className='role-vision-title'>— 开局可见信息 —</Text>}
      {players.length ? (
        <View className='role-vision-list'>
          {players.map(({ openid, player }) => (
            <View key={openid} className={'role-vision-player ' + (roleInfo?.role === 'percival' ? 'mystery' : 'evil')}>
              <View className='role-vision-avatar'>
                <Image src={player.avatarUrl || maskedAvatar} className='role-vision-img' mode='aspectFill' />
                <Text className='role-vision-seat'>{player.seat + 1}</Text>
              </View>
              <Text className='role-vision-name'>{player.nickname} · {player.seat + 1} 号</Text>
              <Text className='role-vision-label'>{roleInfo?.role === 'percival' ? '身份未明' : '邪恶阵营'}</Text>
            </View>
          ))}
        </View>
      ) : <Text className='role-vision-empty'>你没有额外的开局信息。</Text>}
    </View>
  )
}
