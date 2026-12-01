/** Keep invitation identity in the URL across login and profile setup. */
export function invitationRoomId(value: string | undefined): string {
  const roomId = value?.trim().toUpperCase() ?? ''
  if (!/^[A-Z0-9]{4,6}$/.test(roomId)) throw new Error('邀请链接无效，请返回首页并重新打开好友分享')
  return roomId
}

export function invitationPath(roomId: string, profile = false): string {
  const id = encodeURIComponent(invitationRoomId(roomId))
  return profile ? `/pages/register/index?intent=join&roomId=${id}` : `/pages/room/index?mode=join&roomId=${id}`
}

export async function prepareInvitation(roomId: string | undefined, login: () => Promise<void>, profile: () => Promise<{ nickname: string } | null>) {
  const target = invitationRoomId(roomId)
  await login()
  const user = await profile()
  return { roomId: target, needsNickname: !user?.nickname.trim() }
}
