const http = require("node:http")
const fs = require("node:fs")
const path = require("node:path")

const root = __dirname
const port = 8899
const types = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
}

// Runs the real Vercel function locally. Set AIRTABLE_TOKEN and AIRTABLE_BASE_ID in the environment.
const leadHandler = require("./api/lead.js")

function lead(request, response) {
  let raw = ""
  request.on("data", (chunk) => {
    raw += chunk
    if (raw.length > 1e5) request.destroy()
  })
  request.on("end", () => {
    let body = null
    try {
      body = JSON.parse(raw)
    } catch {}
    const res = {
      setHeader: (key, value) => response.setHeader(key, value),
      status(code) {
        response.statusCode = code
        return res
      },
      json(payload) {
        response.setHeader("content-type", "application/json")
        response.end(JSON.stringify(payload))
      },
    }
    leadHandler({ method: request.method, body }, res)
  })
}

http
  .createServer((request, response) => {
    if (request.url.split("?")[0] === "/api/lead") {
      lead(request, response)
      return
    }

    const cleanPath = request.url.split("?")[0]
    const requestPath = cleanPath === "/" ? "/index.html" : cleanPath
    const filePath = path.resolve(root, `.${decodeURIComponent(requestPath)}`)
    if (!filePath.startsWith(root) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      response.writeHead(404).end("Not found")
      return
    }
    response.writeHead(200, { "content-type": types[path.extname(filePath)] || "application/octet-stream" })
    fs.createReadStream(filePath).pipe(response)
  })
  .listen(port, "127.0.0.1", () => {
    console.log(`EduRecruitment preview: http://localhost:${port}/index.html`)
  })
