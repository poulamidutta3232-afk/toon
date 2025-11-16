import type { CommandDef } from 'citty'
import type { DecodeOptions, Delimiter, EncodeOptions } from '../../toon/src'
import type { InputSource } from './types'
import * as path from 'node:path'
import process from 'node:process'
import { defineCommand } from 'citty'
import { consola } from 'consola'
import { DEFAULT_DELIMITER, DELIMITERS } from '../../toon/src'
import { name, version } from '../package.json' with { type: 'json' }
import { decodeToJson, encodeToToon } from './conversion'
import { detectMode } from './utils'
import { exec } from 'child_process'
import { promisify } from 'util'
import { readFileSync, existsSync } from 'fs'

const execAsync = promisify(exec)

const toonCommand = defineCommand({
  meta: {
    name: 'toon',
    description: 'Convert between JSON and TOON formats',
  },
  args: {
    input: {
      type: 'positional',
      description: 'Input file path (omit or use "-" to read from stdin)',
      required: false,
    },
    output: {
      type: 'string',
      description: 'Output file path',
      alias: 'o',
    },
    encode: {
      type: 'boolean',
      description: 'Encode JSON to TOON (auto-detected by default)',
      alias: 'e',
    },
    decode: {
      type: 'boolean',
      description: 'Decode TOON to JSON (auto-detected by default)',
      alias: 'd',
    },
    delimiter: {
      type: 'string',
      description: 'Delimiter for arrays: comma (,), tab (\\t), or pipe (|)',
      default: ',',
    },
    indent: {
      type: 'string',
      description: 'Indentation size',
      default: '2',
    },
    strict: {
      type: 'boolean',
      description: 'Enable strict mode for decoding',
      default: true,
    },
    keyFolding: {
      type: 'string',
      description: 'Enable key folding: off, safe (default: off)',
      default: 'off',
    },
    flattenDepth: {
      type: 'string',
      description: 'Maximum folded segment count when key folding is enabled (default: Infinity)',
    },
    expandPaths: {
      type: 'string',
      description: 'Enable path expansion: off, safe (default: off)',
      default: 'off',
    },
    stats: {
      type: 'boolean',
      description: 'Show token statistics',
      default: false,
    },
  },
  async run({ args }) {
    const input = args.input

    const inputSource: InputSource = !input || input === '-'
      ? { type: 'stdin' }
      : { type: 'file', path: path.resolve(input) }
    const outputPath = args.output ? path.resolve(args.output) : undefined

    // Parse and validate indent
    const indent = Number.parseInt(args.indent || '2', 10)
    if (Number.isNaN(indent) || indent < 0) {
      throw new Error(`Invalid indent value: ${args.indent}`)
    }

    // Validate delimiter
    const delimiter = args.delimiter || DEFAULT_DELIMITER
    if (!(Object.values(DELIMITERS)).includes(delimiter as Delimiter)) {
      throw new Error(`Invalid delimiter "${delimiter}". Valid delimiters are: comma (,), tab (\\t), pipe (|)`)
    }

    // Validate `keyFolding`
    const keyFolding = args.keyFolding || 'off'
    if (keyFolding !== 'off' && keyFolding !== 'safe') {
      throw new Error(`Invalid keyFolding value "${keyFolding}". Valid values are: off, safe`)
    }

    // Parse and validate `flattenDepth`
    let flattenDepth: number | undefined
    if (args.flattenDepth !== undefined) {
      flattenDepth = Number.parseInt(args.flattenDepth, 10)
      if (Number.isNaN(flattenDepth) || flattenDepth < 0) {
        throw new Error(`Invalid flattenDepth value: ${args.flattenDepth}`)
      }
    }

    // Validate `expandPaths`
    const expandPaths = args.expandPaths || 'off'
    if (expandPaths !== 'off' && expandPaths !== 'safe') {
      throw new Error(`Invalid expandPaths value "${expandPaths}". Valid values are: off, safe`)
    }

    const mode = detectMode(inputSource, args.encode, args.decode)

    try {
      if (mode === 'encode') {
        await encodeToToon({
          input: inputSource,
          output: outputPath,
          delimiter: delimiter as Delimiter,
          indent,
          keyFolding: keyFolding as NonNullable<EncodeOptions['keyFolding']>,
          flattenDepth,
          printStats: args.stats === true,
        })
      }
      else {
        await decodeToJson({
          input: inputSource,
          output: outputPath,
          indent,
          strict: args.strict !== false,
          expandPaths: expandPaths as NonNullable<DecodeOptions['expandPaths']>,
        })
      }
    }
    catch (error) {
      consola.error(error)
      process.exit(1)
    }
  },
})

const trackInstagramCommand = defineCommand({
  meta: {
    name: 'track-instagram',
    description: 'Track an Instagram account for changes and posts',
  },
  args: {
    username: {
      type: 'string',
      description: 'Instagram username to track',
      required: true,
    },
    continuous: {
      type: 'boolean',
      description: 'Run continuous tracking (default: false)',
      default: false,
    },
    interval: {
      type: 'number',
      description: 'Tracking interval in minutes for continuous mode (default: 30)',
      default: 30,
    },
  },
  async run({ args }) {
    const { username, continuous, interval } = args
    console.log(`Starting Instagram tracker for @${username}`)

    const dataFile = path.join(process.cwd(), `${username}_data.json`)

    try {
      if (continuous) {
        console.log(`Running in continuous mode with ${interval} minute intervals`)
        console.log('Press Ctrl+C to stop tracking')

        const trackAndLog = async () => {
          try {
            const { stdout } = await execAsync(`python3 track_instagram.py`, {
              cwd: process.cwd(),
            })
            console.log(`[${new Date().toISOString()}] Tracking completed`)
          } catch (error) {
            console.error('Error during tracking:', error.message)
          }
        }

        // Initial run
        await trackAndLog()

        // Set up interval
        const intervalId = setInterval(trackAndLog, interval * 60 * 1000)

        // Handle graceful shutdown
        process.on('SIGINT', () => {
          console.log('\nStopping continuous tracking...')
          clearInterval(intervalId)
          process.exit(0)
        })

        // Keep the process running
        await new Promise(() => {}) // This will run indefinitely until SIGINT
      } else {
        // Single run
        const { stdout, stderr } = await execAsync(`python3 track_instagram.py`, {
          cwd: process.cwd(),
        })

        if (stderr) {
          console.error('Tracker stderr:', stderr)
        }

        console.log('Tracking completed:')
        console.log(stdout)

        // Display current data if available
        if (existsSync(dataFile)) {
          const data = JSON.parse(readFileSync(dataFile, 'utf-8'))
          console.log('\nCurrent account data:')
          console.log(`Username: ${data.username}`)
          console.log(`Full name: ${data.full_name}`)
          console.log(`Followers: ${data.followers}`)
          console.log(`Following: ${data.following}`)
          console.log(`Posts: ${data.posts}`)
          console.log(`Private: ${data.is_private}`)
          console.log(`Verified: ${data.is_verified}`)
        }
      }
    }
    catch (error) {
      console.error('Error running Instagram tracker:', error.message)
      process.exit(1)
    }
  },
})

export const mainCommand = defineCommand({
  meta: {
    name,
    description: 'TOON CLI — Convert between JSON and TOON formats, plus Instagram tracking',
    version,
  },
  subCommands: {
    toon: toonCommand,
    'track-instagram': trackInstagramCommand,
  },
  async run() {
    // Default behavior - show help
    console.log('Use "toon" for TOON format conversion or "track-instagram" for Instagram tracking')
    console.log('Run with --help for more information')
  },
})
