import { isArrayType, elemType, isDictType, parseDictType } from './checker.js';

const VALTYPE = {
  i32: 0x7f,
  i64: 0x7e,
  f32: 0x7d,
  f64: 0x7c,
  void: 0x40,
};

const OP = {
  unreachable: 0x00,
  nop: 0x01,
  block: 0x02,
  loop: 0x03,
  if: 0x04,
  else: 0x05,
  end: 0x0b,
  br: 0x0c,
  br_if: 0x0d,
  return: 0x0f,
  call: 0x10,
  drop: 0x1a,
  local_get: 0x20,
  local_set: 0x21,
  local_tee: 0x22,
  global_get: 0x23,
  global_set: 0x24,
  i32_load: 0x28,
  i64_load: 0x29,
  f64_load: 0x2b,
  i32_load8_u: 0x2d,
  i32_store: 0x36,
  i64_store: 0x37,
  i32_store8: 0x3a,
  f64_store: 0x39,
  memory_size: 0x3f,
  memory_grow: 0x40,
  i32_const: 0x41,
  i64_const: 0x42,
  f64_const: 0x44,
  i32_eqz: 0x45,
  i32_eq: 0x46,
  i32_ne: 0x47,
  i32_lt_s: 0x48,
  i32_gt_s: 0x4a,
  i32_gt_u: 0x4b,
  i32_le_s: 0x4c,
  i32_ge_s: 0x4e,
  i64_eqz: 0x50,
  i64_eq: 0x51,
  i64_ne: 0x52,
  i64_lt_s: 0x53,
  i64_gt_s: 0x55,
  i64_le_s: 0x57,
  i64_ge_s: 0x59,
  f64_eq: 0x61,
  f64_ne: 0x62,
  f64_lt: 0x63,
  f64_gt: 0x64,
  f64_le: 0x65,
  f64_ge: 0x66,
  i32_add: 0x6a,
  i32_sub: 0x6b,
  i32_mul: 0x6c,
  i32_div_u: 0x6e,
  i32_and: 0x71,
  i64_add: 0x7c,
  i64_sub: 0x7d,
  i64_mul: 0x7e,
  i64_div_s: 0x7f,
  i64_rem_s: 0x81,
  f64_abs: 0x99,
  f64_neg: 0x9a,
  f64_ceil: 0x9b,
  f64_floor: 0x9c,
  f64_sqrt: 0x9f,
  f64_add: 0xa0,
  f64_sub: 0xa1,
  f64_mul: 0xa2,
  f64_div: 0xa3,
  i32_wrap_i64: 0xa7,
  i64_extend_i32_s: 0xac,
  i64_trunc_f64_s: 0xb0,
  f64_convert_i64_s: 0xb9,
};

function encodeU32(val) {
  const bytes = [];
  let v = val >>> 0;
  do {
    let b = v & 0x7f;
    v >>>= 7;
    if (v !== 0) b |= 0x80;
    bytes.push(b);
  } while (v !== 0);
  return bytes;
}

function encodeS32(val) {
  const bytes = [];
  let v = val | 0;
  let more = true;
  while (more) {
    let b = v & 0x7f;
    v >>= 7;
    if ((v === 0 && (b & 0x40) === 0) || (v === -1 && (b & 0x40) !== 0)) more = false;
    else b |= 0x80;
    bytes.push(b);
  }
  return bytes;
}

function encodeS64(val) {
  const bytes = [];
  let v = BigInt(val);
  let more = true;
  while (more) {
    let b = Number(v & 0x7fn);
    v >>= 7n;
    if ((v === 0n && (b & 0x40) === 0) || (v === -1n && (b & 0x40) !== 0)) more = false;
    else b |= 0x80;
    bytes.push(b);
  }
  return bytes;
}

function encodeF64(val) {
  const buf = new ArrayBuffer(8);
  new DataView(buf).setFloat64(0, val, true);
  return Array.from(new Uint8Array(buf));
}

function encodeStr(str) {
  const utf8 = Array.from(new TextEncoder().encode(str));
  return [...encodeU32(utf8.length), ...utf8];
}

function section(id, payload) {
  return [id, ...encodeU32(payload.length), ...payload];
}

export function bjpTypeToWasm(t) {
  if (t === 'int') return VALTYPE.i64;
  if (t === 'float') return VALTYPE.f64;
  if (t === 'void') return VALTYPE.void;
  return VALTYPE.i32; // bool, str, arrays, dicts, structs
}

function emitLoadSlot(code, bjpType, offset = 0) {
  if (bjpType === 'int') code.push(OP.i64_load, 3, ...encodeU32(offset));
  else if (bjpType === 'float') code.push(OP.f64_load, 3, ...encodeU32(offset));
  else code.push(OP.i32_load, 2, ...encodeU32(offset));
}

function emitStoreSlot(code, bjpType, offset = 0) {
  if (bjpType === 'int') code.push(OP.i64_store, 3, ...encodeU32(offset));
  else if (bjpType === 'float') code.push(OP.f64_store, 3, ...encodeU32(offset));
  else code.push(OP.i32_store, 2, ...encodeU32(offset));
}

/**
 * Emits a raw WebAssembly (.wasm) binary for BJP v0.5.0.
 */
export function generateWasm(checked) {
  const { ast, structs, allMethods } = checked;
  const allCompiledFns = [...ast.functions, ...allMethods];

  // 1. Intern string literals into static Data section
  const stringMap = new Map();
  const dataSegments = [];
  let dataCursor = 16;

  function internString(str) {
    if (stringMap.has(str)) return stringMap.get(str);
    const ptr = dataCursor;
    const utf8 = Array.from(new TextEncoder().encode(str));
    const lenBytes = [
      utf8.length & 0xff,
      (utf8.length >> 8) & 0xff,
      (utf8.length >> 16) & 0xff,
      (utf8.length >> 24) & 0xff,
    ];
    const segmentBytes = [...lenBytes, ...utf8];
    dataSegments.push({ offset: ptr, bytes: segmentBytes });
    dataCursor = (dataCursor + segmentBytes.length + 7) & ~7;
    stringMap.set(str, ptr);
    return ptr;
  }

  function scanStrings(node) {
    if (!node || typeof node !== 'object') return;
    if (node.kind === 'StrLit') {
      internString(node.value);
      return;
    }
    for (const val of Object.values(node)) {
      if (Array.isArray(val)) val.forEach(scanStrings);
      else if (val && typeof val === 'object') scanStrings(val);
    }
  }
  scanStrings(ast);
  internString('');
  internString('__BJP_SEND_FILE__:');

  const heapStart = Math.max(1024, (dataCursor + 63) & ~63);

  // 2. Host Imports
  const IMPORTS = [
    { name: 'print_i64', params: [VALTYPE.i64], results: [] },
    { name: 'print_f64', params: [VALTYPE.f64], results: [] },
    { name: 'print_bool', params: [VALTYPE.i32], results: [] },
    { name: 'print_str', params: [VALTYPE.i32], results: [] },
    { name: 'print_ptr', params: [VALTYPE.i32], results: [] },
    { name: 'print_space', params: [], results: [] },
    { name: 'print_nl', params: [], results: [] },
    { name: 'input_str', params: [VALTYPE.i32], results: [VALTYPE.i32] },
    { name: 'clock_ms', params: [], results: [VALTYPE.f64] },
    { name: 'sleep_ms', params: [VALTYPE.i64], results: [] },
    { name: 'str_from_i64', params: [VALTYPE.i64], results: [VALTYPE.i32] },
    { name: 'str_from_f64', params: [VALTYPE.f64], results: [VALTYPE.i32] },
    { name: 'str_from_bool', params: [VALTYPE.i32], results: [VALTYPE.i32] },
    { name: 'str_to_i64', params: [VALTYPE.i32], results: [VALTYPE.i64] },
    { name: 'str_to_f64', params: [VALTYPE.i32], results: [VALTYPE.f64] },
    { name: 'str_to_bool', params: [VALTYPE.i32], results: [VALTYPE.i32] },
    { name: 'str_len', params: [VALTYPE.i32], results: [VALTYPE.i64] },
    { name: 'str_char_at', params: [VALTYPE.i32, VALTYPE.i64], results: [VALTYPE.i32] },
    { name: 'str_substr', params: [VALTYPE.i32, VALTYPE.i64, VALTYPE.i64], results: [VALTYPE.i32] },
    { name: 'str_contains', params: [VALTYPE.i32, VALTYPE.i32], results: [VALTYPE.i32] },
    { name: 'str_starts_with', params: [VALTYPE.i32, VALTYPE.i32], results: [VALTYPE.i32] },
    { name: 'str_ends_with', params: [VALTYPE.i32, VALTYPE.i32], results: [VALTYPE.i32] },
    { name: 'str_split', params: [VALTYPE.i32, VALTYPE.i32], results: [VALTYPE.i32] },
    { name: 'str_trim', params: [VALTYPE.i32], results: [VALTYPE.i32] },
    { name: 'str_upper', params: [VALTYPE.i32], results: [VALTYPE.i32] },
    { name: 'str_lower', params: [VALTYPE.i32], results: [VALTYPE.i32] },
    { name: 'str_replace', params: [VALTYPE.i32, VALTYPE.i32, VALTYPE.i32], results: [VALTYPE.i32] },
    { name: 'math_sin', params: [VALTYPE.f64], results: [VALTYPE.f64] },
    { name: 'math_cos', params: [VALTYPE.f64], results: [VALTYPE.f64] },
    { name: 'math_pow', params: [VALTYPE.f64, VALTYPE.f64], results: [VALTYPE.f64] },
    { name: 'math_round', params: [VALTYPE.f64], results: [VALTYPE.f64] },
    { name: 'rand_int', params: [VALTYPE.i64, VALTYPE.i64], results: [VALTYPE.i64] },
    { name: 'rand_float', params: [], results: [VALTYPE.f64] },
    { name: 'fs_read', params: [VALTYPE.i32], results: [VALTYPE.i32] },
    { name: 'fs_write', params: [VALTYPE.i32, VALTYPE.i32], results: [VALTYPE.i32] },
    { name: 'fs_append', params: [VALTYPE.i32, VALTYPE.i32], results: [VALTYPE.i32] },
    { name: 'fs_exists', params: [VALTYPE.i32], results: [VALTYPE.i32] },
    { name: 'sys_args', params: [], results: [VALTYPE.i32] },
    { name: 'dict_new', params: [], results: [VALTYPE.i32] },
    { name: 'dict_set_s_i64', params: [VALTYPE.i32, VALTYPE.i32, VALTYPE.i64], results: [] },
    { name: 'dict_set_s_f64', params: [VALTYPE.i32, VALTYPE.i32, VALTYPE.f64], results: [] },
    { name: 'dict_set_s_i32', params: [VALTYPE.i32, VALTYPE.i32, VALTYPE.i32], results: [] },
    { name: 'dict_set_i_i64', params: [VALTYPE.i32, VALTYPE.i64, VALTYPE.i64], results: [] },
    { name: 'dict_set_i_f64', params: [VALTYPE.i32, VALTYPE.i64, VALTYPE.f64], results: [] },
    { name: 'dict_set_i_i32', params: [VALTYPE.i32, VALTYPE.i64, VALTYPE.i32], results: [] },
    { name: 'dict_get_s_i64', params: [VALTYPE.i32, VALTYPE.i32], results: [VALTYPE.i64] },
    { name: 'dict_get_s_f64', params: [VALTYPE.i32, VALTYPE.i32], results: [VALTYPE.f64] },
    { name: 'dict_get_s_i32', params: [VALTYPE.i32, VALTYPE.i32], results: [VALTYPE.i32] },
    { name: 'dict_get_i_i64', params: [VALTYPE.i32, VALTYPE.i64], results: [VALTYPE.i64] },
    { name: 'dict_get_i_f64', params: [VALTYPE.i32, VALTYPE.i64], results: [VALTYPE.f64] },
    { name: 'dict_get_i_i32', params: [VALTYPE.i32, VALTYPE.i64], results: [VALTYPE.i32] },
    { name: 'dict_has_s', params: [VALTYPE.i32, VALTYPE.i32], results: [VALTYPE.i32] },
    { name: 'dict_has_i', params: [VALTYPE.i32, VALTYPE.i64], results: [VALTYPE.i32] },
    { name: 'dict_del_s', params: [VALTYPE.i32, VALTYPE.i32], results: [VALTYPE.i32] },
    { name: 'dict_del_i', params: [VALTYPE.i32, VALTYPE.i64], results: [VALTYPE.i32] },
    { name: 'dict_len', params: [VALTYPE.i32], results: [VALTYPE.i64] },
    { name: 'dict_keys_s', params: [VALTYPE.i32], results: [VALTYPE.i32] },
    { name: 'dict_keys_i', params: [VALTYPE.i32], results: [VALTYPE.i32] },
    { name: 'json_parse', params: [VALTYPE.i32], results: [VALTYPE.i32] },
    { name: 'json_stringify', params: [VALTYPE.i32, VALTYPE.i32], results: [VALTYPE.i32] },
    { name: 'json_get', params: [VALTYPE.i32, VALTYPE.i32], results: [VALTYPE.i32] },
    { name: 'http_get', params: [VALTYPE.i32], results: [VALTYPE.i32] },
    { name: 'http_post', params: [VALTYPE.i32, VALTYPE.i32], results: [VALTYPE.i32] },
    { name: 'http_serve', params: [VALTYPE.i64, VALTYPE.i32], results: [] },
    { name: 'web_page', params: [VALTYPE.i32, VALTYPE.i32, VALTYPE.i32], results: [VALTYPE.i32] },
    { name: 'web_navbar', params: [VALTYPE.i32, VALTYPE.i32, VALTYPE.i32, VALTYPE.i32, VALTYPE.i32], results: [VALTYPE.i32] },
    { name: 'web_hero', params: [VALTYPE.i32, VALTYPE.i32, VALTYPE.i32, VALTYPE.i32, VALTYPE.i32, VALTYPE.i32, VALTYPE.i32, VALTYPE.i32], results: [VALTYPE.i32] },
    { name: 'web_specs', params: [VALTYPE.i32], results: [VALTYPE.i32] },
    { name: 'web_section', params: [VALTYPE.i32, VALTYPE.i32, VALTYPE.i32, VALTYPE.i32, VALTYPE.i32, VALTYPE.i32], results: [VALTYPE.i32] },
    { name: 'web_cards', params: [VALTYPE.i32], results: [VALTYPE.i32] },
    { name: 'web_compare', params: [VALTYPE.i32, VALTYPE.i32, VALTYPE.i32], results: [VALTYPE.i32] },
    { name: 'web_code', params: [VALTYPE.i32, VALTYPE.i32], results: [VALTYPE.i32] },
    { name: 'web_playground', params: [], results: [VALTYPE.i32] },
    { name: 'web_benchmarks', params: [VALTYPE.i32], results: [VALTYPE.i32] },
    { name: 'web_footer', params: [VALTYPE.i32, VALTYPE.i32, VALTYPE.i32], results: [VALTYPE.i32] },
    { name: 'web_html', params: [VALTYPE.i32, VALTYPE.i32, VALTYPE.i32], results: [VALTYPE.i32] },
  ];
  const importIndex = new Map(IMPORTS.map((imp, idx) => [imp.name, idx]));

  // 3. Internal Wasm Helpers
  const H_ALLOC = IMPORTS.length;          // (bytes: i32) -> i32
  const H_ALLOC_STR = IMPORTS.length + 1;  // (len: i32) -> i32
  const H_VEC_NEW = IMPORTS.length + 2;    // (len: i64) -> i32 header
  const H_VEC_ELEM = IMPORTS.length + 3;   // (header: i32, idx: i64) -> i32 addr
  const H_VEC_PUSH = IMPORTS.length + 4;   // (header: i32) -> i32 new slot addr
  const H_VEC_POP = IMPORTS.length + 5;    // (header: i32) -> i32 popped slot addr
  const H_STR_EQ = IMPORTS.length + 6;     // (a: i32, b: i32) -> i32
  const H_STR_CAT = IMPORTS.length + 7;    // (a: i32, b: i32) -> i32
  const HELPER_COUNT = 8;

  const userFnStart = IMPORTS.length + HELPER_COUNT;
  const userFnIndex = new Map();
  allCompiledFns.forEach((fn, i) => userFnIndex.set(fn.compiledName, userFnStart + i));

  // 4. Type Section Deduplication
  const typeList = [];
  const typeKeyMap = new Map();
  function internType(params, results) {
    const key = `${params.join(',')}=>${results.join(',')}`;
    if (typeKeyMap.has(key)) return typeKeyMap.get(key);
    const id = typeList.length;
    typeList.push({ params, results });
    typeKeyMap.set(key, id);
    return id;
  }

  const importTypeIds = IMPORTS.map((imp) => internType(imp.params, imp.results));
  const helperTypeIds = [
    internType([VALTYPE.i32], [VALTYPE.i32]),                 // $__alloc
    internType([VALTYPE.i32], [VALTYPE.i32]),                 // $__alloc_str
    internType([VALTYPE.i64], [VALTYPE.i32]),                 // $__vec_new
    internType([VALTYPE.i32, VALTYPE.i64], [VALTYPE.i32]),    // $__vec_elem
    internType([VALTYPE.i32], [VALTYPE.i32]),                 // $__vec_push
    internType([VALTYPE.i32], [VALTYPE.i32]),                 // $__vec_pop
    internType([VALTYPE.i32, VALTYPE.i32], [VALTYPE.i32]),    // $__str_eq
    internType([VALTYPE.i32, VALTYPE.i32], [VALTYPE.i32]),    // $__str_cat
  ];
  const userTypeIds = allCompiledFns.map((fn) => {
    const p = fn.params.map((param) => bjpTypeToWasm(param.type));
    const r = fn.returnType === 'void' ? [] : [bjpTypeToWasm(fn.returnType)];
    return internType(p, r);
  });

  // 5. Internal Helper Implementations
  function buildAlloc() {
    // param 0: size (i32)
    // locals: 1: ptr, 2: alignedSize, 3: newPtr, 4: curBytes, 5: pages
    const code = [];
    // alignedSize = (size + 7) & ~7 (if size == 0, still 8)
    code.push(
      OP.local_get, 0, OP.i32_const, ...encodeS32(7), OP.i32_add,
      OP.i32_const, ...encodeS32(-8), OP.i32_and, OP.local_set, 2
    );
    code.push(OP.local_get, 2, OP.i32_eqz, OP.if, VALTYPE.void, OP.i32_const, 8, OP.local_set, 2, OP.end);
    code.push(OP.global_get, 0, OP.local_set, 1);
    code.push(OP.local_get, 1, OP.local_get, 2, OP.i32_add, OP.local_set, 3);
    code.push(OP.memory_size, 0, OP.i32_const, ...encodeS32(65536), OP.i32_mul, OP.local_set, 4);

    // if newPtr > curBytes (unsigned): grow
    code.push(OP.local_get, 3, OP.local_get, 4, OP.i32_gt_u);
    code.push(OP.if, VALTYPE.void);
    code.push(
      OP.local_get, 3, OP.local_get, 4, OP.i32_sub,
      OP.i32_const, ...encodeS32(65535), OP.i32_add,
      OP.i32_const, ...encodeS32(65536), OP.i32_div_u,
      OP.local_set, 5,
      OP.local_get, 5, OP.memory_grow, 0,
      OP.i32_const, ...encodeS32(-1), OP.i32_eq,
      OP.if, VALTYPE.void, OP.unreachable, OP.end
    );
    code.push(OP.end);

    code.push(OP.local_get, 3, OP.global_set, 0);
    code.push(OP.local_get, 1, OP.end);
    const locals = [...encodeU32(1), ...encodeU32(5), VALTYPE.i32];
    return [...encodeU32(locals.length + code.length), ...locals, ...code];
  }

  function buildAllocStr() {
    // param 0: byteLen (i32) -> local 1: ptr (i32)
    const code = [];
    code.push(
      OP.local_get, 0, OP.i32_const, ...encodeS32(4), OP.i32_add,
      OP.call, ...encodeU32(H_ALLOC),
      OP.local_tee, 1,
      OP.local_get, 0,
      OP.i32_store, 2, 0,
      OP.local_get, 1, OP.end
    );
    const locals = [...encodeU32(1), ...encodeU32(1), VALTYPE.i32];
    return [...encodeU32(locals.length + code.length), ...locals, ...code];
  }

  function buildVecNew() {
    // param 0: initLen (i64)
    // locals: 1: len32, 2: cap, 3: header, 4: data (i32)
    const code = [];
    code.push(OP.local_get, 0, OP.i64_const, ...encodeS64(0), OP.i64_lt_s);
    code.push(OP.if, VALTYPE.void, OP.unreachable, OP.end);
    code.push(OP.local_get, 0, OP.i32_wrap_i64, OP.local_tee, 1);
    code.push(OP.i32_const, ...encodeS32(4), OP.i32_lt_s);
    code.push(
      OP.if, VALTYPE.void,
      OP.i32_const, ...encodeS32(4), OP.local_set, 2,
      OP.else,
      OP.local_get, 1, OP.local_set, 2,
      OP.end
    );
    // header = $__alloc(16)
    code.push(OP.i32_const, ...encodeS32(16), OP.call, ...encodeU32(H_ALLOC), OP.local_set, 3);
    // data = $__alloc(cap * 8)
    code.push(
      OP.local_get, 2, OP.i32_const, ...encodeS32(8), OP.i32_mul,
      OP.call, ...encodeU32(H_ALLOC), OP.local_set, 4
    );
    // header[0] = data, header[4] = len32, header[8] = cap
    code.push(OP.local_get, 3, OP.local_get, 4, OP.i32_store, 2, 0);
    code.push(OP.local_get, 3, OP.local_get, 1, OP.i32_store, 2, 4);
    code.push(OP.local_get, 3, OP.local_get, 2, OP.i32_store, 2, 8);
    code.push(OP.local_get, 3, OP.end);
    const locals = [...encodeU32(1), ...encodeU32(4), VALTYPE.i32];
    return [...encodeU32(locals.length + code.length), ...locals, ...code];
  }

  function buildVecElem() {
    // param 0: header (i32), param 1: idx (i64)
    // local 2: len (i64)
    const code = [];
    code.push(OP.local_get, 1, OP.i64_const, ...encodeS64(0), OP.i64_lt_s);
    code.push(OP.if, VALTYPE.void, OP.unreachable, OP.end);
    code.push(OP.local_get, 0, OP.i32_load, 2, 4, OP.i64_extend_i32_s, OP.local_set, 2);
    code.push(OP.local_get, 1, OP.local_get, 2, OP.i64_ge_s);
    code.push(OP.if, VALTYPE.void, OP.unreachable, OP.end);
    code.push(
      OP.local_get, 0, OP.i32_load, 2, 0,
      OP.local_get, 1, OP.i32_wrap_i64, OP.i32_const, ...encodeS32(8), OP.i32_mul,
      OP.i32_add, OP.end
    );
    const locals = [...encodeU32(1), ...encodeU32(1), VALTYPE.i64];
    return [...encodeU32(locals.length + code.length), ...locals, ...code];
  }

  function buildVecPush() {
    // param 0: header (i32) -> returns slot addr (i32) and increments len
    // locals: 1: len, 2: cap, 3: newCap, 4: oldData, 5: newData, 6: i
    const code = [];
    code.push(OP.local_get, 0, OP.i32_load, 2, 4, OP.local_set, 1);
    code.push(OP.local_get, 0, OP.i32_load, 2, 8, OP.local_set, 2);

    // if len >= cap: grow
    code.push(OP.local_get, 1, OP.local_get, 2, OP.i32_ge_s);
    code.push(OP.if, VALTYPE.void);
    code.push(
      OP.local_get, 2, OP.i32_const, ...encodeS32(0), OP.i32_eq,
      OP.if, VALTYPE.i32,
      OP.i32_const, ...encodeS32(4),
      OP.else,
      OP.local_get, 2, OP.i32_const, ...encodeS32(2), OP.i32_mul,
      OP.end,
      OP.local_set, 3
    );
    code.push(OP.local_get, 0, OP.i32_load, 2, 0, OP.local_set, 4);
    code.push(OP.local_get, 3, OP.i32_const, ...encodeS32(8), OP.i32_mul, OP.call, ...encodeU32(H_ALLOC), OP.local_set, 5);

    // copy len slots (8 bytes each)
    code.push(OP.i32_const, 0, OP.local_set, 6);
    code.push(OP.block, VALTYPE.void, OP.loop, VALTYPE.void);
    code.push(OP.local_get, 6, OP.local_get, 1, OP.i32_ge_s, OP.br_if, 1);
    code.push(
      OP.local_get, 5, OP.local_get, 6, OP.i32_const, 8, OP.i32_mul, OP.i32_add,
      OP.local_get, 4, OP.local_get, 6, OP.i32_const, 8, OP.i32_mul, OP.i32_add,
      OP.i64_load, 3, 0,
      OP.i64_store, 3, 0
    );
    code.push(OP.local_get, 6, OP.i32_const, 1, OP.i32_add, OP.local_set, 6, OP.br, 0);
    code.push(OP.end, OP.end);

    code.push(OP.local_get, 0, OP.local_get, 5, OP.i32_store, 2, 0);
    code.push(OP.local_get, 0, OP.local_get, 3, OP.i32_store, 2, 8);
    code.push(OP.end);

    // header[4] = len + 1
    code.push(OP.local_get, 0, OP.local_get, 1, OP.i32_const, 1, OP.i32_add, OP.i32_store, 2, 4);
    // return header[0] + len * 8
    code.push(
      OP.local_get, 0, OP.i32_load, 2, 0,
      OP.local_get, 1, OP.i32_const, 8, OP.i32_mul,
      OP.i32_add, OP.end
    );

    const locals = [...encodeU32(1), ...encodeU32(6), VALTYPE.i32];
    return [...encodeU32(locals.length + code.length), ...locals, ...code];
  }

  function buildVecPop() {
    // param 0: header (i32) -> local 1: newLen (i32)
    const code = [];
    code.push(OP.local_get, 0, OP.i32_load, 2, 4, OP.local_tee, 1);
    code.push(OP.i32_const, 0, OP.i32_le_s);
    code.push(OP.if, VALTYPE.void, OP.unreachable, OP.end);
    code.push(OP.local_get, 1, OP.i32_const, 1, OP.i32_sub, OP.local_set, 1);
    code.push(OP.local_get, 0, OP.local_get, 1, OP.i32_store, 2, 4);
    code.push(
      OP.local_get, 0, OP.i32_load, 2, 0,
      OP.local_get, 1, OP.i32_const, 8, OP.i32_mul,
      OP.i32_add, OP.end
    );
    const locals = [...encodeU32(1), ...encodeU32(1), VALTYPE.i32];
    return [...encodeU32(locals.length + code.length), ...locals, ...code];
  }

  function buildStrEq() {
    // param 0: a (i32), param 1: b (i32) -> i32
    const code = [];
    code.push(OP.local_get, 0, OP.local_get, 1, OP.i32_eq);
    code.push(OP.if, VALTYPE.void, OP.i32_const, 1, OP.return, OP.end);
    code.push(OP.local_get, 0, OP.i32_load, 2, 0, OP.local_set, 2);
    code.push(OP.local_get, 1, OP.i32_load, 2, 0, OP.local_set, 3);
    code.push(OP.local_get, 2, OP.local_get, 3, OP.i32_ne);
    code.push(OP.if, VALTYPE.void, OP.i32_const, 0, OP.return, OP.end);
    code.push(OP.i32_const, 0, OP.local_set, 4);
    code.push(OP.block, VALTYPE.void, OP.loop, VALTYPE.void);
    code.push(OP.local_get, 4, OP.local_get, 2, OP.i32_ge_s, OP.br_if, 1);
    code.push(
      OP.local_get, 0, OP.local_get, 4, OP.i32_add, OP.i32_load8_u, 0, 4,
      OP.local_get, 1, OP.local_get, 4, OP.i32_add, OP.i32_load8_u, 0, 4,
      OP.i32_ne,
      OP.if, VALTYPE.void, OP.i32_const, 0, OP.return, OP.end
    );
    code.push(OP.local_get, 4, OP.i32_const, 1, OP.i32_add, OP.local_set, 4, OP.br, 0);
    code.push(OP.end, OP.end);
    code.push(OP.i32_const, 1, OP.end);
    const locals = [...encodeU32(1), ...encodeU32(3), VALTYPE.i32];
    return [...encodeU32(locals.length + code.length), ...locals, ...code];
  }

  function buildStrCat() {
    // param 0: a, param 1: b -> locals: 2: lenA, 3: lenB, 4: out, 5: i
    const code = [];
    code.push(OP.local_get, 0, OP.i32_load, 2, 0, OP.local_set, 2);
    code.push(OP.local_get, 1, OP.i32_load, 2, 0, OP.local_set, 3);
    code.push(OP.local_get, 2, OP.local_get, 3, OP.i32_add, OP.call, ...encodeU32(H_ALLOC_STR), OP.local_set, 4);

    // Copy A bytes
    code.push(OP.i32_const, 0, OP.local_set, 5);
    code.push(OP.block, VALTYPE.void, OP.loop, VALTYPE.void);
    code.push(OP.local_get, 5, OP.local_get, 2, OP.i32_ge_s, OP.br_if, 1);
    code.push(
      OP.local_get, 4, OP.local_get, 5, OP.i32_add,
      OP.local_get, 0, OP.local_get, 5, OP.i32_add, OP.i32_load8_u, 0, 4,
      OP.i32_store8, 0, 4
    );
    code.push(OP.local_get, 5, OP.i32_const, 1, OP.i32_add, OP.local_set, 5, OP.br, 0);
    code.push(OP.end, OP.end);

    // Copy B bytes
    code.push(OP.i32_const, 0, OP.local_set, 5);
    code.push(OP.block, VALTYPE.void, OP.loop, VALTYPE.void);
    code.push(OP.local_get, 5, OP.local_get, 3, OP.i32_ge_s, OP.br_if, 1);
    code.push(
      OP.local_get, 4, OP.local_get, 2, OP.i32_add, OP.local_get, 5, OP.i32_add,
      OP.local_get, 1, OP.local_get, 5, OP.i32_add, OP.i32_load8_u, 0, 4,
      OP.i32_store8, 0, 4
    );
    code.push(OP.local_get, 5, OP.i32_const, 1, OP.i32_add, OP.local_set, 5, OP.br, 0);
    code.push(OP.end, OP.end);

    code.push(OP.local_get, 4, OP.end);
    const locals = [...encodeU32(1), ...encodeU32(4), VALTYPE.i32];
    return [...encodeU32(locals.length + code.length), ...locals, ...code];
  }

  // 6. Compile User & Struct Method Functions
  function compileFunction(fn) {
    const scopes = [new Map()];
    const localMeta = [];

    function allocLocal(wasmType) {
      const slot = localMeta.length;
      localMeta.push(wasmType);
      return fn.params.length + slot;
    }

    fn.params.forEach((p, idx) => {
      scopes[0].set(p.name, { idx, bjpType: p.type, wasmType: bjpTypeToWasm(p.type) });
    });

    const pushScope = () => scopes.push(new Map());
    const popScope = () => scopes.pop();
    const lookupVar = (name) => {
      for (let i = scopes.length - 1; i >= 0; i--) {
        if (scopes[i].has(name)) return scopes[i].get(name);
      }
      throw new Error(`Codegen error: missing var '${name}'`);
    };

    const code = [];
    const controlStack = [];

    function findDepth(kind) {
      let depth = 0;
      for (let i = controlStack.length - 1; i >= 0; i--) {
        if (controlStack[i] === kind) return depth;
        depth++;
      }
      throw new Error(`Codegen error: missing control target ${kind}`);
    }

    function emitBlock(stmts) {
      pushScope();
      for (const s of stmts) emitStmt(s);
      popScope();
    }

    function emitCompoundOp(op, type) {
      const isFloat = type === 'float';
      if (op === '+=') code.push(isFloat ? OP.f64_add : OP.i64_add);
      else if (op === '-=') code.push(isFloat ? OP.f64_sub : OP.i64_sub);
      else if (op === '*=') code.push(isFloat ? OP.f64_mul : OP.i64_mul);
      else if (op === '/=') code.push(isFloat ? OP.f64_div : OP.i64_div_s);
    }

    function emitDictSet(dictExpr, keyExpr, valExpr, keyType, valType) {
      emitExpr(dictExpr);
      emitExpr(keyExpr);
      emitExpr(valExpr);
      const kTag = keyType === 'str' ? 's' : 'i';
      const vTag = valType === 'int' ? 'i64' : valType === 'float' ? 'f64' : 'i32';
      code.push(OP.call, ...encodeU32(importIndex.get(`dict_set_${kTag}_${vTag}`)));
    }

    function emitDictGet(dictExpr, keyExpr, keyType, valType) {
      emitExpr(dictExpr);
      emitExpr(keyExpr);
      const kTag = keyType === 'str' ? 's' : 'i';
      const vTag = valType === 'int' ? 'i64' : valType === 'float' ? 'f64' : 'i32';
      code.push(OP.call, ...encodeU32(importIndex.get(`dict_get_${kTag}_${vTag}`)));
    }

    function emitStmt(stmt) {
      switch (stmt.kind) {
        case 'LetStmt': {
          const wt = bjpTypeToWasm(stmt.resolvedType);
          const idx = allocLocal(wt);
          scopes[scopes.length - 1].set(stmt.name, { idx, bjpType: stmt.resolvedType, wasmType: wt });
          emitExpr(stmt.init);
          code.push(OP.local_set, ...encodeU32(idx));
          break;
        }

        case 'AssignStmt': {
          const sym = lookupVar(stmt.name);
          if (stmt.op === '=') {
            emitExpr(stmt.value);
            code.push(OP.local_set, ...encodeU32(sym.idx));
          } else {
            code.push(OP.local_get, ...encodeU32(sym.idx));
            emitExpr(stmt.value);
            emitCompoundOp(stmt.op, sym.bjpType);
            code.push(OP.local_set, ...encodeU32(sym.idx));
          }
          break;
        }

        case 'IndexAssignStmt': {
          if (stmt.targetKind === 'dict') {
            emitDictSet(stmt.target, stmt.index, stmt.value, stmt.keyType, stmt.resolvedType);
            break;
          }
          const elemPtr = allocLocal(VALTYPE.i32);
          emitExpr(stmt.target);
          emitExpr(stmt.index);
          code.push(OP.call, ...encodeU32(H_VEC_ELEM));
          code.push(OP.local_set, ...encodeU32(elemPtr));

          if (stmt.op === '=') {
            code.push(OP.local_get, ...encodeU32(elemPtr));
            emitExpr(stmt.value);
            emitStoreSlot(code, stmt.resolvedType, 0);
          } else {
            code.push(OP.local_get, ...encodeU32(elemPtr));
            code.push(OP.local_get, ...encodeU32(elemPtr));
            emitLoadSlot(code, stmt.resolvedType, 0);
            emitExpr(stmt.value);
            emitCompoundOp(stmt.op, stmt.resolvedType);
            emitStoreSlot(code, stmt.resolvedType, 0);
          }
          break;
        }

        case 'MemberAssignStmt': {
          const objPtr = allocLocal(VALTYPE.i32);
          emitExpr(stmt.object);
          code.push(OP.local_set, ...encodeU32(objPtr));
          const offset = stmt.fieldIndex * 8;
          if (stmt.op === '=') {
            code.push(OP.local_get, ...encodeU32(objPtr));
            emitExpr(stmt.value);
            emitStoreSlot(code, stmt.resolvedType, offset);
          } else {
            code.push(OP.local_get, ...encodeU32(objPtr));
            code.push(OP.local_get, ...encodeU32(objPtr));
            emitLoadSlot(code, stmt.resolvedType, offset);
            emitExpr(stmt.value);
            emitCompoundOp(stmt.op, stmt.resolvedType);
            emitStoreSlot(code, stmt.resolvedType, offset);
          }
          break;
        }

        case 'IfStmt': {
          emitExpr(stmt.cond);
          code.push(OP.if, VALTYPE.void);
          controlStack.push('if');
          emitBlock(stmt.thenBody);
          let openIfs = 1;
          for (const elif of stmt.elifs) {
            code.push(OP.else);
            emitExpr(elif.cond);
            code.push(OP.if, VALTYPE.void);
            controlStack.push('if');
            openIfs++;
            emitBlock(elif.body);
          }
          if (stmt.elseBody) {
            code.push(OP.else);
            emitBlock(stmt.elseBody);
          }
          for (let k = 0; k < openIfs; k++) {
            code.push(OP.end);
            controlStack.pop();
          }
          break;
        }

        case 'WhileStmt': {
          code.push(OP.block, VALTYPE.void);
          controlStack.push('break_target');
          code.push(OP.loop, VALTYPE.void);
          controlStack.push('continue_target');

          emitExpr(stmt.cond);
          code.push(OP.i32_eqz, OP.br_if, ...encodeU32(1));
          emitBlock(stmt.body);
          code.push(OP.br, ...encodeU32(0));

          code.push(OP.end);
          controlStack.pop();
          code.push(OP.end);
          controlStack.pop();
          break;
        }

        case 'ForRangeStmt': {
          const iterIdx = allocLocal(VALTYPE.i64);
          const endIdx = allocLocal(VALTYPE.i64);
          emitExpr(stmt.start);
          code.push(OP.local_set, ...encodeU32(iterIdx));
          emitExpr(stmt.end);
          code.push(OP.local_set, ...encodeU32(endIdx));

          pushScope();
          scopes[scopes.length - 1].set(stmt.varName, { idx: iterIdx, bjpType: 'int', wasmType: VALTYPE.i64 });

          code.push(OP.block, VALTYPE.void);
          controlStack.push('break_target');
          code.push(OP.loop, VALTYPE.void);
          controlStack.push('loop_top');

          code.push(OP.local_get, ...encodeU32(iterIdx), OP.local_get, ...encodeU32(endIdx));
          code.push(stmt.inclusive ? OP.i64_gt_s : OP.i64_ge_s);
          code.push(OP.br_if, ...encodeU32(1));

          code.push(OP.block, VALTYPE.void);
          controlStack.push('continue_target');
          for (const s of stmt.body) emitStmt(s);
          code.push(OP.end);
          controlStack.pop();

          code.push(
            OP.local_get, ...encodeU32(iterIdx),
            OP.i64_const, ...encodeS64(1), OP.i64_add,
            OP.local_set, ...encodeU32(iterIdx)
          );
          code.push(OP.br, ...encodeU32(0));

          code.push(OP.end);
          controlStack.pop();
          code.push(OP.end);
          controlStack.pop();
          popScope();
          break;
        }

        case 'ForEachStmt': {
          const colLocal = allocLocal(VALTYPE.i32);
          const idxLocal = allocLocal(VALTYPE.i64);
          const lenLocal = allocLocal(VALTYPE.i64);
          const itemWasm = bjpTypeToWasm(stmt.itemType);
          const itemLocal = allocLocal(itemWasm);

          emitExpr(stmt.collection);
          code.push(OP.local_tee, ...encodeU32(colLocal));
          if (stmt.iterKind === 'str') {
            code.push(OP.call, ...encodeU32(importIndex.get('str_len')));
          } else {
            code.push(OP.i32_load, 2, 4, OP.i64_extend_i32_s);
          }
          code.push(OP.local_set, ...encodeU32(lenLocal));
          code.push(OP.i64_const, ...encodeS64(0), OP.local_set, ...encodeU32(idxLocal));

          pushScope();
          scopes[scopes.length - 1].set(stmt.varName, { idx: itemLocal, bjpType: stmt.itemType, wasmType: itemWasm });

          code.push(OP.block, VALTYPE.void);
          controlStack.push('break_target');
          code.push(OP.loop, VALTYPE.void);
          controlStack.push('loop_top');

          code.push(OP.local_get, ...encodeU32(idxLocal), OP.local_get, ...encodeU32(lenLocal), OP.i64_ge_s, OP.br_if, ...encodeU32(1));

          // Load current item into itemLocal
          code.push(OP.local_get, ...encodeU32(colLocal), OP.local_get, ...encodeU32(idxLocal));
          if (stmt.iterKind === 'str') {
            code.push(OP.call, ...encodeU32(importIndex.get('str_char_at')));
          } else {
            code.push(OP.call, ...encodeU32(H_VEC_ELEM));
            emitLoadSlot(code, stmt.itemType, 0);
          }
          code.push(OP.local_set, ...encodeU32(itemLocal));

          code.push(OP.block, VALTYPE.void);
          controlStack.push('continue_target');
          for (const s of stmt.body) emitStmt(s);
          code.push(OP.end);
          controlStack.pop();

          code.push(
            OP.local_get, ...encodeU32(idxLocal),
            OP.i64_const, ...encodeS64(1), OP.i64_add,
            OP.local_set, ...encodeU32(idxLocal)
          );
          code.push(OP.br, ...encodeU32(0));

          code.push(OP.end);
          controlStack.pop();
          code.push(OP.end);
          controlStack.pop();
          popScope();
          break;
        }

        case 'BreakStmt':
          code.push(OP.br, ...encodeU32(findDepth('break_target')));
          break;

        case 'ContinueStmt':
          code.push(OP.br, ...encodeU32(findDepth('continue_target')));
          break;

        case 'ReturnStmt':
          if (stmt.value !== null) emitExpr(stmt.value);
          code.push(OP.return);
          break;

        case 'ExprStmt':
          emitExpr(stmt.expr);
          if (stmt.expr.resolvedType !== 'void') code.push(OP.drop);
          break;
      }
    }

    function emitExpr(expr) {
      switch (expr.kind) {
        case 'IntLit':
          code.push(OP.i64_const, ...encodeS64(expr.value));
          break;
        case 'FloatLit':
          code.push(OP.f64_const, ...encodeF64(expr.value));
          break;
        case 'BoolLit':
          code.push(OP.i32_const, ...encodeS32(expr.value ? 1 : 0));
          break;
        case 'StrLit':
          code.push(OP.i32_const, ...encodeS32(stringMap.get(expr.value)));
          break;
        case 'Ident': {
          const sym = lookupVar(expr.name);
          code.push(OP.local_get, ...encodeU32(sym.idx));
          break;
        }
        case 'ArrayLit': {
          const hdr = allocLocal(VALTYPE.i32);
          const dataPtr = allocLocal(VALTYPE.i32);
          const elemT = elemType(expr.resolvedType);
          code.push(OP.i64_const, ...encodeS64(expr.elements.length), OP.call, ...encodeU32(H_VEC_NEW));
          code.push(OP.local_tee, ...encodeU32(hdr));
          code.push(OP.i32_load, 2, 0, OP.local_set, ...encodeU32(dataPtr));

          expr.elements.forEach((el, idx) => {
            code.push(OP.local_get, ...encodeU32(dataPtr));
            emitExpr(el);
            emitStoreSlot(code, elemT, idx * 8);
          });
          code.push(OP.local_get, ...encodeU32(hdr));
          break;
        }
        case 'DictLit': {
          const dLocal = allocLocal(VALTYPE.i32);
          code.push(OP.call, ...encodeU32(importIndex.get('dict_new')), OP.local_set, ...encodeU32(dLocal));
          if (expr.entries.length > 0) {
            const { keyType, valType } = parseDictType(expr.resolvedType);
            const kTag = keyType === 'str' ? 's' : 'i';
            const vTag = valType === 'int' ? 'i64' : valType === 'float' ? 'f64' : 'i32';
            const setImport = importIndex.get(`dict_set_${kTag}_${vTag}`);
            for (const entry of expr.entries) {
              code.push(OP.local_get, ...encodeU32(dLocal));
              emitExpr(entry.key);
              emitExpr(entry.value);
              code.push(OP.call, ...encodeU32(setImport));
            }
          }
          code.push(OP.local_get, ...encodeU32(dLocal));
          break;
        }
        case 'IndexExpr': {
          if (expr.targetKind === 'str') {
            emitExpr(expr.target);
            emitExpr(expr.index);
            code.push(OP.call, ...encodeU32(importIndex.get('str_char_at')));
            break;
          }
          if (expr.targetKind === 'dict') {
            emitDictGet(expr.target, expr.index, expr.keyType, expr.resolvedType);
            break;
          }
          emitExpr(expr.target);
          emitExpr(expr.index);
          code.push(OP.call, ...encodeU32(H_VEC_ELEM));
          emitLoadSlot(code, expr.resolvedType, 0);
          break;
        }
        case 'MemberExpr': {
          emitExpr(expr.object);
          emitLoadSlot(code, expr.resolvedType, expr.fieldIndex * 8);
          break;
        }
        case 'MethodCallExpr': {
          emitMethodCall(expr);
          break;
        }
        case 'UnaryExpr': {
          if (expr.op === '-') {
            if (expr.resolvedType === 'float') {
              emitExpr(expr.operand);
              code.push(OP.f64_neg);
            } else {
              code.push(OP.i64_const, ...encodeS64(0));
              emitExpr(expr.operand);
              code.push(OP.i64_sub);
            }
          } else if (expr.op === 'not') {
            emitExpr(expr.operand);
            code.push(OP.i32_eqz);
          }
          break;
        }
        case 'BinaryExpr': {
          if (expr.op === 'and') {
            emitExpr(expr.left);
            code.push(OP.if, VALTYPE.i32);
            controlStack.push('if');
            emitExpr(expr.right);
            code.push(OP.else, OP.i32_const, 0, OP.end);
            controlStack.pop();
            break;
          }
          if (expr.op === 'or') {
            emitExpr(expr.left);
            code.push(OP.if, VALTYPE.i32);
            controlStack.push('if');
            code.push(OP.i32_const, 1, OP.else);
            emitExpr(expr.right);
            code.push(OP.end);
            controlStack.pop();
            break;
          }

          emitExpr(expr.left);
          emitExpr(expr.right);
          const lt = expr.left.resolvedType;

          if (lt === 'str') {
            if (expr.op === '+') {
              code.push(OP.call, ...encodeU32(H_STR_CAT));
            } else {
              code.push(OP.call, ...encodeU32(H_STR_EQ));
              if (expr.op === '!=') code.push(OP.i32_eqz);
            }
            break;
          }
          if (lt === 'bool' || isArrayType(lt) || isDictType(lt) || structs.has(lt)) {
            code.push(expr.op === '==' ? OP.i32_eq : OP.i32_ne);
            break;
          }
          if (lt === 'float') {
            const floatOps = {
              '+': OP.f64_add, '-': OP.f64_sub, '*': OP.f64_mul, '/': OP.f64_div,
              '==': OP.f64_eq, '!=': OP.f64_ne, '<': OP.f64_lt, '<=': OP.f64_le, '>': OP.f64_gt, '>=': OP.f64_ge,
            };
            code.push(floatOps[expr.op]);
            break;
          }
          const intOps = {
            '+': OP.i64_add, '-': OP.i64_sub, '*': OP.i64_mul, '/': OP.i64_div_s, '%': OP.i64_rem_s,
            '==': OP.i64_eq, '!=': OP.i64_ne, '<': OP.i64_lt_s, '<=': OP.i64_le_s, '>': OP.i64_gt_s, '>=': OP.i64_ge_s,
          };
          code.push(intOps[expr.op]);
          break;
        }
        case 'CallExpr': {
          emitCall(expr);
          break;
        }
      }
    }

    function emitMethodCall(expr) {
      const dk = expr.dispatchKind;
      if (dk === 'builtin') {
        emitBuiltin(expr.resolvedBuiltin, expr.args, expr);
        return;
      }
      if (dk === 'array_push') {
        const slot = allocLocal(VALTYPE.i32);
        emitExpr(expr.object);
        code.push(OP.call, ...encodeU32(H_VEC_PUSH), OP.local_set, ...encodeU32(slot));
        code.push(OP.local_get, ...encodeU32(slot));
        emitExpr(expr.args[0]);
        emitStoreSlot(code, expr.elemType, 0);
        return;
      }
      if (dk === 'array_pop') {
        emitExpr(expr.object);
        code.push(OP.call, ...encodeU32(H_VEC_POP));
        emitLoadSlot(code, expr.elemType, 0);
        return;
      }
      if (dk === 'array_len') {
        emitExpr(expr.object);
        code.push(OP.i32_load, 2, 4, OP.i64_extend_i32_s);
        return;
      }
      if (dk === 'str_method') {
        const b = expr.resolvedBuiltin;
        const map = {
          str_len: 'str_len', upper: 'str_upper', lower: 'str_lower', trim: 'str_trim',
          contains: 'str_contains', starts_with: 'str_starts_with', ends_with: 'str_ends_with',
          split: 'str_split', substr: 'str_substr', replace: 'str_replace',
        };
        emitExpr(expr.object);
        for (const a of expr.args) emitExpr(a);
        code.push(OP.call, ...encodeU32(importIndex.get(map[b])));
        return;
      }
      if (dk === 'dict_has' || dk === 'dict_delete') {
        const kTag = expr.keyType === 'str' ? 's' : 'i';
        const fnName = dk === 'dict_has' ? `dict_has_${kTag}` : `dict_del_${kTag}`;
        emitExpr(expr.object);
        emitExpr(expr.args[0]);
        code.push(OP.call, ...encodeU32(importIndex.get(fnName)));
        return;
      }
      if (dk === 'dict_get_default') {
        const kTag = expr.keyType === 'str' ? 's' : 'i';
        const dLocal = allocLocal(VALTYPE.i32);
        const kLocal = allocLocal(bjpTypeToWasm(expr.keyType));
        emitExpr(expr.object);
        code.push(OP.local_tee, ...encodeU32(dLocal));
        emitExpr(expr.args[0]);
        code.push(OP.local_tee, ...encodeU32(kLocal));
        code.push(OP.call, ...encodeU32(importIndex.get(`dict_has_${kTag}`)));
        code.push(OP.if, bjpTypeToWasm(expr.valType));
        controlStack.push('if');
        const vTag = expr.valType === 'int' ? 'i64' : expr.valType === 'float' ? 'f64' : 'i32';
        code.push(OP.local_get, ...encodeU32(dLocal), OP.local_get, ...encodeU32(kLocal));
        code.push(OP.call, ...encodeU32(importIndex.get(`dict_get_${kTag}_${vTag}`)));
        code.push(OP.else);
        emitExpr(expr.args[1]);
        code.push(OP.end);
        controlStack.pop();
        return;
      }
      if (dk === 'dict_keys') {
        emitExpr(expr.object);
        code.push(OP.call, ...encodeU32(importIndex.get(expr.keyType === 'str' ? 'dict_keys_s' : 'dict_keys_i')));
        return;
      }
      if (dk === 'dict_len') {
        emitExpr(expr.object);
        code.push(OP.call, ...encodeU32(importIndex.get('dict_len')));
        return;
      }
      if (dk === 'struct_method') {
        emitExpr(expr.object);
        for (const a of expr.args) emitExpr(a);
        code.push(OP.call, ...encodeU32(userFnIndex.get(expr.compiledCallee)));
      }
    }

    function emitCall(expr) {
      if (expr.isStructConstruct) {
        const sDef = structs.get(expr.callee);
        const sPtr = allocLocal(VALTYPE.i32);
        code.push(OP.i32_const, ...encodeS32(Math.max(8, sDef.fields.length * 8)));
        code.push(OP.call, ...encodeU32(H_ALLOC), OP.local_set, ...encodeU32(sPtr));
        expr.orderedArgs.forEach((argExpr, idx) => {
          code.push(OP.local_get, ...encodeU32(sPtr));
          emitExpr(argExpr);
          emitStoreSlot(code, sDef.fields[idx].type, idx * 8);
        });
        code.push(OP.local_get, ...encodeU32(sPtr));
        return;
      }
      if (userFnIndex.has(expr.callee)) {
        for (const a of expr.args) emitExpr(a);
        code.push(OP.call, ...encodeU32(userFnIndex.get(expr.callee)));
        return;
      }
      emitBuiltin(expr.callee, expr.args, expr);
    }

    function emitBuiltin(callee, args, expr) {
      if (callee === 'print') {
        args.forEach((arg, idx) => {
          if (idx > 0) code.push(OP.call, ...encodeU32(importIndex.get('print_space')));
          emitExpr(arg);
          const t = arg.resolvedType;
          if (t === 'int') code.push(OP.call, ...encodeU32(importIndex.get('print_i64')));
          else if (t === 'float') code.push(OP.call, ...encodeU32(importIndex.get('print_f64')));
          else if (t === 'bool') code.push(OP.call, ...encodeU32(importIndex.get('print_bool')));
          else if (t === 'str') code.push(OP.call, ...encodeU32(importIndex.get('print_str')));
          else code.push(OP.call, ...encodeU32(importIndex.get('print_ptr')));
        });
        code.push(OP.call, ...encodeU32(importIndex.get('print_nl')));
        return;
      }
      if (callee === 'input') {
        if (args.length === 0) code.push(OP.i32_const, ...encodeS32(internString('')));
        else emitExpr(args[0]);
        code.push(OP.call, ...encodeU32(importIndex.get('input_str')));
        return;
      }
      if (callee === 'alloc_int' || callee === 'alloc_float' || callee === 'alloc_bool' || callee === 'alloc_str') {
        emitExpr(args[0]);
        code.push(OP.call, ...encodeU32(H_VEC_NEW));
        return;
      }
      if (callee === 'len') {
        const at = args[0].resolvedType;
        emitExpr(args[0]);
        if (at === 'str') code.push(OP.call, ...encodeU32(importIndex.get('str_len')));
        else if (isDictType(at)) code.push(OP.call, ...encodeU32(importIndex.get('dict_len')));
        else code.push(OP.i32_load, 2, 4, OP.i64_extend_i32_s);
        return;
      }
      if (callee === 'push') {
        const slot = allocLocal(VALTYPE.i32);
        emitExpr(args[0]);
        code.push(OP.call, ...encodeU32(H_VEC_PUSH), OP.local_set, ...encodeU32(slot));
        code.push(OP.local_get, ...encodeU32(slot));
        emitExpr(args[1]);
        emitStoreSlot(code, expr.elemType, 0);
        return;
      }
      if (callee === 'pop') {
        emitExpr(args[0]);
        code.push(OP.call, ...encodeU32(H_VEC_POP));
        emitLoadSlot(code, expr.elemType, 0);
        return;
      }
      if (callee === 'int' || callee === 'parse_int') {
        emitExpr(args[0]);
        const at = args[0].resolvedType;
        if (at === 'float') code.push(OP.i64_trunc_f64_s);
        else if (at === 'bool') code.push(OP.i64_extend_i32_s);
        else if (at === 'str') code.push(OP.call, ...encodeU32(importIndex.get('str_to_i64')));
        return;
      }
      if (callee === 'float' || callee === 'parse_float') {
        emitExpr(args[0]);
        const at = args[0].resolvedType;
        if (at === 'int') code.push(OP.f64_convert_i64_s);
        else if (at === 'str') code.push(OP.call, ...encodeU32(importIndex.get('str_to_f64')));
        return;
      }
      if (callee === 'str') {
        emitExpr(args[0]);
        const at = args[0].resolvedType;
        if (at === 'int') code.push(OP.call, ...encodeU32(importIndex.get('str_from_i64')));
        else if (at === 'float') code.push(OP.call, ...encodeU32(importIndex.get('str_from_f64')));
        else if (at === 'bool') code.push(OP.call, ...encodeU32(importIndex.get('str_from_bool')));
        return;
      }
      if (callee === 'bool') {
        emitExpr(args[0]);
        const at = args[0].resolvedType;
        if (at === 'int') code.push(OP.i64_const, ...encodeS64(0), OP.i64_ne);
        else if (at === 'str') code.push(OP.call, ...encodeU32(importIndex.get('str_to_bool')));
        return;
      }
      if (callee === 'sqrt') { emitExpr(args[0]); code.push(OP.f64_sqrt); return; }
      if (callee === 'floor') { emitExpr(args[0]); code.push(OP.f64_floor); return; }
      if (callee === 'ceil') { emitExpr(args[0]); code.push(OP.f64_ceil); return; }
      if (callee === 'abs') {
        emitExpr(args[0]);
        if (args[0].resolvedType === 'float') {
          code.push(OP.f64_abs);
        } else {
          const tmp = allocLocal(VALTYPE.i64);
          code.push(OP.local_tee, ...encodeU32(tmp));
          code.push(OP.i64_const, ...encodeS64(0), OP.i64_lt_s, OP.if, VALTYPE.i64);
          code.push(OP.i64_const, ...encodeS64(0), OP.local_get, ...encodeU32(tmp), OP.i64_sub);
          code.push(OP.else, OP.local_get, ...encodeU32(tmp), OP.end);
        }
        return;
      }
      if (callee === 'min' || callee === 'max') {
        const t = args[0].resolvedType;
        const wt = bjpTypeToWasm(t);
        const aLoc = allocLocal(wt);
        const bLoc = allocLocal(wt);
        emitExpr(args[0]);
        code.push(OP.local_set, ...encodeU32(aLoc));
        emitExpr(args[1]);
        code.push(OP.local_set, ...encodeU32(bLoc));
        code.push(OP.local_get, ...encodeU32(aLoc), OP.local_get, ...encodeU32(bLoc));
        if (t === 'float') code.push(callee === 'min' ? OP.f64_lt : OP.f64_gt);
        else code.push(callee === 'min' ? OP.i64_lt_s : OP.i64_gt_s);
        code.push(OP.if, wt, OP.local_get, ...encodeU32(aLoc), OP.else, OP.local_get, ...encodeU32(bLoc), OP.end);
        return;
      }

      if (callee === 'json_stringify') {
        const vt = expr.dictValType;
        const kind = vt === 'str' ? 0 : vt === 'int' ? 1 : vt === 'float' ? 2 : vt === 'bool' ? 3 : 4;
        emitExpr(args[0]);
        code.push(OP.i32_const, ...encodeS32(kind));
        code.push(OP.call, ...encodeU32(importIndex.get('json_stringify')));
        return;
      }

      if (callee === 'http_file') {
        code.push(OP.i32_const, ...encodeS32(internString('__BJP_SEND_FILE__:')));
        emitExpr(args[0]);
        code.push(OP.call, ...encodeU32(H_STR_CAT));
        return;
      }

      const directImportMap = {
        sin: 'math_sin', cos: 'math_cos', pow: 'math_pow', round: 'math_round',
        rand_int: 'rand_int', rand_float: 'rand_float',
        clock_ms: 'clock_ms', sleep_ms: 'sleep_ms',
        read_file: 'fs_read', write_file: 'fs_write', append_file: 'fs_append', file_exists: 'fs_exists',
        args: 'sys_args',
        substr: 'str_substr', contains: 'str_contains', split: 'str_split',
        trim: 'str_trim', upper: 'str_upper', lower: 'str_lower',
        replace: 'str_replace', starts_with: 'str_starts_with', ends_with: 'str_ends_with',
        json_parse: 'json_parse', json_get: 'json_get',
        http_get: 'http_get', http_post: 'http_post', http_serve: 'http_serve',
        web_page: 'web_page', web_navbar: 'web_navbar', web_hero: 'web_hero',
        web_specs: 'web_specs', web_section: 'web_section', web_cards: 'web_cards',
        web_compare: 'web_compare', web_code: 'web_code', web_playground: 'web_playground',
        web_benchmarks: 'web_benchmarks', web_footer: 'web_footer', web_html: 'web_html',
      };
      const impName = directImportMap[callee];
      for (const a of args) emitExpr(a);
      code.push(OP.call, ...encodeU32(importIndex.get(impName)));
    }

    for (const stmt of fn.body) emitStmt(stmt);
    if (fn.returnType !== 'void') code.push(OP.unreachable);
    code.push(OP.end);

    const localRuns = [];
    for (const wt of localMeta) {
      if (localRuns.length > 0 && localRuns[localRuns.length - 1].type === wt) localRuns[localRuns.length - 1].count++;
      else localRuns.push({ count: 1, type: wt });
    }
    const localBytes = [...encodeU32(localRuns.length)];
    for (const r of localRuns) localBytes.push(...encodeU32(r.count), r.type);
    return [...encodeU32(localBytes.length + code.length), ...localBytes, ...code];
  }

  const helperBodies = [
    buildAlloc(),
    buildAllocStr(),
    buildVecNew(),
    buildVecElem(),
    buildVecPush(),
    buildVecPop(),
    buildStrEq(),
    buildStrCat(),
  ];
  const userBodies = allCompiledFns.map((fn) => compileFunction(fn));

  // 7. Assemble .wasm binary
  const out = [0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00];

  // Type section
  const typePayload = [...encodeU32(typeList.length)];
  for (const t of typeList) {
    typePayload.push(0x60, ...encodeU32(t.params.length), ...t.params, ...encodeU32(t.results.length), ...t.results);
  }
  out.push(...section(1, typePayload));

  // Import section
  const importPayload = [...encodeU32(IMPORTS.length)];
  IMPORTS.forEach((imp, i) => {
    importPayload.push(...encodeStr('env'), ...encodeStr(imp.name), 0x00, ...encodeU32(importTypeIds[i]));
  });
  out.push(...section(2, importPayload));

  // Function section
  const allFnTypeIds = [...helperTypeIds, ...userTypeIds];
  const fnPayload = [...encodeU32(allFnTypeIds.length), ...allFnTypeIds.flatMap(encodeU32)];
  out.push(...section(3, fnPayload));

  // Memory section (4 initial pages = 256KB, grows dynamically)
  out.push(...section(5, [...encodeU32(1), 0x00, ...encodeU32(4)]));

  // Global section (global 0: mutable i32 arena heap pointer)
  out.push(
    ...section(6, [
      ...encodeU32(1),
      VALTYPE.i32,
      0x01,
      OP.i32_const,
      ...encodeS32(heapStart),
      OP.end,
    ])
  );

  // Export section (memory + internal allocators for host + all compiled functions)
  const exports = [
    { name: 'memory', kind: 0x02, index: 0 },
    { name: '__bjp_alloc_str', kind: 0x00, index: H_ALLOC_STR },
    { name: '__bjp_vec_new', kind: 0x00, index: H_VEC_NEW },
    ...allCompiledFns.map((fn) => ({ name: fn.compiledName, kind: 0x00, index: userFnIndex.get(fn.compiledName) })),
  ];
  const exportPayload = [...encodeU32(exports.length)];
  for (const ex of exports) {
    exportPayload.push(...encodeStr(ex.name), ex.kind, ...encodeU32(ex.index));
  }
  out.push(...section(7, exportPayload));

  // Code section
  const allBodies = [...helperBodies, ...userBodies];
  const codePayload = [...encodeU32(allBodies.length)];
  for (const b of allBodies) codePayload.push(...b);
  out.push(...section(10, codePayload));

  // Data section
  if (dataSegments.length > 0) {
    const dataPayload = [...encodeU32(dataSegments.length)];
    for (const seg of dataSegments) {
      dataPayload.push(
        0x00,
        OP.i32_const,
        ...encodeS32(seg.offset),
        OP.end,
        ...encodeU32(seg.bytes.length),
        ...seg.bytes
      );
    }
    out.push(...section(11, dataPayload));
  }

  return new Uint8Array(out);
}
