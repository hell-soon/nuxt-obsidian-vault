import { createApp } from 'vue'
import { maxSaveRequestBytes } from '~~/shared/utils/vault-image'
import CodeCopyButton from '~/components/shared/code-copy-btn/index.vue'
import { useNoteImages } from './use-note-images'

interface NoteData {
  path: string
  content: string
  markdown: string
  sha: string
}

export async function useNoteView() {
  const route = useRoute()

  const isEditMode = ref(false)
  const isSaving = ref(false)
  const contentContainer = ref<HTMLDivElement>()
  const toast = useToastStore()
  const { session } = useUserSession()
  const draft = ref('')

  const filePath = computed(() => {
    const pathArray = Array.isArray(route.params.path) ? route.params.path : [route.params.path]
    return pathArray.join('/') || null
  })

  const images = useNoteImages(filePath)

  const { data: note, pending, error } = await useFetch<NoteData>('/api/notes/content', {
    query: { path: filePath },
    key: computed(() => `note-${filePath.value}`),
    immediate: !!filePath.value,
  })

  async function handleMainAction() {
    const currentNote = note.value
    if (!currentNote || isSaving.value)
      return

    isSaving.value = true
    try {
      if (!isEditMode.value) {
        try {
          await images.loadPaths()
        }
        catch {
          toast.open('Could not load the vault image list.', 'error')
        }
        draft.value = currentNote.markdown
        isEditMode.value = true
        return
      }

      const markdown = draft.value
      const attachments = await images.payload(markdown)
      const body = { path: currentNote.path, content: markdown, sha: currentNote.sha, attachments }
      if (attachments.length && new TextEncoder().encode(JSON.stringify(body)).length > maxSaveRequestBytes) {
        toast.open('The note and its attachments are too large to save together. Remove an image and try again.', 'error')
        return
      }
      const response = await $fetch<{ sha: string, content: string }>('/api/notes/content', {
        method: 'PATCH',
        body,
      })

      currentNote.sha = response.sha
      currentNote.content = response.content
      currentNote.markdown = markdown
      toast.open('Note saved successfully', 'success')
      isEditMode.value = false
      images.clear()
      if (attachments.length)
        void refreshNuxtData(`notes-tree-${session.value?.repo}`)

      nextTick(() => {
        addCopyButtonsToCodeBlocks()
      })
    }
    catch (err: any) {
      const message = err.data?.message || err.statusText || err.message || 'Unknown error'
      toast.open(`Save failed: ${message}`, 'error')
    }
    finally {
      isSaving.value = false
    }
  }

  function addCopyButtonsToCodeBlocks() {
    if (!contentContainer.value)
      return
    const codeBlocks = contentContainer.value.querySelectorAll('pre')

    codeBlocks.forEach((pre) => {
      const existingBtn = pre.querySelector('.code-copy-btn-container')
      if (existingBtn)
        existingBtn.remove()
    })

    codeBlocks.forEach((pre) => {
      const codeElement = pre.querySelector('code')
      if (!codeElement)
        return
      const code = codeElement.textContent || ''

      if (!pre.classList.contains('code-block-wrapper')) {
        pre.style.position = 'relative'
        pre.classList.add('code-block-wrapper')
      }

      const buttonContainer = document.createElement('div')
      buttonContainer.className = 'code-copy-btn-container'
      pre.appendChild(buttonContainer)

      const app = createApp(CodeCopyButton, { code })
      app.mount(buttonContainer)
    })
  }

  function cancelEditing() {
    if (!isSaving.value) {
      isEditMode.value = false
      images.clear()
    }
  }


  watch(() => note.value?.content, () => {
    if (!isEditMode.value) {
      nextTick(addCopyButtonsToCodeBlocks)
    }
  })

  return {
    filePath,
    note,
    draft,
    images,
    pending,
    error,
    isEditMode,
    isSaving,
    contentContainer,
    handleMainAction,
    cancelEditing,
    addCopyButtonsToCodeBlocks,
  }
}
