import { put } from '@vercel/blob';
export async function uploadAvatar({ userId, bytes, contentType }) { return (await put(`avatars/${userId}`, bytes, { access: 'public', contentType })).url; }
