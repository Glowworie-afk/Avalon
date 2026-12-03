import { useState } from 'react'
import { View, Text, Button } from '@tarojs/components'
import { ROLE_META, type RoleInfo, type PublicRoom } from '@avalon/shared'
import RoleVision from '../RoleVision'
import './index.scss'

interface RoleDealProps {
  room: PublicRoom
  roleInfo: RoleInfo
  onComplete: () => void
}

export default function RoleDeal({ room, roleInfo, onComplete }: RoleDealProps) {
  const [revealed, setRevealed] = useState(false)
  const roleMeta = ROLE_META[roleInfo.role]

  return (
    <View className='role-deal-container'>
      <View className='star-bg' /> {/* 模拟暗黑星空背景 */}

      {!revealed ? (
        <View className='shuffle-box'>
          <Text className='shuffle-icon'>🂠</Text>
          <Text>身份已发放 · 仅自己可见</Text>
          <Button className='confirm-btn' onClick={() => setRevealed(true)}>点击查看身份</Button>
          <Button onClick={onComplete}>稍后查看，进入对局</Button>
        </View>
      ) : (
        <View className={`reveal-box ${roleInfo.team}`}>
          <Text className='team-tag'>
            {roleInfo.team === 'good' ? '好人阵营' : '坏人阵营'}
          </Text>
          
          <Text className='role-icon'>
            {roleInfo.team === 'good' ? '🛡️' : '🗡️'}
          </Text>
          
          <Text className='role-name'>{roleMeta.name}</Text>
          <Text className='role-desc'>{roleMeta.desc}</Text>

          <RoleVision room={room} roleInfo={roleInfo} />

          <Button className='confirm-btn' onClick={onComplete}>
            收起身份并进入对局
          </Button>
        </View>
      )}
    </View>
  )
}
