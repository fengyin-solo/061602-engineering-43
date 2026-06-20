import { buildReport, type ValidationReport, type ValidationResult } from './shared'
import { runArchiveValidators, validateSampleMalformed } from './archiveValidator'
import { runGameplayValidators } from './gameplayValidator'
import { runConstantsValidators } from './constantsValidator'

export interface ValidatorOptions {
  includeMalformedTest?: boolean
  verbose?: boolean
}

export const runAllValidators = async (options: ValidatorOptions = {}): Promise<ValidationReport> => {
  const totalStart = performance.now()

  const results: ValidationResult[] = []

  if (options.verbose) console.error('[validators] 开始执行常量配置校验...')
  results.push(...runConstantsValidators())

  if (options.verbose) console.error('[validators] 开始执行存档校验...')
  results.push(...runArchiveValidators())

  if (options.includeMalformedTest) {
    if (options.verbose) console.error('[validators] 开始执行错误样本校验(用于验证校验器本身)...')
    results.push(...validateSampleMalformed())
  }

  if (options.verbose) console.error('[validators] 开始执行玩法逻辑校验(含完整流程模拟)...')
  results.push(...runGameplayValidators())

  const totalDuration = Math.round(performance.now() - totalStart)

  return buildReport(results, totalDuration)
}

export { buildReport, type ValidationReport, type ValidationResult } from './shared'

if (typeof require !== 'undefined' && require.main === module) {
  runAllValidators({ verbose: true }).then(report => {
    console.log(JSON.stringify(report, null, 2))
    process.exit(report.overallPassed ? 0 : 1)
  }).catch(e => {
    console.error('执行校验器时异常:', e)
    process.exit(2)
  })
}
