import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { execFileSync } from 'node:child_process';
import { webUI } from './web_ui.js';

/**
 * Executes a compiled BJP v0.5.0 WebAssembly binary with full host runtime
 * (I/O, strings, dicts, filesystem, JSON, synchronous HTTP client, and HTTP server).
 */
export async function runWasm(wasmBytes, { onOutput, stdinLines = null, cliArgs = [] } = {}) {
  let instance = null;
  let memory = null;
  let lineBuffer = '';
  const outputLines = [];
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();

  // Host Dict table: handle (1..N) -> Map
  const dicts = [null];
  // Interactive stdin line queue (used in tests or piped stdin)
  let mockStdinIdx = 0;

  const readStr = (ptr) => {
    const view = new DataView(memory.buffer);
    const len = view.getInt32(ptr, true);
    const bytes = new Uint8Array(memory.buffer, ptr + 4, len);
    return decoder.decode(bytes);
  };

  const writeStr = (text) => {
    const bytes = encoder.encode(String(text));
    const ptr = instance.exports.__bjp_alloc_str(bytes.length);
    new Uint8Array(memory.buffer, ptr + 4, bytes.length).set(bytes);
    return ptr;
  };

  const readStrArray = (hdrPtr) => {
    const view = new DataView(memory.buffer);
    const dataPtr = view.getInt32(hdrPtr, true);
    const len = view.getInt32(hdrPtr + 4, true);
    const out = [];
    for (let i = 0; i < len; i++) {
      out.push(readStr(view.getInt32(dataPtr + i * 8, true)));
    }
    return out;
  };

  const writeStrArray = (arr) => {
    const hdr = instance.exports.__bjp_vec_new(BigInt(arr.length));
    // Pre-allocate strings BEFORE reading dataPtr in case memory.grow shifts memory.buffer!
    const ptrs = arr.map((s) => writeStr(s));
    const view = new DataView(memory.buffer);
    const dataPtr = view.getInt32(hdr, true);
    ptrs.forEach((p, i) => {
      view.setInt32(dataPtr + i * 8, p, true);
    });
    return hdr;
  };

  const writeI64Array = (arr) => {
    const hdr = instance.exports.__bjp_vec_new(BigInt(arr.length));
    const view = new DataView(memory.buffer);
    const dataPtr = view.getInt32(hdr, true);
    arr.forEach((val, i) => {
      view.setBigInt64(dataPtr + i * 8, BigInt(val), true);
    });
    return hdr;
  };

  const readStdinLine = () => {
    if (Array.isArray(stdinLines)) {
      return mockStdinIdx < stdinLines.length ? stdinLines[mockStdinIdx++] : '';
    }
    const bytes = [];
    const buf = Buffer.alloc(1);
    while (true) {
      let n = 0;
      try {
        n = fs.readSync(0, buf, 0, 1, null);
      } catch {
        break;
      }
      if (n === 0) break;
      if (buf[0] === 10) break; // \n
      if (buf[0] !== 13) bytes.push(buf[0]);
    }
    return Buffer.from(bytes).toString('utf8');
  };

  const syncHttpRequest = (url, method = 'GET', body = '') => {
    const script = `
      (async () => {
        const opts = { method: ${JSON.stringify(method)} };
        if (opts.method !== 'GET') opts.body = ${JSON.stringify(body)};
        const res = await fetch(${JSON.stringify(url)}, opts);
        process.stdout.write(await res.text());
      })().catch((e) => {
        process.stderr.write(e.message);
        process.exit(1);
      });
    `;
    try {
      return execFileSync(process.execPath, ['-e', script], { encoding: 'utf8', timeout: 15000 });
    } catch (err) {
      throw new Error(`HTTP ${method} failed for '${url}': ${err.stderr || err.message}`);
    }
  };

  const getDict = (id) => {
    const d = dicts[id];
    if (!d) throw new Error(`Invalid dict handle ${id}`);
    return d;
  };

  const writeChunk = (text) => {
    lineBuffer += text;
  };

  const flushLine = () => {
    if (onOutput) onOutput(lineBuffer);
    else process.stdout.write(lineBuffer + '\n');
    outputLines.push(lineBuffer);
    lineBuffer = '';
  };

  const startTime = performance.now();
  let serverPromise = null;

  const imports = {
    env: {
      print_i64: (v) => writeChunk(v.toString()),
      print_f64: (v) => writeChunk(Number.isInteger(v) ? v.toFixed(1) : String(v)),
      print_bool: (v) => writeChunk(v ? 'true' : 'false'),
      print_str: (ptr) => writeChunk(readStr(ptr)),
      print_ptr: (ptr) => writeChunk(`<ref:0x${ptr.toString(16)}>`),
      print_space: () => writeChunk(' '),
      print_nl: () => flushLine(),

      input_str: (promptPtr) => {
        const prompt = readStr(promptPtr);
        if (prompt) {
          if (onOutput) writeChunk(prompt);
          else process.stdout.write(prompt);
        }
        return writeStr(readStdinLine());
      },

      clock_ms: () => performance.now() - startTime,
      sleep_ms: (ms) => {
        const target = Date.now() + Number(ms);
        const sab = new SharedArrayBuffer(4);
        const view = new Int32Array(sab);
        while (Date.now() < target) {
          Atomics.wait(view, 0, 0, Math.min(50, Math.max(1, target - Date.now())));
        }
      },

      str_from_i64: (v) => writeStr(v.toString()),
      str_from_f64: (v) => writeStr(Number.isInteger(v) ? v.toFixed(1) : String(v)),
      str_from_bool: (v) => writeStr(v ? 'true' : 'false'),
      str_to_i64: (ptr) => {
        const s = readStr(ptr).trim();
        const n = Number(s);
        if (!Number.isFinite(n) || s === '') throw new Error(`Cannot parse '${s}' as int`);
        return BigInt(Math.trunc(n));
      },
      str_to_f64: (ptr) => {
        const s = readStr(ptr).trim();
        const n = parseFloat(s);
        if (Number.isNaN(n)) throw new Error(`Cannot parse '${s}' as float`);
        return n;
      },
      str_to_bool: (ptr) => {
        const s = readStr(ptr).trim().toLowerCase();
        return s === 'true' || s === '1' ? 1 : 0;
      },

      str_len: (ptr) => BigInt(Array.from(readStr(ptr)).length),
      str_char_at: (ptr, idx) => {
        const chars = Array.from(readStr(ptr));
        const i = Number(idx);
        if (i < 0 || i >= chars.length) throw new Error(`String index ${i} out of bounds (len ${chars.length})`);
        return writeStr(chars[i]);
      },
      str_substr: (ptr, start, len) => {
        const chars = Array.from(readStr(ptr));
        const s = Math.max(0, Number(start));
        const l = Math.max(0, Number(len));
        return writeStr(chars.slice(s, s + l).join(''));
      },
      str_contains: (ptr, subPtr) => (readStr(ptr).includes(readStr(subPtr)) ? 1 : 0),
      str_starts_with: (ptr, prePtr) => (readStr(ptr).startsWith(readStr(prePtr)) ? 1 : 0),
      str_ends_with: (ptr, sufPtr) => (readStr(ptr).endsWith(readStr(sufPtr)) ? 1 : 0),
      str_split: (ptr, sepPtr) => writeStrArray(readStr(ptr).split(readStr(sepPtr))),
      str_trim: (ptr) => writeStr(readStr(ptr).trim()),
      str_upper: (ptr) => writeStr(readStr(ptr).toUpperCase()),
      str_lower: (ptr) => writeStr(readStr(ptr).toLowerCase()),
      str_replace: (ptr, aPtr, bPtr) => writeStr(readStr(ptr).replaceAll(readStr(aPtr), readStr(bPtr))),

      math_sin: (x) => Math.sin(x),
      math_cos: (x) => Math.cos(x),
      math_pow: (a, b) => Math.pow(a, b),
      math_round: (x) => Math.round(x),
      rand_int: (min, max) => {
        const lo = Number(min);
        const hi = Number(max);
        return BigInt(Math.floor(Math.random() * (hi - lo + 1)) + lo);
      },
      rand_float: () => Math.random(),

      fs_read: (pathPtr) => writeStr(fs.readFileSync(readStr(pathPtr), 'utf8')),
      fs_write: (pathPtr, contentPtr) => {
        try {
          fs.writeFileSync(readStr(pathPtr), readStr(contentPtr), 'utf8');
          return 1;
        } catch {
          return 0;
        }
      },
      fs_append: (pathPtr, contentPtr) => {
        try {
          fs.appendFileSync(readStr(pathPtr), readStr(contentPtr), 'utf8');
          return 1;
        } catch {
          return 0;
        }
      },
      fs_exists: (pathPtr) => (fs.existsSync(readStr(pathPtr)) ? 1 : 0),
      sys_args: () => writeStrArray(cliArgs),

      dict_new: () => {
        dicts.push(new Map());
        return dicts.length - 1;
      },
      dict_set_s_i64: (id, k, v) => getDict(id).set(readStr(k), v),
      dict_set_s_f64: (id, k, v) => getDict(id).set(readStr(k), v),
      dict_set_s_i32: (id, k, v) => getDict(id).set(readStr(k), v),
      dict_set_i_i64: (id, k, v) => getDict(id).set(k, v),
      dict_set_i_f64: (id, k, v) => getDict(id).set(k, v),
      dict_set_i_i32: (id, k, v) => getDict(id).set(k, v),

      dict_get_s_i64: (id, k) => {
        const key = readStr(k);
        const d = getDict(id);
        if (!d.has(key)) throw new Error(`KeyError: '${key}' not found in dict`);
        return d.get(key);
      },
      dict_get_s_f64: (id, k) => {
        const key = readStr(k);
        const d = getDict(id);
        if (!d.has(key)) throw new Error(`KeyError: '${key}' not found in dict`);
        return d.get(key);
      },
      dict_get_s_i32: (id, k) => {
        const key = readStr(k);
        const d = getDict(id);
        if (!d.has(key)) throw new Error(`KeyError: '${key}' not found in dict`);
        return d.get(key);
      },
      dict_get_i_i64: (id, k) => {
        const d = getDict(id);
        if (!d.has(k)) throw new Error(`KeyError: ${k} not found in dict`);
        return d.get(k);
      },
      dict_get_i_f64: (id, k) => {
        const d = getDict(id);
        if (!d.has(k)) throw new Error(`KeyError: ${k} not found in dict`);
        return d.get(k);
      },
      dict_get_i_i32: (id, k) => {
        const d = getDict(id);
        if (!d.has(k)) throw new Error(`KeyError: ${k} not found in dict`);
        return d.get(k);
      },
      dict_has_s: (id, k) => (getDict(id).has(readStr(k)) ? 1 : 0),
      dict_has_i: (id, k) => (getDict(id).has(k) ? 1 : 0),
      dict_del_s: (id, k) => (getDict(id).delete(readStr(k)) ? 1 : 0),
      dict_del_i: (id, k) => (getDict(id).delete(k) ? 1 : 0),
      dict_len: (id) => BigInt(getDict(id).size),
      dict_keys_s: (id) => writeStrArray(Array.from(getDict(id).keys())),
      dict_keys_i: (id) => writeI64Array(Array.from(getDict(id).keys())),

      json_parse: (ptr) => {
        const obj = JSON.parse(readStr(ptr));
        const map = new Map();
        if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
          for (const [k, v] of Object.entries(obj)) {
            const valStr = typeof v === 'string' ? v : JSON.stringify(v);
            map.set(k, writeStr(valStr));
          }
        }
        dicts.push(map);
        return dicts.length - 1;
      },
      json_stringify: (id, valKind) => {
        const d = getDict(id);
        const out = {};
        for (const [k, v] of d.entries()) {
          const keyStr = String(k);
          if (valKind === 0) out[keyStr] = readStr(v);
          else if (valKind === 1) out[keyStr] = Number.isSafeInteger(Number(v)) ? Number(v) : v.toString();
          else if (valKind === 2) out[keyStr] = v;
          else if (valKind === 3) out[keyStr] = Boolean(v);
          else out[keyStr] = String(v);
        }
        return writeStr(JSON.stringify(out));
      },
      json_get: (ptr, dotPathPtr) => {
        let cur = JSON.parse(readStr(ptr));
        const parts = readStr(dotPathPtr).split('.');
        for (const p of parts) {
          if (cur == null) return writeStr('');
          cur = Array.isArray(cur) ? cur[Number(p)] : cur[p];
        }
        if (cur === undefined || cur === null) return writeStr('');
        return writeStr(typeof cur === 'string' ? cur : JSON.stringify(cur));
      },

      http_get: (urlPtr) => writeStr(syncHttpRequest(readStr(urlPtr), 'GET')),
      http_post: (urlPtr, bodyPtr) => writeStr(syncHttpRequest(readStr(urlPtr), 'POST', readStr(bodyPtr))),
      http_serve: (portBig, handlerNamePtr) => {
        const port = Number(portBig);
        const handlerName = readStr(handlerNamePtr);
        const handlerFn = instance.exports[handlerName];
        if (typeof handlerFn !== 'function') {
          throw new Error(`HTTP handler '${handlerName}' is not exported`);
        }
        serverPromise = new Promise((resolve) => {
          const server = http.createServer((req, res) => {
            try {
              const mPtr = writeStr(req.method || 'GET');
              const rawUrl = req.url || '/';
              const cleanPath = rawUrl.split('?')[0];
              const uPtr = writeStr(cleanPath);
              const bodyPtr = handlerFn(mPtr, uPtr);
              const body = readStr(bodyPtr);

              if (body.startsWith('__BJP_SEND_FILE__:')) {
                const targetFile = body.slice('__BJP_SEND_FILE__:'.length);
                const baseDir = path.resolve(process.cwd());
                const resolvedFile = path.resolve(baseDir, targetFile);
                if (resolvedFile !== baseDir && !resolvedFile.startsWith(baseDir + path.sep)) {
                  res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
                  res.end('403 Forbidden: File path outside working directory');
                  return;
                }
                if (!fs.existsSync(resolvedFile) || !fs.statSync(resolvedFile).isFile()) {
                  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
                  res.end(`404 File Not Found: ${targetFile}`);
                  return;
                }
                const realBase = fs.realpathSync(baseDir);
                const realTarget = fs.realpathSync(resolvedFile);
                if (realTarget !== realBase && !realTarget.startsWith(realBase + path.sep)) {
                  res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
                  res.end('403 Forbidden: Symlink target outside working directory');
                  return;
                }
                const ext = path.extname(realTarget).toLowerCase();
                const mimeMap = {
                  '.html': 'text/html; charset=utf-8',
                  '.css': 'text/css; charset=utf-8',
                  '.js': 'application/javascript; charset=utf-8',
                  '.json': 'application/json; charset=utf-8',
                  '.wasm': 'application/wasm',
                  '.zip': 'application/zip',
                  '.svg': 'image/svg+xml',
                  '.png': 'image/png',
                  '.jpg': 'image/jpeg',
                };
                const headers = { 'Content-Type': mimeMap[ext] ?? 'application/octet-stream' };
                if (ext === '.zip') {
                  headers['Content-Disposition'] = `attachment; filename="${path.basename(realTarget)}"`;
                }
                res.writeHead(200, headers);
                res.end(fs.readFileSync(realTarget));
                return;
              }

              let status = 200;
              let contentType = 'text/plain; charset=utf-8';
              if (cleanPath.endsWith('.css')) contentType = 'text/css; charset=utf-8';
              else if (cleanPath.endsWith('.js')) contentType = 'application/javascript; charset=utf-8';
              else if (cleanPath.endsWith('.svg')) contentType = 'image/svg+xml';
              else if (cleanPath.endsWith('.json') || cleanPath.startsWith('/api/')) {
                contentType = 'application/json; charset=utf-8';
              } else if (/^\s*<(?:!doctype|html)\b/i.test(body)) {
                contentType = 'text/html; charset=utf-8';
              } else if (/^\s*[\[{]/.test(body)) {
                contentType = 'application/json; charset=utf-8';
              }
              if (body.startsWith('404:')) status = 404;

              res.writeHead(status, { 'Content-Type': contentType });
              res.end(body);
            } catch (err) {
              res.writeHead(500, { 'Content-Type': 'text/plain' });
              res.end(err.message);
            }
          });
          server.listen(port, () => {
            console.log(`[bjp-http] Listening on http://localhost:${port}`);
          });
          server.on('close', resolve);
        });
      },

      web_page: (title, nav, body) => writeStr(webUI.page(readStr(title), readStr(nav), readStr(body))),
      web_navbar: (brand, badge, links, ctaL, ctaH) =>
        writeStr(webUI.navbar(readStr(brand), readStr(badge), readStrArray(links), readStr(ctaL), readStr(ctaH))),
      web_hero: (k, t, l, cl, ch, cmd, st, sc) =>
        writeStr(webUI.hero(readStr(k), readStr(t), readStr(l), readStr(cl), readStr(ch), readStr(cmd), readStr(st), readStr(sc))),
      web_specs: (items) => writeStr(webUI.specs(readStrArray(items))),
      web_section: (id, k, h, d, inner, alt) =>
        writeStr(webUI.section(readStr(id), readStr(k), readStr(h), readStr(d), readStr(inner), Boolean(alt))),
      web_cards: (items) => writeStr(webUI.cards(readStrArray(items))),
      web_compare: (py, rs, bjp) => writeStr(webUI.compare(readStr(py), readStr(rs), readStr(bjp))),
      web_code: (t, c) => writeStr(webUI.code_block(readStr(t), readStr(c))),
      web_playground: () => writeStr(webUI.playground()),
      web_benchmarks: (items) => writeStr(webUI.benchmarks(readStrArray(items))),
      web_footer: (b, c, e) => writeStr(webUI.footer(readStr(b), readStr(c), readStr(e))),
      web_html: (tag, cls, inner) => {
        const t = readStr(tag).replace(/[^a-zA-Z0-9-]/g, '');
        const c = readStr(cls).replace(/"/g, '&quot;');
        return writeStr(`<${t}${c ? ` class="${c}"` : ''}>${readStr(inner)}</${t}>`);
      },
    },
  };

  const instantiated = await WebAssembly.instantiate(wasmBytes, imports);
  instance = instantiated.instance;
  memory = instance.exports.memory;

  const t0 = performance.now();
  const exitResult = instance.exports.main();
  const runMs = performance.now() - t0;

  if (serverPromise) {
    await serverPromise;
  }

  return { exitResult, runMs, outputLines };
}
