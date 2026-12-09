export const imageTypes: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
}

// Base64 expands 3 MiB to 4 MiB, leaving room for the note in a Vercel request.
export const maxAttachments = 20
export const maxAttachmentBytes = 3 * 1024 * 1024
export const maxSaveRequestBytes = 4_500_000
export const vaultImageDragType = 'application/x-vault-image'

export function imageType(path: string) {
  const extension = /\.([a-z0-9]+)$/i.exec(path)?.[1]?.toLowerCase() || ''
  return Object.hasOwn(imageTypes, extension) ? imageTypes[extension] : undefined
}

export function encodeVaultPath(path: string) {
  return path.split('/').map(encodeURIComponent).join('/')
}

export function isVaultPath(path: unknown): path is string {
  return typeof path === 'string' && !/[\\\u0000-\u001F\u007F]/.test(path)
    && path.split('/').every(part => part && part !== '.' && part !== '..' && part.toLowerCase() !== '.git')
}

export function vaultDirectory(path: string) {
  return path.split('/').slice(0, -1).join('/')
}

export function imageUrl(path: string) {
  return '/api/notes/image?path=' + encodeURIComponent(path)
}

export function vaultFileUrl(path: string) {
  return '/notes/' + encodeVaultPath(path)
}

export function parseWikiImage(value: string) {
  const [path = '', size] = value.split(/\\?\|/)
  const dimensions = size?.match(/^([1-9]\d{0,3})(?:x([1-9]\d{0,3}))?$/i)
  return {
    path,
    alt: path.split('/').at(-1) || path,
    width: dimensions ? Number(dimensions[1]) : undefined,
    height: dimensions?.[2] ? Number(dimensions[2]) : undefined,
  }
}

export function wikiImageMatches(markdown: string) {
  return markdown.matchAll(/(?<!\\)!\[\[([^\]\r\n]+)\]\]/g)
}

export function resolveWikiImage(target: string, notePath: string, paths: readonly string[]) {
  const directory = vaultDirectory(notePath)
  if (target.startsWith('./') || target.startsWith('../'))
    return localImagePath(target, notePath, false)

  const rooted = target.replace(/^\//, '')
  if (!isVaultPath(rooted))
    return undefined
  if (target.startsWith('/'))
    return rooted

  const nearby = directory ? directory + '/' + target : target
  if (!target.includes('/') && paths.includes(nearby))
    return nearby
  if (target.includes('/')) {
    if (paths.includes(rooted))
      return rooted
    if (paths.includes(nearby))
      return nearby
  }

  const matches = paths.filter(path => path === rooted || path.endsWith('/' + target))
  return matches.length === 1 ? matches[0] : undefined
}

export function localImagePath(url: string, notePath: string, decode = true) {
  if (/^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(url))
    return undefined

  let path: string
  try {
    path = decode ? decodeURIComponent(url.split(/[?#]/, 1)[0] || '') : url
  }
  catch {
    return undefined
  }

  const parts = path.startsWith('/') ? [] : notePath.split('/').slice(0, -1)
  for (const part of path.replace(/^\//, '').split('/')) {
    if (part === '..') {
      if (!parts.length)
        return undefined
      parts.pop()
    }
    else if (part !== '.') {
      parts.push(part)
    }
  }

  const result = parts.join('/')
  return isVaultPath(result) && imageType(result) ? result : undefined
}
