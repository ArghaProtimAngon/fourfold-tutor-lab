import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'

const port = Number(process.argv[2] ?? 4173)
const mime = { html: 'text/html', css: 'text/css', mjs: 'text/javascript' }
createServer(async (request, response) => {
  const path = new URL(request.url, 'http://localhost').pathname
  const name = path === '/' ? 'index.html' : path.slice(1)
  if (!/^[a-z-]+\.(html|css|mjs)$/.test(name)) {
    response.writeHead(404).end()
    return
  }
  try {
    const body = await readFile(new URL('./public/' + name, import.meta.url))
    response.writeHead(200, { 'content-type': mime[name.split('.').at(-1)] + '; charset=utf-8' }).end(body)
  } catch {
    response.writeHead(404).end()
  }
}).listen(port, '127.0.0.1', () => console.log('Fourfold is running at http://127.0.0.1:' + port))
