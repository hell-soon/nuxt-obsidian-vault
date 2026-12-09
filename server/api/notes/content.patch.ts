import { Buffer } from 'node:buffer'
import { z } from 'zod'
import { getGitProvider } from '~~/server/services/git'
import { renderNote } from '~~/server/utils/markdown'
import { imageType, isVaultPath, maxAttachmentBytes, maxImageBytes, vaultDirectory } from '~~/shared/utils/vault-image'

const upload = z.object({
  path: z.string().refine(isVaultPath),
  data: z.base64().min(1).max(Math.ceil(maxImageBytes / 3) * 4),
})

const saveNote = z.object({
  path: z.string().refine(isVaultPath),
  content: z.string(),
  sha: z.string().min(1),
  message: z.string().optional(),
  author: z.object({ name: z.string(), email: z.string() }).optional(),
  attachments: z.array(upload).max(20).default([]),
})

export default defineEventHandler(async (event) => {
  const git = await getGitProvider(event)
  const body = await readValidatedBody(event, saveNote.parse)
  const directory = [vaultDirectory(body.path), 'Img'].filter(Boolean).join('/')
  const attachments = body.attachments.map(({ path, data }) => ({ path, data: Buffer.from(data, 'base64') }))
  const paths = attachments.map(attachment => attachment.path)
  if (new Set(paths).size !== paths.length || attachments.some(({ path, data }) =>
    !imageType(path) || vaultDirectory(path) !== directory || data.length > maxImageBytes)) {
    throw createError({ statusCode: 400, message: 'Invalid image attachment.' })
  }
  if (attachments.reduce((total, attachment) => total + attachment.data.length, 0) > maxAttachmentBytes)
    throw createError({ statusCode: 413, message: 'Attachments exceed the total upload limit.' })

  const date = new Date().toISOString().split('T')[0]
  const time = new Date().toTimeString().split(' ')[0]
  const options = { ...body, message: body.message || `${body.path} -- ${date} ${time}` }
  const htmlContent = await renderNote(git, body.content, body.path, paths)
  const { newSha, commitSha } = attachments.length
    ? await git.updateNoteWithAttachments(options, attachments)
    : await git.updateFile(options)

  return { success: true, sha: newSha, commitSha, content: htmlContent }
})
