#!/usr/bin/env node
// One-command local dev: starts the FastAPI backend (venv python when
// present) and the Vite frontend together, prefixing their logs.
// Usage from the repository root: npm run dev
const { spawn } = require('child_process')
const fs = require('fs')
const path = require('path')

const ROOT = path.join(__dirname, '..')
const isWin = process.platform === 'win32'

const venvPython = path.join(ROOT, 'backend', 'venv', isWin ? 'Scripts\\python.exe' : 'bin/python')
const python = fs.existsSync(venvPython) ? venvPython : (isWin ? 'python' : 'python3')

const children = []

function start(name, command, args, cwd) {
  const child = spawn(command, args, {
    cwd,
    shell: isWin,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  children.push(child)
  const prefix = `[${name}] `
  const write = (chunk) => {
    for (const line of chunk.toString().split(/\r?\n/)) {
      if (line) process.stdout.write(prefix + line + '\n')
    }
  }
  child.stdout.on('data', write)
  child.stderr.on('data', write)
  child.on('error', (err) => {
    process.stderr.write(`${prefix}failed to start: ${err.message}\n`)
  })
  child.on('exit', (code) => {
    if (code && code !== 0) {
      process.stderr.write(`${prefix}exited with code ${code}\n`)
      shutdown(code)
    }
  })
  return child
}

let shuttingDown = false
function shutdown(code = 0) {
  if (shuttingDown) return
  shuttingDown = true
  for (const child of children) {
    try { child.kill() } catch { /* already gone */ }
  }
  process.exit(code)
}

process.on('SIGINT', () => shutdown(0))
process.on('SIGTERM', () => shutdown(0))

start('backend', python, ['-m', 'uvicorn', 'app.main:app', '--reload', '--port', '8000', '--reload-dir', 'app'], path.join(ROOT, 'backend'))
start('frontend', 'npm', ['run', 'dev'], path.join(ROOT, 'frontend'))

console.log('[dev] backend http://127.0.0.1:8000 (health: /health) · frontend http://localhost:5173 · Ctrl+C stops both')
