import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { mkdir, readdir, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { after, test } from 'node:test'
import { generateAccessToken } from '../../utils/jwt.js'
import { app, closeTestApp, secondSharedFolder, sharedFolder } from './setup.js'

after(closeTestApp)

test('listing files returns entries from the requested shared folder', async () => {
    const documentsFolder = path.join(sharedFolder, 'documents')
    await mkdir(documentsFolder)
    await writeFile(path.join(documentsFolder, 'report.txt'), 'Report contents')

    const response = await app.inject({ method: 'GET', url: '/api/list/documents' })

    assert.equal(response.statusCode, 200)
    assert.deepEqual(response.json(), { files: ['report.txt'] })
})

test('listing files supports long encoded nested paths', async () => {
    const relativeFolder = [
        'sdb931',
        'Anime (DL)',
        'Anime Audio Download Music',
        'Anime-Haruhi Music',
        'Melancholy of Haruhi Suzumiya',
        'SHYu - Haruhi no Kioku',
    ].join('/')
    const targetFolder = path.join(sharedFolder, ...relativeFolder.split('/'))
    await mkdir(targetFolder, { recursive: true })
    await writeFile(path.join(targetFolder, 'track.mp3'), 'Track contents')

    const response = await app.inject({
        method: 'GET',
        url: `/api/list/${encodeURIComponent(relativeFolder)}`,
    })

    assert.equal(response.statusCode, 200)
    assert.deepEqual(response.json(), { files: ['track.mp3'] })
})

test('downloading a shared file returns its contents', async () => {
    await writeFile(path.join(sharedFolder, 'report.txt'), 'Report contents')

    const response = await app.inject({ method: 'GET', url: '/api/files/report.txt' })

    assert.equal(response.statusCode, 200)
    assert.equal(response.body, 'Report contents')
})

test('listing files works with an absolute path inside any configured root', async () => {
    const moviesFolder = path.join(secondSharedFolder, 'movies')
    await mkdir(moviesFolder)
    await writeFile(path.join(moviesFolder, 'film.mkv'), 'Film contents')

    // The frontend strips the leading slash, so send it without one.
    const relativeToFs = moviesFolder.replace(/^\/+/, '')
    const response = await app.inject({
        method: 'GET',
        url: `/api/list/${encodeURIComponent(relativeToFs)}`,
    })

    assert.equal(response.statusCode, 200)
    assert.deepEqual(response.json(), { files: ['film.mkv'] })
})

test('downloading a file from the second root returns its contents', async () => {
    const filePath = path.join(secondSharedFolder, 'notes.txt')
    await writeFile(filePath, 'Notes contents')

    const response = await app.inject({
        method: 'GET',
        url: `/api/files/${encodeURIComponent(filePath)}`,
    })

    assert.equal(response.statusCode, 200)
    assert.equal(response.body, 'Notes contents')
})

test('PDF previews are saved and served from the repository cache', async () => {
    const filename = `preview-${randomUUID()}.pdf`
    const filePath = path.join(sharedFolder, filename)
    const cacheDirectory = path.resolve('.cache/pdf-previews')
    const fileHash = createHash('sha256').update(filePath).digest('hex')
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00])
    const token = generateAccessToken({ id: 1, username: 'member', role: 'user' })
    const headers = { authorization: `Bearer ${token}` }
    await writeFile(filePath, '%PDF-1.7')
    await mkdir(cacheDirectory, { recursive: true })

    try {
        const invalidResponse = await app.inject({
            method: 'POST',
            url: `/api/previews/${encodeURIComponent(filePath)}`,
            headers,
            payload: { preview: 'not an image' },
        })
        assert.equal(invalidResponse.statusCode, 400)

        const saveResponse = await app.inject({
            method: 'POST',
            url: `/api/previews/${encodeURIComponent(filePath)}`,
            headers,
            payload: { preview: `data:image/png;base64,${png.toString('base64')}` },
        })

        assert.equal(saveResponse.statusCode, 201)
        assert.deepEqual(saveResponse.json(), { saved: true })

        const previewResponse = await app.inject({
            method: 'GET',
            url: `/api/previews/${encodeURIComponent(filePath)}`,
            headers,
        })

        assert.equal(previewResponse.statusCode, 200)
        assert.match(previewResponse.headers['content-type'], /image\/png/)
        assert.deepEqual(previewResponse.rawPayload, png)

        await writeFile(filePath, '%PDF-1.7 updated')
        const stalePreviewResponse = await app.inject({
            method: 'GET',
            url: `/api/previews/${encodeURIComponent(filePath)}`,
            headers,
        })
        assert.equal(stalePreviewResponse.statusCode, 404)
    } finally {
        const cacheFiles = await readdir(cacheDirectory)
        await Promise.all(
            cacheFiles
                .filter((entry) => entry.startsWith(`${fileHash}-`))
                .map((entry) => rm(path.join(cacheDirectory, entry), { force: true })),
        )
    }
})

test('listing files rejects paths outside every configured root', async () => {
    const response = await app.inject({
        method: 'GET',
        url: `/api/list/${encodeURIComponent('../../etc')}`,
    })

    assert.equal(response.statusCode, 400)
    assert.deepEqual(response.json(), { error: 'Path is outside the shared folder' })
})

test('downloading a file rejects paths outside every configured root', async () => {
    const response = await app.inject({
        method: 'GET',
        url: `/api/files/${encodeURIComponent('/etc/passwd')}`,
    })

    // "/etc/passwd" is not under a root, so it is treated as relative to the first root.
    assert.equal(response.statusCode, 404)
})

test('listing sources rejects a request without a token', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/sources' })

    assert.equal(response.statusCode, 401)
})

test('listing sources returns every configured root', async () => {
    const token = generateAccessToken({ id: 1, username: 'member', role: 'user' })
    const response = await app.inject({
        method: 'GET',
        url: '/api/sources',
        headers: { authorization: `Bearer ${token}` },
    })

    assert.equal(response.statusCode, 200)
    assert.deepEqual(response.json(), { sources: [sharedFolder, secondSharedFolder] })
})
