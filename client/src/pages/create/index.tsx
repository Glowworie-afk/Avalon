import { View, Text, Button } from '@tarojs/components'
import Taro, { useRouter } from '@tarojs/taro'
import './index.scss'

export default function Create() {
  const expansion = useRouter().params.gameMode === 'expansion'
  return (
    <View className='create-page'>
      <View className='content'>
        <View className='extension-panel'>
          <Text>{expansion ? '扩展局 · 7–10 人' : '基础局 · 5–10 人'}</Text>
          <Text>{expansion ? '兰斯洛特与湖中仙女同时开启' : '不启用扩展'}</Text>
          <Text>人数符合要求、其他玩家准备且所有人在线后，由房主开始。</Text>
          <Text>角色与任务人数按开局时的实际人数确定。建房后模式不可更改。</Text>
        </View>
      </View>
      <View className='bottom-area'>
        <Button className='create-btn' onClick={() => Taro.navigateTo({
          url: `/pages/room/index?mode=create&lan=${expansion ? 1 : 0}&lake=${expansion ? 1 : 0}`,
        })}>创建房间</Button>
      </View>
    </View>
  )
}
