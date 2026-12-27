import fs from 'node:fs/promises'
import { createHash, randomUUID } from 'node:crypto'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { resolveSharedPath } from '../config/storage.js'

const previewCacheDirectory = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    '../../.cache/pdf-previews',
)
const pngSignature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

export async function listFiles(folder) {
    const { absolutePath } = resolveSharedPath(folder)
    return fs.readdir(absolutePath)
}

export function getFilePath(filename) {
    return resolveSharedPath(filename)
}

async function getPdfPreviewPath(filename) {
    const { absolutePath } = getFilePath(filename)
    if (path.extname(absolutePath).toLowerCase() !== '.pdf') {
        throw new Error('File must be a PDF')
    }

    const fileStats = await fs.stat(absolutePath)
    if (!fileStats.isFile()) {
        throw new Error('File must be a PDF')
    }

    const fileHash = createHash('sha256').update(absolutePath).digest('hex')
    const versionHash = createHash('sha256')
        .update(`${fileStats.size}:${fileStats.mtimeMs}`)
        .digest('hex')

    return path.join(previewCacheDirectory, `${fileHash}-${versionHash}.png`)
}

export async function getPdfPreview(filename) {
    const previewPath = await getPdfPreviewPath(filename)
    return fs.readFile(previewPath)
}

export async function hasPdfPreview(filename) {
    const previewPath = await getPdfPreviewPath(filename)
    try {
        await fs.access(previewPath)
        return true
    } catch (error) {
        if (error?.code === 'ENOENT') return false
        throw error
    }
}

export async function clearPdfPreviewCache() {
    await fs.rm(previewCacheDirectory, { recursive: true, force: true })
}

export async function savePdfPreview(filename, preview) {
    if (!Buffer.isBuffer(preview) || preview.length > 4 * 1024 * 1024 ||
        !preview.subarray(0, pngSignature.length).equals(pngSignature)) {
        throw new Error('Preview must be a PNG image no larger than 4 MB')
    }

    const previewPath = await getPdfPreviewPath(filename)
    await fs.mkdir(previewCacheDirectory, { recursive: true })
    const temporaryPath = `${previewPath}.${randomUUID()}.tmp`
    try {
        await fs.writeFile(temporaryPath, preview)
        await fs.rename(temporaryPath, previewPath)
    } catch (error) {
        await fs.rm(temporaryPath, { force: true })
        throw error
    }
}
