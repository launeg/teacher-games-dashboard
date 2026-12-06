// Waits until a URL answers 2xx, e.g. the mock sign-in server (a Java app that takes a few
// seconds to start and whose image has no shell for a Docker health check).
//   node dev/wait-for.mjs http://localhost:8089/isalive [timeoutSeconds]
const [url, timeout = '60'] = process.argv.slice(2)
const deadline = Date.now() + Number(timeout) * 1000
while (Date.now() < deadline) {
  try {
    if ((await fetch(url)).ok) process.exit(0)
  } catch {
    // not up yet
  }
  await new Promise((r) => setTimeout(r, 500))
}
console.error(`Timed out after ${timeout}s waiting for ${url}`)
process.exit(1)
