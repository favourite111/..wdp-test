const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
// Required lazily so this file can be loaded (and its source-preparation
// helper unit-tested) where js-confuser is not installed; the build CI
// installs it under .github/build/node_modules.
let JSConfuser = null;
let JSConfuserVersion = "uninstalled";
try {
  JSConfuserVersion = require("js-confuser/package.json").version;
} catch (_) { /* obfuscateSource() will surface the real error */ }
function loadJSConfuser() {
  if (!JSConfuser) JSConfuser = require("js-confuser");
  return JSConfuser;
}

const SOURCE = __dirname;
const OUTPUT = path.join(__dirname, "June x on");
const OUTPUT_RESOLVED = path.resolve(OUTPUT);
const CACHE_FILE = path.join(__dirname, ".obfuscate-cache.json");

// The alphabet is shuffled deterministically per source file. JS-Confuser
// itself uses Math.random internally, so we seed that generator per file too.
const OBFUSCATOR_CONFIG_ID = "js-confuser-custom-shuffled-base64-v1";
const STANDARD_BASE64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

// Every serialisable JS-Confuser option lives here, in one place, so the
// cache signature below can hash the actual configuration. (The one
// non-serialisable option, customStringEncodings, is a per-file factory
// added in obfuscateSource(); its generating functions are hashed into the
// signature by source text instead.) Changing any value here automatically
// invalidates cached output — no manual OBFUSCATOR_CONFIG_ID bump needed.
const OBFUSCATION_OPTIONS = {
  target: "node",
  compact: true,
  minify: true,
  pack: false,
  renameVariables: true,
  renameGlobals: false,
  identifierGenerator: "randomized",
  stringConcealing: true,
  stringEncoding: false,
  stringSplitting: 0.2,
  duplicateLiteralsRemoval: 0.5,
  calculator: true,
  hexadecimalNumbers: true,
  controlFlowFlattening: 0.3,
  opaquePredicates: 0.2,
  deadCode: 0,
  astScrambler: true
};

// Deterministic JSON: object keys sorted recursively, so the signature
// depends on option VALUES, not on the order they happen to be written in.
function stableStringify(value) {
  if (Array.isArray(value)) {
    return `[${value.map(stableStringify).join(",")}]`;
  }
  if (value && typeof value === "object") {
    const entries = Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`);
    return `{${entries.join(",")}}`;
  }
  return JSON.stringify(value);
}

// Anything in this set is skipped entirely, at EVERY directory level.
const EXCLUDE_NAMES = new Set([
  ".git",
  ".github",
  "node_modules",
  "June x on",
  "obfuscator.js",
  "package-lock.json",
  ".gitignore",
  ".env",
  "README.md",
  ".obfuscate-cache.json"
]);

// Load previous run's cache: relative path -> { hash, signature, output }.
let cache = {};
if (fs.existsSync(CACHE_FILE)) {
  try {
    cache = JSON.parse(fs.readFileSync(CACHE_FILE, "utf8"));
  } catch (err) {
    console.log(`⚠ Could not parse cache file, starting fresh: ${err.message}`);
  }
}
const newCache = {};

function hashContent(content) {
  return crypto.createHash("sha256").update(content).digest("hex");
}

// Category command files contain only command code ending in
// `const commands = [...]` — no export line; the command loader appends
// it in memory. Obfuscated output cannot rely on that (renameVariables
// renames `commands`), so for commands/<category>/<file>.js the export
// is appended to the SOURCE before obfuscation and renamed consistently
// with the array. The loader detects the already-exporting result and
// uses it as-is.
function prepareSourceForObfuscation(code, relPath) {
  const normalized = String(relPath).split(path.sep).join("/");
  if (/^commands\/[^/]+\/[^/]+\.js$/.test(normalized) && !code.includes("module.exports")) {
    return code + "\nmodule.exports = commands;\n";
  }
  return code;
}

function createSeededRandom(seedText) {
  let seed = Number.parseInt(seedText.slice(0, 8), 16) >>> 0;
  if (seed === 0) seed = 0x6d2b79f5;

  return function seededRandom() {
    seed = (seed + 0x6d2b79f5) >>> 0;
    let value = seed;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function createCustomStringEncoding(fileHash) {
  const alphabet = STANDARD_BASE64.split("");
  const random = createSeededRandom(fileHash);

  for (let i = alphabet.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [alphabet[i], alphabet[j]] = [alphabet[j], alphabet[i]];
  }

  const customAlphabet = alphabet.join("");

  function encode(value) {
    const base64 = Buffer.from(value, "utf8").toString("base64");
    let encoded = "";

    for (const character of base64) {
      const index = STANDARD_BASE64.indexOf(character);
      encoded += index < 0 ? character : customAlphabet[index];
    }

    return encoded;
  }

  function decode(value) {
    let base64 = "";

    for (const character of value) {
      const index = customAlphabet.indexOf(character);
      base64 += index < 0 ? character : STANDARD_BASE64[index];
    }

    return Buffer.from(base64, "base64").toString("utf8");
  }

  return {
    identity: `${OBFUSCATOR_CONFIG_ID}-${fileHash.slice(0, 12)}`,
    code: `function {fnName}(input) {
  const customAlphabet = ${JSON.stringify(customAlphabet)};
  const standardAlphabet = ${JSON.stringify(STANDARD_BASE64)};
  let base64 = "";
  for (let i = 0; i < input.length; i++) {
    const index = customAlphabet.indexOf(input.charAt(i));
    base64 += index < 0 ? input.charAt(i) : standardAlphabet.charAt(index);
  }
  return Buffer.from(base64, "base64").toString("utf8");
}`,
    encode,
    decode
  };
}

// Cache signature: everything that can change the obfuscated output for an
// unchanged source file. Previously this was only the JS-Confuser version
// plus a manually bumped config ID, so editing the options silently reused
// stale cached output. Now the options object itself, the base64 alphabet,
// and the source of the per-file encoding/seed generators are all hashed,
// so any configuration change invalidates the cache automatically.
const BUILD_SIGNATURE = crypto
  .createHash("sha256")
  .update(stableStringify({
    jsConfuserVersion: JSConfuserVersion,
    configId: OBFUSCATOR_CONFIG_ID,
    options: OBFUSCATION_OPTIONS,
    standardBase64: STANDARD_BASE64,
    customStringEncodingSource: String(createCustomStringEncoding),
    prepareSource: String(prepareSourceForObfuscation),
    seededRandomSource: String(createSeededRandom)
  }))
  .digest("hex");

async function obfuscateSource(code, fileHash) {
  const originalRandom = Math.random;
  Math.random = createSeededRandom(fileHash);

  try {
    const result = await loadJSConfuser().obfuscate(code, {
      ...OBFUSCATION_OPTIONS,
      customStringEncodings: [() => createCustomStringEncoding(fileHash)]
    });

    return result.code;
  } finally {
    Math.random = originalRandom;
  }
}

async function processDirectory(source, output) {
  // Belt-and-suspenders: never recurse into the output directory itself.
  if (path.resolve(source) === OUTPUT_RESOLVED) {
    console.log(`⨯ Refused to walk into output dir: ${source}`);
    return;
  }

  // Read the source listing before creating the output directory.
  const items = fs.readdirSync(source);
  fs.mkdirSync(output, { recursive: true });

  for (const item of items) {
    if (EXCLUDE_NAMES.has(item)) {
      console.log(`⨯ Skipped: ${path.relative(SOURCE, path.join(source, item))}`);
      continue;
    }

    const sourcePath = path.join(source, item);
    const outputPath = path.join(output, item);

    if (path.resolve(sourcePath) === OUTPUT_RESOLVED) {
      console.log(`⨯ Skipped (is output dir): ${item}`);
      continue;
    }

    // lstatSync detects the link itself rather than following its target.
    const stat = fs.lstatSync(sourcePath);
    if (stat.isSymbolicLink()) {
      console.log(`⨯ Skipped symlink: ${item}`);
      continue;
    }

    if (stat.isDirectory()) {
      await processDirectory(sourcePath, outputPath);
      continue;
    }

    if (path.extname(item).toLowerCase() === ".js") {
      const code = fs.readFileSync(sourcePath, "utf8");
      const relPath = path.relative(SOURCE, sourcePath);
      const hash = hashContent(code);
      const cached = cache[relPath];
      let obfuscatedCode;

      if (cached && cached.hash === hash && cached.signature === BUILD_SIGNATURE) {
        obfuscatedCode = cached.output;
        console.log(`= Unchanged, reused cache: ${relPath}`);
      } else {
        obfuscatedCode = await obfuscateSource(prepareSourceForObfuscation(code, relPath), hash);
        console.log(`✓ Obfuscated with JS-Confuser ${JSConfuserVersion}: ${relPath}`);
      }

      newCache[relPath] = {
        hash,
        signature: BUILD_SIGNATURE,
        output: obfuscatedCode
      };
      fs.writeFileSync(outputPath, obfuscatedCode, "utf8");
    } else {
      fs.copyFileSync(sourcePath, outputPath);
      console.log(`→ Copied: ${path.relative(SOURCE, sourcePath)}`);
    }
  }
}

async function main() {
  // Remove the previous generated build before creating a fresh one.
  if (fs.existsSync(OUTPUT)) {
    fs.rmSync(OUTPUT, { recursive: true, force: true });
  }

  await processDirectory(SOURCE, OUTPUT);

  const temporaryCache = `${CACHE_FILE}.tmp`;
  fs.writeFileSync(temporaryCache, JSON.stringify(newCache, null, 2), "utf8");
  fs.renameSync(temporaryCache, CACHE_FILE);
  console.log(`\nCache written: ${Object.keys(newCache).length} JS file(s) tracked.`);
}

if (require.main === module) {
  main().catch((err) => {
    console.error("Obfuscation failed:", err);
    process.exitCode = 1;
  });
}

module.exports = { prepareSourceForObfuscation };
