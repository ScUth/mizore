import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import dotenv from 'dotenv'
import { createCanvas } from '@napi-rs/canvas'
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs'

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url))
const envFile = path.resolve(scriptDirectory, '../../.env')
const dotenvResult = dotenv.config({ path: envFile })
if (dotenvResult.error && dotenvResult.error.code !== 'ENOENT') {
    throw dotenvResult.error
}

const { default: storageConfig } = await import('../src/config/storage.js')
const fileService = await import('../src/services/file.service.js')

function parseOptions(args) {
    const unknownOptions = args.filter((argument) => argument !== '--force' && argument !== '--help')
    if (unknownOptions.length > 0) {
        throw new Error(`Unknown option: ${unknownOptions.join(', ')}`)
    }
    return { help: args.includes('--help'), force: args.includes('--force') }
}

async function findPdfFiles(directory, errors) {
    let entries
    try {
        entries = await fs.readdir(directory, { withFileTypes: true })
    } catch (error) {
        errors.push({ path: directory, error })
        return []
    }

    const files = []
    for (const entry of entries) {
        const entryPath = path.join(directory, entry.name)
        if (entry.isDirectory()) {
            for (const file of await findPdfFiles(entryPath, errors)) {
                files.push(file)
            }
        } else if (entry.isFile() && path.extname(entry.name).toLowerCase() === '.pdf') {
            files.push(entryPath)
        }
    }
    return files
}

async function renderFirstPage(pdfPath) {
    const sourceStats = await fs.stat(pdfPath)
    const loadingTask = pdfjs.getDocument({
        data: new Uint8Array(await fs.readFile(pdfPath)),
        useSystemFonts: true,
    })
    let document

    try {
        document = await loadingTask.promise
        const page = await document.getPage(1)
        const baseViewport = page.getViewport({ scale: 1 })
        const scale = Math.min(
            600 / baseViewport.width,
            1200 / baseViewport.height,
        )
        const viewport = page.getViewport({ scale })
        const width = Math.ceil(viewport.width)
        const height = Math.ceil(viewport.height)
        const canvas = createCanvas(width, height)
        const canvasContext = canvas.getContext('2d')
        canvasContext.fillStyle = '#fff'
        canvasContext.fillRect(0, 0, width, height)

        await page.render({ canvas, canvasContext, viewport }).promise

        const currentStats = await fs.stat(pdfPath)
        if (
            sourceStats.size !== currentStats.size ||
            sourceStats.mtimeMs !== currentStats.mtimeMs
        ) {
            throw new Error('PDF changed while its preview was being generated')
        }
        return canvas.toBuffer('image/png')
    } finally {
        if (document) await document.destroy()
        else await loadingTask.destroy()
    }
}

async function main() {
    const options = parseOptions(process.argv.slice(2))
    if (options.help) {
        console.log('Usage: npm run previews:generate [-- --force]')
        console.log('Without --force, existing previews are skipped.')
        console.log('With --force, the preview cache is cleared before regenerating all PDFs.')
        return
    }

    const scanErrors = []
    const files = new Set()
    for (const root of storageConfig.sharedFolders) {
        for (const file of await findPdfFiles(root, scanErrors)) {
            files.add(file)
        }
    }

    for (const { path: failedPath, error } of scanErrors) {
        console.error(`Could not scan "${failedPath}":`, error)
    }
    if (options.force && scanErrors.length > 0) {
        console.error('Preview cache was not cleared because one or more folders could not be scanned.')
        console.log(`PDF preview generation complete: 0 generated, 0 cached, ${scanErrors.length} failed.`)
        process.exitCode = 1
        return
    }

    if (options.force) {
        await fileService.clearPdfPreviewCache()
        console.log('Cleared the PDF preview cache.')
    }

    let generated = 0
    let skipped = 0
    let failed = scanErrors.length
    const pdfFiles = [...files].sort((a, b) => a.localeCompare(b))
    for (const pdfPath of pdfFiles) {
        try {
            if (!options.force && await fileService.hasPdfPreview(pdfPath)) {
                skipped += 1
                console.log(`Cached: ${pdfPath}`)
                continue
            }

            const preview = await renderFirstPage(pdfPath)
            await fileService.savePdfPreview(pdfPath, preview)
            generated += 1
            console.log(`Generated: ${pdfPath}`)
        } catch (error) {
            failed += 1
            console.error(`Failed: ${pdfPath}`, error)
        }
    }

    console.log(
        `PDF preview generation complete: ${generated} generated, ${skipped} cached, ${failed} failed.`,
    )
    if (failed > 0) process.exitCode = 1
}

main().catch((error) => {
    console.error('PDF preview generation failed:', error)
    process.exitCode = 1
})
