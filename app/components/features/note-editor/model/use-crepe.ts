import type { ModelRef } from 'vue'
import type { EditorImages } from './wiki-images'
import { Crepe, CrepeFeature } from '@milkdown/crepe'
import { encodeVaultPath } from '~~/shared/utils/vault-image'
import { listener, listenerCtx } from '@milkdown/kit/plugin/listener'
import { replaceAll } from '@milkdown/kit/utils'
import { wikiImagePlugins } from './wiki-images'
import '@milkdown/crepe/theme/common/style.css'
import '@milkdown/crepe/theme/nord-dark.css'

export function useCrepe(
  elRef: Ref<HTMLElement | null>,
  model: ModelRef<string | undefined>,
  images?: EditorImages,
  readonly?: () => boolean,
) {
  const crepe = shallowRef<Crepe | null>(null)
  let disposed = false

  onMounted(async () => {
    if (!elRef.value)
      return

    const instance = new Crepe({
      root: elRef.value,
      defaultValue: model.value || '',
      featureConfigs: images ? {
        [CrepeFeature.ImageBlock]: {
          proxyDomURL: images.markdownUrl,
          onUpload: async (file) => {
            const path = images.stage(file)
            if (!path)
              throw new Error('Image could not be attached.')
            return '/' + encodeVaultPath(path)
          },
        },
      } : undefined,
    })

    instance.editor
      .config((ctx) => {
        ctx.get(listenerCtx).markdownUpdated((_, markdown) => {
          if (model.value !== markdown) {
            model.value = markdown
          }
        })
      })
      .use(listener)

    if (images)
      instance.editor.use(wikiImagePlugins(images))

    await instance.create()
    if (disposed) {
      await instance.destroy()
      return
    }
    crepe.value = instance
  })

  watch(model, (newVal) => {
    const instance = crepe.value
    if (instance && newVal !== undefined && newVal !== instance.getMarkdown()) {
      instance.editor.action(replaceAll(newVal))
    }
  })

  if (readonly)
    watchEffect(() => crepe.value?.setReadonly(readonly()))

  onBeforeUnmount(() => {
    disposed = true
    crepe.value?.destroy()
  })
}
