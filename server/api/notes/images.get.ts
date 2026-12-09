import { getGitProvider } from '~~/server/services/git'

export default defineEventHandler(async (event) => {
  const git = await getGitProvider(event)
  return await git.getImagePaths()
})
