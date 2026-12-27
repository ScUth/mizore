import * as fileService from '../services/file.service.js'
import config from '../config/storage.js'

const BAD_PATH_ERRORS = [
    'Path is required',
    'Path is outside the shared folder',
    'File must be a PDF',
    'Preview must be a PNG image no larger than 4 MB',
]

function decodePreview(preview) {
    const match = typeof preview === 'string'
        ? preview.match(/^data:image\/png;base64,([A-Za-z0-9+/]+={0,2})$/)
        : null
    if (!match) {
        throw new Error('Preview must be a PNG image no larger than 4 MB')
    }
    return Buffer.from(match[1], 'base64')
}

function sendPathError(request, reply, error, fallbackMessage) {
    if (error instanceof Error && BAD_PATH_ERRORS.includes(error.message)) {
        return reply.status(400).send({ error: error.message })
    }
    if (error?.code === 'ENOENT') {
        return reply.status(404).send({ error: 'Path does not exist' })
    }
    if (error?.code === 'ENOTDIR') {
        return reply.status(400).send({ error: 'Path must be a directory' })
    }
    request.log.error(error)
    return reply.status(500).send({ error: fallbackMessage })
}

export async function getFile(request, reply) {
    const { filename } = request.params
    try {
        const { root, relativePath } = fileService.getFilePath(filename)
        return reply.sendFile(relativePath, root)
    } catch (error) {
        return sendPathError(request, reply, error, 'Failed to get file')
    }
}

export async function getPdfPreview(request, reply) {
    try {
        const preview = await fileService.getPdfPreview(request.params.filename)
        return reply
            .type('image/png')
            .header('Cache-Control', 'private, no-cache')
            .send(preview)
    } catch (error) {
        if (error?.code === 'ENOENT') {
            return reply.status(404).send({ error: 'PDF preview not found' })
        }
        return sendPathError(request, reply, error, 'Failed to get PDF preview')
    }
}

export async function savePdfPreview(request, reply) {
    try {
        const preview = decodePreview(request.body?.preview)
        await fileService.savePdfPreview(request.params.filename, preview)
        return reply.status(201).send({ saved: true })
    } catch (error) {
        return sendPathError(request, reply, error, 'Failed to save PDF preview')
    }
}

export async function listFiles(request, reply) {
    const { file } = request.params
    try {
        const files = await fileService.listFiles(file)
        reply.send({ files })
    } catch (error) {
        return sendPathError(request, reply, error, 'Failed to list files')
    }
}

export async function listSources(request, reply) {
    reply.send({ sources: config.sharedFolders })
}
