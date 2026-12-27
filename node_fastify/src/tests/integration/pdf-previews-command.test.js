import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { test } from 'node:test'

function createBlankPdf() {
    const objects = [
        '<< /Type /Catalog /Pages 2 0 R >>',
        '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
        '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 100 100] /Resources << >> /Contents 4 0 R >>',
        '<< /Length 0 >>\nstream\nendstream',
    ]
    let contents = '%PDF-1.4\n'
    const offsets = [0]
    for (let index = 0; index < objects.length; index += 1) {
        offsets.push(Buffer.byteLength(contents))
        contents += `${index + 1} 0 obj\n${objects[index]}\nendobj\n`
    }

    const crossReferenceOffset = Buffer.byteLength(contents)
    contents += `xref\n0 ${offsets.length}\n0000000000 65535 f \n`
    for (const offset of offsets.slice(1)) {
        contents += `${String(offset).padStart(10, '0')} 00000 n \n`
    }
    contents += `trailer\n<< /Root 1 0 R /Size ${offsets.length} >>\n`
    contents += `startxref\n${crossReferenceOffset}\n%%EOF\n`
    return contents
}

test('PDF preview command generates missing previews and skips cached ones', async () => {
    const sharedRoot = await mkdtemp(path.join(os.tmpdir(), 'mizore-preview-command-'))
    const pdfPath = path.join(sharedRoot, `preview-${randomUUID()}.pdf`)
    const cacheDirectory = path.resolve('.cache/pdf-previews')
    const cachePrefix = `${createHash('sha256').update(pdfPath).digest('hex')}-`
    await mkdir(cacheDirectory, { recursive: true })
    await writeFile(pdfPath, createBlankPdf())

    const runCommand = () => spawnSync(
        process.execPath,
        ['scripts/generate-pdf-previews.js'],
        {
            cwd: process.cwd(),
            encoding: 'utf8',
            env: { ...process.env, SHARED_FOLDERS: sharedRoot },
        },
    )

    try {
        const firstRun = runCommand()
        assert.equal(firstRun.status, 0, firstRun.stderr || firstRun.error?.message)
        assert.match(firstRun.stdout, /1 generated, 0 cached, 0 failed/)

        const cacheFiles = (await readdir(cacheDirectory))
            .filter((entry) => entry.startsWith(cachePrefix))
        assert.equal(cacheFiles.length, 1)
        const preview = await readFile(path.join(cacheDirectory, cacheFiles[0]))
        assert.deepEqual(
            [...preview.subarray(0, 8)],
            [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
        )

        const secondRun = runCommand()
        assert.equal(secondRun.status, 0, secondRun.stderr || secondRun.error?.message)
        assert.match(secondRun.stdout, /0 generated, 1 cached, 0 failed/)
    } finally {
        const cacheFiles = await readdir(cacheDirectory)
        await Promise.all(
            cacheFiles
                .filter((entry) => entry.startsWith(cachePrefix))
                .map((entry) => rm(path.join(cacheDirectory, entry), { force: true })),
        )
        await rm(sharedRoot, { recursive: true, force: true })
    }
})
