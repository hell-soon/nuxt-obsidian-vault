import type { Root } from 'mdast'
import type { Node, Parent } from 'unist'
import { visit } from 'unist-util-visit'
import { imageType, parseWikiImage, wikiImageMatches } from './vault-image'

export function replaceWikiImages(tree: Root, imageNode: (value: string) => Node) {
  visit(tree, 'text', (node, index, parent) => {
    if (index === undefined || !parent || parent.type === 'link' || parent.type === 'linkReference')
      return

    const children: Node[] = []
    let end = 0
    for (const match of wikiImageMatches(node.value)) {
      const value = match[1]!
      if (!imageType(parseWikiImage(value).path))
        continue
      if (end < match.index)
        children.push({ type: 'text', value: node.value.slice(end, match.index) } as Node)
      children.push(imageNode(value))
      end = match.index + match[0].length
    }
    if (!children.length)
      return
    if (end < node.value.length)
      children.push({ type: 'text', value: node.value.slice(end) } as Node)
    const siblings = (parent as Parent).children
    siblings.splice(index, 1, ...children)
    return index + children.length
  })
}
