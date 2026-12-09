import { getGitProvider } from '~~/server/services/git'

import { renderNote } from '~~/server/utils/markdown'

interface NoteData {
  path: string
  content: string
  markdown?: string
  sha: string
}

export default defineEventHandler(async (event): Promise<NoteData> => {
  const { path } = getQuery(event) as { path: string | undefined }

  if (!path) {
    throw createError({ statusCode: 400, message: 'Missing file path query parameter.' })
  }

  const git = await getGitProvider(event)

  try {
    const file = await git.getFile(path)

    const htmlContent = await renderNote(git, file.content || '', path)

    return {
      path: file.path,
      content: htmlContent,
      markdown: file.content,
      sha: file.sha,
    }
  }
  catch (e: any) {
    if (e.message.includes('Shiki')) {
      console.error('Shiki Initialization Error:', e.message)
      throw createError({
        statusCode: 500,
        message: 'Markdown parser failed to initialize or load a language.',
        statusMessage: 'Shiki Initialization Error',
      })
    }
    throw createError({
      statusCode: e.statusCode || 500,
      message: e.message || `Failed to retrieve content for ${path}.`,
      statusMessage: e.statusMessage || 'Internal Server Error',
    })
  }
})
