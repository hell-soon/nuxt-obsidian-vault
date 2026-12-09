import type { GitFile, GitHubRepository } from '~~/server/types/repo.type'
import type { GitHubRawNode, GitNode, UpdateFileOptions, UpdateFileResponse } from '../types/git'
import type { GitHubClient } from './client'
import { Buffer } from 'node:buffer'
import { createHash } from 'node:crypto'
import { encodeVaultPath, imageType, isVaultPath } from '~~/shared/utils/vault-image'
import { transformGitHubNode } from './transformer'

interface TreeEntry {
  path: string
  sha: string
  mode: string
  type: 'blob' | 'tree' | 'commit'
}

interface VaultTree {
  sha: string
  truncated: boolean
  tree: TreeEntry[]
}

export interface ImageAttachment {
  path: string
  data: Buffer
}

export class GitService {
  constructor(
    private readonly client: GitHubClient,
    private readonly context?: { owner: string, repo: string },
  ) { }

  private get repoContext() {
    if (!this.context?.owner || !this.context?.repo) {
      throw createError({ statusCode: 400, message: 'Repository context is missing' })
    }
    return this.context
  }

  async getUserRepos(): Promise<GitHubRepository[]> {
    return await this.client.get<GitHubRepository[]>('/user/repos', {
      query: {
        affiliation: 'owner',
        sort: 'updated',
        per_page: 100,
      },
    })
  }

  async getEntries(path: string = ''): Promise<GitFile[]> {
    const currentRepo = this.repoContext
    const entries = await this.client.get<GitFile[]>(`/repos/${currentRepo.repo}/contents/${encodeVaultPath(path)}`)

    return entries.filter(e => !e.name.startsWith('.'))
  }

  async getFile(path: string): Promise<GitNode> {
    const currentRepo = this.repoContext
    const data = await this.client.get<GitHubRawNode>(`/repos/${currentRepo.repo}/contents/${encodeVaultPath(path)}`)
    if (Array.isArray(data)) {
      throw createError({ statusCode: 400, message: 'Path is a directory, expected a file' })
    }

    return transformGitHubNode(data)
  }

  async getImage(path: string) {
    const { repo } = this.repoContext
    const data = await this.client.get<ArrayBuffer>(`/repos/${repo}/contents/${encodeVaultPath(path)}`, {
      headers: { Accept: 'application/vnd.github.raw+json' },
      responseType: 'arrayBuffer',
    })
    return Buffer.from(data)
  }

  private async getVaultTree(ref: string) {
    const { repo } = this.repoContext
    const tree = await this.client.get<VaultTree>(`/repos/${repo}/git/trees/${encodeURIComponent(ref)}`, {
      query: { recursive: 1 },
    })
    if (tree.truncated)
      throw createError({ statusCode: 503, message: 'GitHub returned an incomplete vault file list.' })
    return tree
  }

  async getImagePaths() {
    const { repo } = this.repoContext
    const { default_branch } = await this.client.get<{ default_branch: string }>(`/repos/${repo}`)
    const { tree } = await this.getVaultTree(default_branch)
    return tree.filter(entry => entry.type === 'blob' && entry.mode !== '120000'
      && isVaultPath(entry.path) && imageType(entry.path)).map(entry => entry.path)
  }

  async updateNoteWithAttachments(options: UpdateFileOptions, attachments: ImageAttachment[]) {
    const { repo } = this.repoContext
    const base = `/repos/${repo}`
    const { default_branch } = await this.client.get<{ default_branch: string }>(base)
    const branch = encodeVaultPath(default_branch)
    const { object: head } = await this.client.get<{ object: { sha: string } }>(`${base}/git/ref/heads/${branch}`)
    const { tree: root } = await this.client.get<{ tree: { sha: string } }>(`${base}/git/commits/${head.sha}`)
    const { tree } = await this.getVaultTree(root.sha)
    const entries = new Map(tree.map(entry => [entry.path, entry]))
    const note = entries.get(options.path)
    const files = [
      { path: options.path, data: Buffer.from(options.content), mode: note?.mode || '100644' },
      ...attachments.map(attachment => ({ ...attachment, mode: '100644' })),
    ].map(file => ({
      ...file,
      sha: createHash('sha1').update(`blob ${file.data.length}\0`).update(file.data).digest('hex'),
    }))
    const newSha = files[0]!.sha

    // A previous request may have published successfully before its response was lost.
    if (files.every(file => entries.get(file.path)?.sha === file.sha && entries.get(file.path)?.mode === file.mode))
      return { newSha, commitSha: head.sha }

    if (!note || note.sha !== options.sha || !['100644', '100755'].includes(note.mode))
      throw createError({ statusCode: 409, message: 'The note changed in GitHub. Reload it before saving.' })

    for (const { path } of attachments) {
      const parent = entries.get(path.slice(0, path.lastIndexOf('/')))
      if (entries.has(path) || (parent && parent.type !== 'tree'))
        throw createError({ statusCode: 409, message: `Attachment path already exists: ${path}` })
    }

    const changes = []
    for (const file of files) {
      const { sha } = await this.client.post<{ sha: string }>(`${base}/git/blobs`, {
        body: { content: file.data.toString('base64'), encoding: 'base64' },
      })
      changes.push({ path: file.path, mode: file.mode, type: 'blob', sha })
    }
    const updatedTree = await this.client.post<{ sha: string }>(`${base}/git/trees`, {
      body: { base_tree: root.sha, tree: changes },
    })
    const commit = await this.client.post<{ sha: string }>(`${base}/git/commits`, {
      body: { message: options.message, tree: updatedTree.sha, parents: [head.sha] },
    })
    await this.client.patch(`${base}/git/refs/heads/${branch}`, {
      body: { sha: commit.sha, force: false },
    })
    return { newSha, commitSha: commit.sha }
  }

  async updateFile(options: UpdateFileOptions) {
    const { repo } = this.repoContext
    const encodedPath = encodeURIComponent(options.path)

    try {
      const data = await this.client.put<UpdateFileResponse>(`/repos/${repo}/contents/${encodedPath}`, {
        body: {
          message: options.message || `Update ${options.path}`,
          content: Buffer.from(options.content || '').toString('base64'),
          sha: options.sha,
        },
      })

      return {
        newSha: data.content.sha,
        commitSha: data.commit.sha,
      }
    }
    catch (error: any) {
      console.error('GitHub Error Detail:', error.response?._data)
      throw error
    }
  }
}
