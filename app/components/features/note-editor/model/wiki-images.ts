import type { Literal, Root } from 'mdast'
import type { EditorView } from '@milkdown/kit/prose/view'
import { InputRule } from '@milkdown/kit/prose/inputrules'
import { Plugin, TextSelection } from '@milkdown/kit/prose/state'
import { $inputRule, $nodeSchema, $prose, $remark } from '@milkdown/kit/utils'
import { replaceWikiImages } from '~~/shared/utils/remark-wiki-images'
import { imageType, isVaultPath, parseWikiImage, vaultImageDragType } from '~~/shared/utils/vault-image'

const nodeType = 'vault_image'

interface WikiImageNode extends Literal {
  type: typeof nodeType
}

declare module 'mdast' {
  interface PhrasingContentMap { vault_image: WikiImageNode }
  interface RootContentMap { vault_image: WikiImageNode }
}

const wikiImagesRemark = $remark('vaultImageRemark', () => function () {
  const extensions = this.data('toMarkdownExtensions') || []
  this.data('toMarkdownExtensions', [...extensions, {
    handlers: {
      [nodeType]: (node, _parent, state) => {
        if (node.type !== nodeType)
          return ''
        const value = state.stack.includes('tableCell') ? node.value.replaceAll('|', '\\|') : node.value
        return `![[${value}]]`
      },
    },
  }])
  return (tree: Root) => replaceWikiImages(tree, value => ({ type: nodeType, value } satisfies WikiImageNode))
})

export interface EditorImages {
  wikiTarget: (path: string) => string
  wikiUrl: (path: string) => string | undefined
  markdownUrl: (url: string) => string
  stage: (file: File) => string | undefined
}

export function wikiImagePlugins(images: EditorImages) {
  const schema = $nodeSchema(nodeType, () => ({
    group: 'inline',
    inline: true,
    atom: true,
    attrs: { value: { default: '' } },
    parseDOM: [{
      tag: 'span[data-vault-image]',
      getAttrs: dom => ({ value: (dom as HTMLElement).dataset.vaultImage }),
    }],
    toDOM: (node) => {
      const value: string = node.attrs.value
      const { path, alt, width, height } = parseWikiImage(value)
      const src = images.wikiUrl(path)
      const wrapper = document.createElement('span')
      wrapper.dataset.vaultImage = value
      if (!src) {
        wrapper.textContent = `![[${value}]] — image unavailable`
        return wrapper
      }

      const image = document.createElement('img')
      image.src = src
      image.alt = alt
      if (width)
        image.width = width
      if (height)
        image.height = height
      if (width && height)
        image.style.aspectRatio = `${width} / ${height}`
      wrapper.append(image)
      return wrapper
    },
    parseMarkdown: {
      match: node => node.type === nodeType,
      runner: (state, node, type) => { state.addNode(type, { value: node.value }) },
    },
    toMarkdown: {
      match: node => node.type.name === nodeType,
      runner: (state, node) => { state.addNode(nodeType, undefined, node.attrs.value) },
    },
  }))

  const typeImage = $inputRule(ctx => new InputRule(
    /(?<!\\)!\[\[([^\]\r\n]+)\]\]$/,
    (state, match, start, end) => {
      const value = match[1]!
      if (!imageType(parseWikiImage(value).path))
        return null
      return state.tr.replaceWith(start, end, schema.type(ctx).create({ value }))
    },
  ))

  function insert(view: EditorView, paths: string[], position?: number) {
    if (!paths.length)
      return
    const transaction = view.state.tr
    if (position !== undefined)
      transaction.setSelection(TextSelection.near(transaction.doc.resolve(position)))
    for (const path of paths) {
      const node = view.state.schema.nodes[nodeType]!.create({ value: images.wikiTarget(path) })
      transaction.replaceSelectionWith(node)
    }
    view.dispatch(transaction.scrollIntoView())
    view.focus()
  }

  function stageImages(files: File[]) {
    return files.map(images.stage).filter((path): path is string => !!path)
  }

  const insertImages = $prose(() => new Plugin({
    props: {
      handlePaste(view, event) {
        const files = Array.from(event.clipboardData?.files || []).filter(file => file.type.startsWith('image/') || imageType(file.name))
        if (!view.editable || !files.length)
          return false
        insert(view, stageImages(files))
        return true
      },
      handleDOMEvents: {
        drop(view, event) {
          const data = event.dataTransfer
          if (!view.editable || !data)
            return false
          const existing = data.getData(vaultImageDragType)
          const files = Array.from(data.files).filter(file => file.type.startsWith('image/') || imageType(file.name))
          const isVaultImage = isVaultPath(existing) && !!imageType(existing)
          if (!isVaultImage && !files.length)
            return false

          // Crepe's block drop indicator handles the default text drop.
          event.preventDefault()
          const paths = isVaultImage ? [existing] : stageImages(files)
          const position = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos
          insert(view, paths, position)
          return true
        },
      },
    },
  }))
  return [...wikiImagesRemark, ...schema, typeImage, insertImages]
}
