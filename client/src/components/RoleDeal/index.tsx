import { useState } from 'react'
import { View, Text, Button, Image } from '@tarojs/components'
import { ROLE_META, type RoleInfo, type PublicRoom } from '@avalon/shared'
import RoleVision from '../RoleVision'
import atlas from '../../assets/identity/identity-atlas.jpg'
import './index.scss'

interface RoleDealProps {
  room: PublicRoom
  roleInfo: RoleInfo
  onComplete: () => void
  initiallyRevealed?: boolean
}

export default function RoleDeal({ room, roleInfo, onComplete, initiallyRevealed = false }: RoleDealProps) {
  const [revealed, setRevealed] = useState(initiallyRevealed)
  const roleMeta = ROLE_META[roleInfo.role]
  const illustrated = ['merlin', 'percival', 'loyal'].includes(roleInfo.role)
  const description = roleInfo.role === 'merlin' ? '你知道坏人的踪迹，莫德雷德除外。'
    : roleInfo.role === 'percival' ? '两人中，一位是梅林，一位是莫甘娜。' : roleMeta.desc

  return (
    <View className='identity-mask' catchMove>
      <View className={`identity-card ${revealed ? 'is-revealed' : 'is-sealed'} ${initiallyRevealed ? 'is-restored' : ''}`}>
        <Button className='identity-back' aria-label='收起身份' onClick={onComplete}><View className='identity-back-arrow' /></Button>
        {!revealed ? (
          <View className='identity-envelope-content'>
            <View className='identity-art envelope'>
              <View className='identity-art-tile'><Image src={atlas} className='identity-atlas' mode='scaleToFill' /></View>
            </View>
            <Button className='identity-reveal' onClick={() => setRevealed(true)}>揭晓你的身份</Button>
            <Text className='identity-secret'>仅自己可见</Text>
          </View>
        ) : (
          <View className='identity-front'>
            <View className={`identity-art ${illustrated ? roleInfo.role : 'heraldry'}`}>
              {illustrated ? <View className='identity-art-tile'><Image src={atlas} className='identity-atlas' mode='scaleToFill' /></View>
                : <Text className='identity-crest'>⚜</Text>}
            </View>
            <View className='identity-body'>
              <Text className='identity-name'>{roleInfo.role === 'loyal' ? '亚瑟的忠臣' : roleMeta.name}</Text>
              <Text className={`identity-team ${roleInfo.team}`}>{roleInfo.team === 'good' ? '正义阵营' : '邪恶阵营'}</Text>
              {roleInfo.role.includes('lancelot') && <Text className='identity-secret'>初始身份 · 上方显示当前阵营</Text>}
              {roleInfo.role !== 'loyal' && <Text className='identity-description'>{description}</Text>}
              <RoleVision room={room} roleInfo={roleInfo} />

            </View>
          </View>
        )}
      </View>
    </View>
  )
}
