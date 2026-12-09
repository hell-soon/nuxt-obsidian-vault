<script setup lang="ts">
import { imageUrl } from '~~/shared/utils/vault-image'

const props = defineProps<{ path: string }>()
const imageRef = useTemplateRef<HTMLImageElement>('image')
const state = ref<'loading' | 'loaded' | 'error'>('loading')

onMounted(() => {
  const image = imageRef.value
  if (image?.complete)
    state.value = image.naturalWidth ? 'loaded' : 'error'
})
</script>

<template>
  <section class="vault-image-view">
    <header>{{ props.path.split('/').join(' / ') }}</header>
    <p v-if="state === 'loading'" role="status">Loading image…</p>
    <p v-if="state === 'error'" role="status">Image unavailable.</p>
    <img
      ref="image"
      v-show="state !== 'error'"
      :src="imageUrl(props.path)"
      :alt="props.path.split('/').at(-1)"
      @load="state = 'loaded'"
      @error="state = 'error'"
    >
  </section>
</template>

<style scoped>
.vault-image-view {
  min-width: 0;
  padding: clamp(1rem, 3vw, 2rem);
}

header {
  margin-bottom: 1.25rem;
  overflow-wrap: anywhere;
}

img {
  display: block;
  max-width: 100%;
  max-height: 80vh;
  object-fit: contain;
  margin-inline: auto;
}
</style>
