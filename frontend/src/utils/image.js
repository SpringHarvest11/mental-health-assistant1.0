import { fileBaseUrl } from '@/config/index.js'

/**
 * 新数据是 CDN 绝对地址，旧数据仍是 /upload/... 相对路径
 */
export function resolveImageUrl(url) {
    if (!url) return ''
    return /^https?:\/\//i.test(url) ? url : fileBaseUrl + url
}
