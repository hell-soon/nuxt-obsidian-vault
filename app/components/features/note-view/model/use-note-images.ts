import type { Ref } from 'vue'
import { encodeVaultPath, imageType, imageTypes, imageUrl, localImagePath, maxAttachmentBytes, maxAttachments, parseWikiImage, resolveWikiImage, vaultDirectory, wikiImageMatches } from '~~/shared/utils/vault-image'

interface PendingImage {
  file: File
  url: string
}

export function useNoteImages(notePath: Ref<string | null>) {
  const toast = useToastStore()
  const pending = new Map<string, PendingImage>()
  let imagePaths: string[] = []

  async function loadPaths() {
    imagePaths = await $fetch<string[]>('/api/notes/images')
  }

  function stage(file: File) {
    const extension = file.name.split('.').at(-1)?.toLowerCase()
    const format = (extension && imageType(file.name) && (!file.type || file.type === imageType(file.name)))
      ? extension
      : Object.entries(imageTypes).find(([, mime]) => mime === file.type)?.[0]
    if (!format || !file.size || file.size > maxAttachmentBytes) {
      toast.open('Choose a supported image up to 3 MiB.', 'error')
      return
    }

    const directory = [vaultDirectory(notePath.value || ''), 'Img'].filter(Boolean).join('/')
    const stem = file.name.replace(/\.[^.]*$/, '').replace(/[\\/\[\]#|^:%\u0000-\u001F]/g, '-').trim().slice(0, 100) || 'Pasted image'
    const occupied = new Set([...imagePaths, ...pending.keys()].map(path => path.toLowerCase()))
    let path = `${directory}/${stem}.${format}`
    for (let suffix = 2; occupied.has(path.toLowerCase()); suffix++)
      path = `${directory}/${stem} ${suffix}.${format}`

    pending.set(path, { file, url: URL.createObjectURL(file) })
    return path
  }

  function wikiTarget(path: string) {
    if (path.includes('/'))
      return path
    const depth = (notePath.value || '').split('/').length - 1
    return (depth ? '../'.repeat(depth) : './') + path
  }

  function wikiUrl(target: string) {
    const path = resolveWikiImage(target, notePath.value || '', [...imagePaths, ...pending.keys()])
    return path ? pending.get(path)?.url || imageUrl(path) : undefined
  }

  function markdownUrl(url: string) {
    const path = localImagePath(url, notePath.value || '')
    if (path)
      return pending.get(path)?.url || imageUrl(path)
    return /^https?:\/\//i.test(url) || url.startsWith('//') ? url : ''
  }

  async function payload(markdown: string) {
    const embedded = new Set([...wikiImageMatches(markdown)].map(match => parseWikiImage(match[1]!).path))
    const attachments = [...pending].filter(([path]) =>
      embedded.has('/' + path) || embedded.has(path) || markdown.includes('/' + encodeVaultPath(path)))
    if (attachments.length > maxAttachments
      || attachments.reduce((total, [, { file }]) => total + file.size, 0) > maxAttachmentBytes) {
      throw new Error('A note can add up to 20 files and 3 MiB of images per save.')
    }

    const result = []
    for (const [path, { file }] of attachments) {
      const data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result).split(',', 2)[1] || '')
        reader.onerror = () => reject(reader.error)
        reader.readAsDataURL(file)
      })
      result.push({ path, data })
    }
    return result
  }

  function clear() {
    for (const { url } of pending.values())
      URL.revokeObjectURL(url)
    pending.clear()
  }
  onBeforeUnmount(clear)

  return { loadPaths, stage, wikiTarget, wikiUrl, markdownUrl, payload, clear }
}
