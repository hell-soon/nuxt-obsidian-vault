import { imageType, isVaultPath } from '~~/shared/utils/vault-image'
import { getGitProvider } from '~~/server/services/git'

export default defineEventHandler(async (event) => {
  const { path } = getQuery(event)
  if (!isVaultPath(path))
    throw createError({ statusCode: 400, message: 'Invalid image path.' })

  const contentType = imageType(path)
  if (!contentType)
    throw createError({ statusCode: 415, message: 'Unsupported image format.' })

  const git = await getGitProvider(event)
  const data = await git.getImage(path)

  setResponseHeaders(event, {
    'Content-Type': contentType,
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'private, no-store',
  })
  return sendStream(event, data)
})
