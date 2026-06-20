#!/usr/bin/env node
import { spawn, spawnSync } from 'node:child_process'
import { readFileSync, writeFileSync, mkdtempSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(__dirname, '..')

const args = new Set(process.argv.slice(2))
const opts = {
  skipTypecheck: args.has('--skip-typecheck') || args.has('-t'),
  skipBuild: args.has('--skip-build') || args.has('-b'),
  skipValidators: args.has('--skip-validators') || args.has('-v'),
  includeMalformed: args.has('--include-malformed') || args.has('-m'),
  json: args.has('--json'),
  help: args.has('--help') || args.has('-h'),
}

const COLOR = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  magenta: '\x1b[35m',
  cyan: '\x1b[36m',
  white: '\x1b[37m',
  gray: '\x1b[90m',
  bgRed: '\x1b[41m',
  bgGreen: '\x1b[42m',
  bgYellow: '\x1b[43m',
}
const c = (txt, color) => (process.stdout.isTTY ? `${color}${txt}${COLOR.reset}` : txt)
const sym = {
  ok: c(' ✓ ', COLOR.bgGreen + COLOR.white),
  fail: c(' ✗ ', COLOR.bgRed + COLOR.white),
  warn: c(' ! ', COLOR.bgYellow + COLOR.black),
  info: c(' ℹ ', COLOR.cyan),
  arrow: c('  →', COLOR.gray),
}

const printHeader = () => {
  const w = process.stdout.isTTY ? Math.min(process.stdout.columns, 80) : 80
  const bar = c('═'.repeat(w), COLOR.dim)
  console.log('')
  console.log(c('🐦 虚拟鸟巢 - 标准化校验流程', COLOR.bold + COLOR.cyan))
  console.log(bar)
  console.log(c(`模式: ${[
    !opts.skipTypecheck ? '类型检查' : null,
    !opts.skipBuild ? '构建校验' : null,
    !opts.skipValidators ? '逻辑校验' : null,
  ].filter(Boolean).join(' + ') || '空'}, 含异常样本: ${opts.includeMalformed ? '是' : '否'}`, COLOR.dim))
  console.log('')
}

const printHelp = () => {
  console.log(`
${c('用法:', COLOR.bold)}
  npm run verify [选项]

${c('选项:', COLOR.bold)}
  -t, --skip-typecheck      跳过 vue-tsc 类型检查
  -b, --skip-build          跳过 vite build 构建校验
  -v, --skip-validators     跳过逻辑/存档/常量校验
  -m, --include-malformed   启用"畸形样本校验"(测试校验器本身)
  --json                    输出 JSON 格式报告 (不输出人类可读内容)
  -h, --help                显示帮助

${c('示例:', COLOR.bold)}
  npm run verify                     # 完整校验 (类型+构建+逻辑)
  npm run verify -- -b -t            # 只跑逻辑/存档/常量校验
  npm run verify -- -v               # 只跑类型检查和构建
  npm run verify -- --json > report.json
`)
  process.exit(0)
}

const runCmdSync = (cmd, args, opts = {}) => {
  if (!opts.json) console.log(`${sym.info} ${c(cmd + ' ' + args.join(' '), COLOR.dim)}`)
  const res = spawnSync(cmd, args, {
    cwd: ROOT,
    encoding: 'utf8',
    stdio: opts.quiet ? ['ignore', 'pipe', 'pipe'] : ['ignore', 'inherit', 'inherit'],
    ...opts,
  })
  return { ok: res.status === 0, code: res.status ?? -1, stdout: res.stdout, stderr: res.stderr }
}

const resolveBin = (pkgName, binName = pkgName) => {
  const candidate = join(ROOT, 'node_modules', pkgName, 'bin', `${binName}.js`)
  if (existsSync(candidate)) return candidate
  const pkgRoot = join(ROOT, 'node_modules', pkgName)
  try {
    const pkgJsonPath = join(pkgRoot, 'package.json')
    if (!existsSync(pkgJsonPath)) return null
    const pkg = JSON.parse(readFileSync(pkgJsonPath, 'utf8'))
    const binEntry = typeof pkg.bin === 'string' ? pkg.bin : pkg.bin?.[binName]
    if (!binEntry) return null
    const resolved = resolve(pkgRoot, binEntry)
    return existsSync(resolved) ? resolved : null
  } catch {
    return null
  }
}

const runNodeBin = (scriptPath, args, opts = {}) => {
  if (!opts.json) console.log(`${sym.info} ${c('node ' + [scriptPath, ...args].join(' '), COLOR.dim)}`)
  const res = spawnSync('node', [scriptPath, ...args], {
    cwd: ROOT,
    encoding: 'utf8',
    stdio: opts.quiet ? ['ignore', 'pipe', 'pipe'] : ['ignore', 'inherit', 'inherit'],
    ...opts,
  })
  return { ok: res.status === 0, code: res.status ?? -1, stdout: res.stdout, stderr: res.stderr }
}

const stepTypecheck = async () => {
  if (opts.skipTypecheck) return { name: '类型检查 (vue-tsc --noEmit)', skipped: true }
  const label = '类型检查 (vue-tsc --noEmit)'
  const t0 = Date.now()
  const vueTscPath = resolveBin('vue-tsc', 'vue-tsc')
  const res = vueTscPath
    ? runNodeBin(vueTscPath, ['--noEmit'])
    : runCmdSync('npx', ['vue-tsc', '--noEmit'])
  const dur = Date.now() - t0
  return { name: label, ok: res.ok, duration: dur, skipped: false }
}

const stepBuild = async () => {
  if (opts.skipBuild) return { name: '构建校验 (vite build)', skipped: true }
  const label = '构建校验 (vite build)'
  const t0 = Date.now()
  const typecheckOk = await (async () => {
    if (opts.skipTypecheck) return true
    const vueTscPath = resolveBin('vue-tsc', 'vue-tsc')
    const r = vueTscPath
      ? runNodeBin(vueTscPath, ['--noEmit'], { quiet: true })
      : runCmdSync('npx', ['vue-tsc', '--noEmit'], { quiet: true })
    return r.ok
  })()
  if (!typecheckOk) {
    return { name: label, ok: false, duration: Date.now() - t0, skipped: false, error: '类型检查失败，已中止构建' }
  }
  const vitePath = resolveBin('vite', 'vite')
  const res = vitePath
    ? runNodeBin(vitePath, ['build'])
    : runCmdSync('npx', ['vite', 'build'])
  const dur = Date.now() - t0
  return { name: label, ok: res.ok, duration: dur, skipped: false }
}

const loadEsbuild = async () => {
  try {
    return await import('esbuild')
  } catch (e) {
    console.log(c('[注意] 未找到 esbuild, 尝试安装...', COLOR.yellow))
    runCmdSync('npm', ['install', '--no-save', 'esbuild'], { quiet: false })
    return await import('esbuild')
  }
}

const stepValidators = async () => {
  if (opts.skipValidators) return { name: '逻辑校验器 (validators)', skipped: true, report: null }
  const label = '逻辑校验器 (validators)'
  const t0 = Date.now()

  const esbuild = await loadEsbuild()
  const tmpDir = mkdtempSync(join(tmpdir(), 'bird-validators-'))
  const outFile = join(tmpDir, 'validators.cjs')

  try {
    await esbuild.build({
      entryPoints: [join(ROOT, 'validators', 'index.ts')],
      bundle: true,
      platform: 'node',
      format: 'cjs',
      outfile: outFile,
      target: 'node18',
      external: [],
      mainFields: ['module', 'main'],
      logLevel: 'silent',
      define: {
        'import.meta.url': JSON.stringify(`file://${outFile}`),
      },
      tsconfigRaw: {
        compilerOptions: {
          target: 'ES2020',
          module: 'ESNext',
          moduleResolution: 'Bundler',
          strict: false,
          esModuleInterop: true,
          allowSyntheticDefaultImports: true,
          paths: { '@/*': ['./src/*'] },
          baseUrl: ROOT,
          skipLibCheck: true,
          types: [],
          useDefineForClassFields: true,
          lib: ['ES2020'],
        },
      },
    })
  } catch (e) {
    const dur = Date.now() - t0
    return { name: label, ok: false, duration: dur, skipped: false, error: e.message, report: null }
  }

  let report
  try {
    const m = await import(`file://${outFile}?t=${Date.now()}`)
    report = await m.runAllValidators({ includeMalformedTest: opts.includeMalformed, verbose: !opts.json })
  } catch (e) {
    const dur = Date.now() - t0
    cleanup()
    return { name: label, ok: false, duration: dur, skipped: false, error: e.stack || e.message, report: null }
  }

  function cleanup() {
    try { rmSync(tmpDir, { recursive: true, force: true }) } catch (_) {}
  }
  cleanup()

  const dur = Date.now() - t0
  return { name: label, ok: report?.overallPassed ?? false, duration: dur, skipped: false, report, error: null }
}

const fmtDur = ms => ms < 1000 ? `${ms}ms` : `${(ms / 1000).toFixed(1)}s`

const printStepResult = (r) => {
  if (r.skipped) {
    console.log(`${c('[跳过]', COLOR.dim)} ${r.name} ${c('(用户指定跳过)', COLOR.gray)}`)
    return
  }
  const icon = r.ok ? sym.ok : sym.fail
  console.log(`${icon} ${c(r.name, r.ok ? COLOR.green : COLOR.red)} ${c(`(${fmtDur(r.duration)})`, COLOR.dim)}`)
  if (!r.ok && r.error) {
    console.log(`   ${c(r.error, COLOR.red)}`)
  }
}

const printValidatorReport = (report) => {
  if (!report) return
  console.log('')
  console.log(c('── 逻辑校验详情 ──', COLOR.bold))

  report.results.forEach(r => {
    const icon = r.passed ? sym.ok : sym.fail
    console.log(`${icon} ${c(r.name, r.passed ? COLOR.white : COLOR.red)} ${c(`(${fmtDur(r.durationMs)})`, COLOR.gray)}`)

    const errors = r.issues.filter(i => i.severity === 'error')
    const warnings = r.issues.filter(i => i.severity === 'warning')
    const infos = r.issues.filter(i => i.severity === 'info')

    errors.forEach(i => {
      const loc = i.path ? c(` @ ${i.path}`, COLOR.gray) : ''
      console.log(`   ${c('[ERR]', COLOR.red)} ${i.message}${c(` [${i.code}]`, COLOR.gray)}${loc}`)
    })
    warnings.forEach(i => {
      const loc = i.path ? c(` @ ${i.path}`, COLOR.gray) : ''
      console.log(`   ${c('[WARN]', COLOR.yellow)} ${i.message}${c(` [${i.code}]`, COLOR.gray)}${loc}`)
    })
    if (infos.length > 0 && infos.length <= 6) {
      infos.forEach(i => {
        console.log(`   ${sym.info} ${i.message}`)
      })
    } else if (infos.length > 6) {
      infos.slice(0, 3).forEach(i => console.log(`   ${sym.info} ${i.message}`))
      console.log(`   ${sym.info} ${c(`... 另有 ${infos.length - 3} 条信息, 用 --json 查看完整内容`, COLOR.gray)}`)
    }
  })

  const summaryBar = (title, n, color) => {
    if (n === 0) return `${c('  0', color)} ${title}`
    return `${c(`${String(n).padStart(3)}`, color)} ${title}`
  }

  console.log('')
  console.log(c('── 汇总 ──', COLOR.bold))
  console.log(`   校验器: ${c(report.passedValidators, COLOR.green)}/${report.totalValidators} 通过`)
  console.log(`   问题:   ${summaryBar('错误', report.errorCount, COLOR.red)} | ${summaryBar('警告', report.warningCount, COLOR.yellow)} | ${summaryBar('信息', report.infoCount, COLOR.cyan)}`)
}

const printFinalSummary = (steps, report) => {
  console.log('')
  const w = process.stdout.isTTY ? Math.min(process.stdout.columns, 80) : 80
  console.log(c('═'.repeat(w), COLOR.dim))

  const executedSteps = steps.filter(s => !s.skipped)
  const allOk = executedSteps.every(s => s.ok)
  const totalDur = steps.reduce((s, r) => s + (r.skipped ? 0 : r.duration), 0)
                    + (report?.totalDurationMs ?? 0)

  if (allOk) {
    console.log(c(`🎉 所有校验通过！(${fmtDur(totalDur)})`, COLOR.bold + COLOR.green))
  } else {
    console.log(c(`💥 校验未通过，请查看上方错误 (${fmtDur(totalDur)})`, COLOR.bold + COLOR.red))
    const failed = executedSteps.filter(s => !s.ok)
    failed.forEach(s => console.log(`   - ${s.name}`))
  }

  console.log('')
}

const main = async () => {
  if (opts.help) printHelp()
  if (!opts.json) printHeader()

  const steps = []
  steps.push(await stepTypecheck())
  steps.push(await stepBuild())
  const validatorsStep = await stepValidators()
  steps.push(validatorsStep)

  const shouldRun = steps.filter(s => !s.skipped)
  if (shouldRun.length === 0) {
    console.log(c('没有可执行的步骤 (全部被跳过)', COLOR.yellow))
    process.exit(0)
  }

  if (!opts.json) {
    console.log(c('── 流程步骤 ──', COLOR.bold))
    steps.forEach(printStepResult)
    if (validatorsStep.report) printValidatorReport(validatorsStep.report)
    printFinalSummary(steps, validatorsStep.report)
  } else {
    const jsonOut = {
      generatedAt: new Date().toISOString(),
      steps: steps.map(s => ({ ...s, report: undefined })),
      validatorsReport: validatorsStep.report || null,
      overallPassed: shouldRun.every(s => s.ok),
    }
    console.log(JSON.stringify(jsonOut, null, 2))
  }

  process.exit(shouldRun.every(s => s.ok) ? 0 : 1)
}

main().catch(e => {
  console.error(c('[致命错误]', COLOR.bgRed + COLOR.white), e?.stack || e?.message || e)
  process.exit(2)
})
