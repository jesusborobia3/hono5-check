'use strict'
// Just enough of a JavaScript tokenizer to tell code from comments, strings and
// templates. Returns `code` (same length as the input, with comments and literal
// contents blanked) and the lists of quoted strings and comments with their positions.
// Without this, an example in a JSDoc block or a scaffolding template would count
// as a real import.

const REGEX_BEFORE = /(?:^|[(,=:[!&|?{};+\-*%~^<>]|\b(?:return|typeof|case|in|of|delete|void|throw|new|else|do|yield|await))\s*$/

function lex (src) {
  const out = src.split('')
  const strings = []
  const comments = []
  const blank = (a, b) => { for (let k = a; k < b; k++) if (out[k] !== '\n') out[k] = ' ' }
  const stack = [] // one entry per open `${`: the brace depth inside it
  let i = 0
  const n = src.length

  function template (from) {
    // `from` is the first character of template text; returns the index after it
    let j = from
    while (j < n) {
      if (src[j] === '\\') { j += 2; continue }
      if (src[j] === '`') { blank(from, j); return j + 1 }
      if (src[j] === '$' && src[j + 1] === '{') { blank(from, j); stack.push(0); return j + 2 }
      j++
    }
    blank(from, n)
    return n
  }

  while (i < n) {
    const c = src[i]
    if (c === '/' && src[i + 1] === '/') {
      let j = src.indexOf('\n', i)
      if (j === -1) j = n
      comments.push({ start: i + 2, value: src.slice(i + 2, j) })
      blank(i, j); i = j
    } else if (c === '/' && src[i + 1] === '*') {
      const end = src.indexOf('*/', i + 2)
      const j = end === -1 ? n : end + 2
      comments.push({ start: i + 2, value: src.slice(i + 2, end === -1 ? n : end) })
      blank(i, j); i = j
    } else if (c === '"' || c === "'") {
      let j = i + 1
      while (j < n && src[j] !== c && src[j] !== '\n') j += src[j] === '\\' ? 2 : 1
      if (src[j] === c) {
        strings.push({ start: i, end: j + 1, value: src.slice(i + 1, j) })
        blank(i + 1, j)
        i = j + 1
      } else i++ // an apostrophe in JSX text, not a string
    } else if (c === '`') {
      i = template(i + 1)
    } else if (c === '{' && stack.length) {
      stack[stack.length - 1]++; i++
    } else if (c === '}' && stack.length) {
      if (stack[stack.length - 1] === 0) { stack.pop(); i = template(i + 1) } else { stack[stack.length - 1]--; i++ }
    } else if (c === '/' && REGEX_BEFORE.test(out.slice(Math.max(0, i - 24), i).join(''))) {
      let j = i + 1
      let cls = false
      while (j < n && src[j] !== '\n' && (cls || src[j] !== '/')) {
        if (src[j] === '\\') j++
        else if (src[j] === '[') cls = true
        else if (src[j] === ']') cls = false
        j++
      }
      if (src[j] === '/') { blank(i + 1, j); i = j + 1 } else i++
    } else i++
  }
  return { code: out.join(''), strings, comments }
}

function lineIndex (src) {
  const starts = [0]
  for (let i = src.indexOf('\n'); i !== -1; i = src.indexOf('\n', i + 1)) starts.push(i + 1)
  return (pos) => {
    let lo = 0
    let hi = starts.length - 1
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (starts[mid] <= pos) lo = mid; else hi = mid - 1 }
    return lo + 1
  }
}

// Every module specifier in the file: { spec, kind: 'static' | 'require' | 'dynamic', clause, pos }
function imports (lexed) {
  const res = []
  for (const s of lexed.strings) {
    const before = lexed.code.slice(Math.max(0, s.start - 2000), s.start)
    if (/\bimport\s*\(\s*$/.test(before)) res.push({ spec: s.value, kind: 'dynamic', clause: '', pos: s.start })
    else if (/(?:\b|__)require\s*\(\s*$/.test(before)) {
      const m = /(?:const|let|var)\s*(\{[^{}]*\})\s*=\s*(?:__)?require\s*\(\s*$/.exec(before)
      res.push({ spec: s.value, kind: 'require', clause: m ? m[1] : '', pos: s.start })
    } else if (/(?:\bfrom|\bimport)\s*$/.test(before)) {
      const m = /\b(?:import|export)\b(?!.*\b(?:import|export)\b)([^;]*)\bfrom\s*$/s.exec(before) || /\}\s*from\s*$/.exec(before)
      const clause = (m && m[1]) || ''
      res.push({ spec: s.value, kind: 'static', typeOnly: /^\s*type\b(?!\s*,|\s+from)/.test(clause), clause, pos: s.start })
    }
  }
  return res
}

// Original names in `{ a, type b, c as d, e: f }`
function importedNames (clause) {
  const m = /\{([^}]*)\}/.exec(clause)
  if (!m) return []
  return m[1].split(',').map((x) => x.trim().replace(/^type\s+/, '').split(/\s+as\s+|\s*:\s*/)[0].trim()).filter(Boolean)
}

module.exports = { lex, lineIndex, imports, importedNames }
