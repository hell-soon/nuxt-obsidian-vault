<script setup lang="ts">
import { imageType } from '~~/shared/utils/vault-image'
import ImageView from '~/components/features/image-view.vue'
import NoteView from '~/components/features/note-view/index.vue'

const route = useRoute()

const filePath = computed(() => {
  const pathArray = Array.isArray(route.params.path) ? route.params.path : [route.params.path]
  return pathArray.join('/') || null
})

useSeoMeta({
  title: computed(() => filePath.value ? `${filePath.value} - Nuxt Obsidian Vault` : 'Notes - Nuxt Obsidian Vault'),
  description: computed(() => filePath.value ? `View and edit ${filePath.value} in your Obsidian vault` : 'Browse and edit your Obsidian vault notes'),
  ogTitle: computed(() => filePath.value ? `${filePath.value} - Nuxt Obsidian Vault` : 'Notes - Nuxt Obsidian Vault'),
  ogDescription: computed(() => filePath.value ? `View and edit ${filePath.value} in your Obsidian vault` : 'Browse and edit your Obsidian vault notes'),
  ogImage: '/preview.png',
})
</script>

<template>
  <image-view v-if="filePath && imageType(filePath)" :key="filePath" :path="filePath" />
  <note-view v-else :key="filePath || ''" />
</template>
