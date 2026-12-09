import type { Image, Link, Root } from 'mdast'
import { visit } from 'unist-util-visit'
import { replaceWikiImages } from '~~/shared/utils/remark-wiki-images'
import { imageUrl, localImagePath, parseWikiImage, resolveWikiImage, vaultFileUrl } from '~~/shared/utils/vault-image'

export interface NoteImageOptions {
  currentFilePath?: string
  imagePaths?: string[]
}

export function remarkNoteImages(options: NoteImageOptions) {
  const { currentFilePath = '', imagePaths = [] } = options
  return (tree: Root) => {
    visit(tree, 'image', (image, index, parent) => {
      const path = localImagePath(image.url, currentFilePath)
      if (!path || !parent || index === undefined)
        return
      image.url = imageUrl(path)
      if (parent.type !== 'link' && parent.type !== 'linkReference') {
        parent.children.splice(index, 1, imageLink(path, image))
        return index + 1
      }
    })
    replaceWikiImages(tree, (value) => {
      const { path, alt, width, height } = parseWikiImage(value)
      const resolved = resolveWikiImage(path, currentFilePath, imagePaths)
      if (!resolved) {
        return {
          type: 'text',
          value: `![${alt}] — image unavailable`,
        } as Root['children'][number]
      }
      return imageLink(resolved, {
        type: 'image',
        url: imageUrl(resolved),
        alt,
        data: { hProperties: {
          width,
          height,
          style: width && height ? `aspect-ratio: ${width} / ${height}` : undefined,
          loading: 'lazy',
        } },
      })
    })
  }
}

function imageLink(path: string, image: Image): Link {
  return { type: 'link', url: vaultFileUrl(path), children: [image] }
}
