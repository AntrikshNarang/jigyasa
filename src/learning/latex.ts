/**
 * Pure structural LaTeX normalizer for KaTeX display.
 * Converts occasional ASCII-math emitted by LLMs (e.g. `{-b +- sqrt(b^2 - 4ac)}/{2a}`)
 * into clean KaTeX (`\frac{-b \pm \sqrt{b^2 - 4ac}}{2a}`) without altering valid LaTeX.
 */
export function normalizeKatex(raw: string): string {
  let out = raw.trim()
  if (!out) return out

  // Normalize plus-minus variants with clean single spacing
  out = out.replace(/\s*(?:\+\/-|\+-|±)\s*/g, ' \\pm ')

  // Convert ASCII sqrt(...) to \sqrt{...} with balanced parenthesis matching
  let guard = 0
  while (/(?<!\\)\bsqrt\s*\(/.test(out) && guard++ < 8) {
    const match = /(?<!\\)\bsqrt\s*\(/.exec(out)
    if (!match) break
    const start = match.index
    const openIdx = start + match[0].length - 1
    let depth = 0
    let closeIdx = -1
    for (let i = openIdx; i < out.length; i++) {
      if (out[i] === '(') depth++
      else if (out[i] === ')') {
        depth--
        if (depth === 0) {
          closeIdx = i
          break
        }
      }
    }
    if (closeIdx === -1) break
    const inner = out.slice(openIdx + 1, closeIdx)
    out = `${out.slice(0, start)}\\sqrt{${inner}}${out.slice(closeIdx + 1)}`
  }

  // Convert brace-grouped ASCII fractions `{num}/{den}` -> `\frac{num}{den}`
  guard = 0
  while (/\}\s*\/\s*\{/.test(out) && guard++ < 8) {
    const slashIdx = out.search(/\}\s*\/\s*\{/)
    if (slashIdx === -1) break
    // Walk backward from `}` to find matching `{`
    let depth = 0
    let numStart = -1
    for (let i = slashIdx; i >= 0; i--) {
      if (out[i] === '}') depth++
      else if (out[i] === '{') {
        depth--
        if (depth === 0) {
          numStart = i
          break
        }
      }
    }
    const denOpen = out.indexOf('{', slashIdx)
    if (numStart === -1 || denOpen === -1) break
    // Skip if already preceded by a LaTeX command like \frac
    if (numStart > 0 && /[A-Za-z\\]/.test(out[numStart - 1])) break
    depth = 0
    let denEnd = -1
    for (let i = denOpen; i < out.length; i++) {
      if (out[i] === '{') depth++
      else if (out[i] === '}') {
        depth--
        if (depth === 0) {
          denEnd = i
          break
        }
      }
    }
    if (denEnd === -1) break
    const num = out.slice(numStart + 1, slashIdx)
    const den = out.slice(denOpen + 1, denEnd)
    out = `${out.slice(0, numStart)}\\frac{${num}}{${den}}${out.slice(denEnd + 1)}`
  }

  // Convert parenthesized ASCII fractions `(...)/(...)` -> `\frac{...}{...}`
  guard = 0
  while (/\)\s*\/\s*\(/.test(out) && guard++ < 8) {
    const slashIdx = out.search(/\)\s*\/\s*\(/)
    if (slashIdx === -1) break
    let depth = 0
    let numStart = -1
    for (let i = slashIdx; i >= 0; i--) {
      if (out[i] === ')') depth++
      else if (out[i] === '(') {
        depth--
        if (depth === 0) {
          numStart = i
          break
        }
      }
    }
    const denOpen = out.indexOf('(', slashIdx)
    if (numStart === -1 || denOpen === -1) break
    depth = 0
    let denEnd = -1
    for (let i = denOpen; i < out.length; i++) {
      if (out[i] === '(') depth++
      else if (out[i] === ')') {
        depth--
        if (depth === 0) {
          denEnd = i
          break
        }
      }
    }
    if (denEnd === -1) break
    const num = out.slice(numStart + 1, slashIdx)
    const den = out.slice(denOpen + 1, denEnd)
    out = `${out.slice(0, numStart)}\\frac{${num}}{${den}}${out.slice(denEnd + 1)}`
  }

  return out
}
