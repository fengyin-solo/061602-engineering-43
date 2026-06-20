export type ValidationSeverity = 'error' | 'warning' | 'info'

export interface ValidationIssue {
  severity: ValidationSeverity
  code: string
  message: string
  path?: string
  details?: unknown
}

export interface ValidationResult {
  name: string
  passed: boolean
  issues: ValidationIssue[]
  durationMs: number
}

export interface ValidationReport {
  totalValidators: number
  passedValidators: number
  totalIssues: number
  errorCount: number
  warningCount: number
  infoCount: number
  results: ValidationResult[]
  overallPassed: boolean
  totalDurationMs: number
}

export const createResult = (name: string): ValidationResult & {
  addIssue: (issue: Omit<ValidationIssue, 'severity'> & { severity?: ValidationSeverity }) => void
  addError: (code: string, message: string, path?: string, details?: unknown) => void
  addWarning: (code: string, message: string, path?: string, details?: unknown) => void
  addInfo: (code: string, message: string, path?: string, details?: unknown) => void
  finish: () => ValidationResult
} => {
  const start = performance.now()
  const issues: ValidationIssue[] = []

  const addIssue = (issue: Omit<ValidationIssue, 'severity'> & { severity?: ValidationSeverity }) => {
    issues.push({ severity: 'error', ...issue })
  }

  const addError = (code: string, message: string, path?: string, details?: unknown) => {
    issues.push({ severity: 'error', code, message, path, details })
  }

  const addWarning = (code: string, message: string, path?: string, details?: unknown) => {
    issues.push({ severity: 'warning', code, message, path, details })
  }

  const addInfo = (code: string, message: string, path?: string, details?: unknown) => {
    issues.push({ severity: 'info', code, message, path, details })
  }

  const finish = (): ValidationResult => {
    const hasError = issues.some(i => i.severity === 'error')
    return {
      name,
      passed: !hasError,
      issues,
      durationMs: Math.round(performance.now() - start),
    }
  }

  return { name, passed: true, issues, durationMs: 0, addIssue, addError, addWarning, addInfo, finish }
}

export const buildReport = (results: ValidationResult[], totalDurationMs: number): ValidationReport => {
  const passedValidators = results.filter(r => r.passed).length
  const totalIssues = results.reduce((s, r) => s + r.issues.length, 0)
  const errorCount = results.reduce((s, r) => s + r.issues.filter(i => i.severity === 'error').length, 0)
  const warningCount = results.reduce((s, r) => s + r.issues.filter(i => i.severity === 'warning').length, 0)
  const infoCount = results.reduce((s, r) => s + r.issues.filter(i => i.severity === 'info').length, 0)

  return {
    totalValidators: results.length,
    passedValidators,
    totalIssues,
    errorCount,
    warningCount,
    infoCount,
    results,
    overallPassed: errorCount === 0,
    totalDurationMs,
  }
}
