import { createResult, type ValidationResult } from './shared'
import {
  ATTR_MIN, ATTR_MAX, DEATH_THRESHOLD,
  STAGE_DURATION, FOOD_NEED_MULTIPLIER,
  HUNGER_DECAY_RATE, FEAR_DECAY_RATE, HEALTH_RECOVERY_RATE,
  BERRY_SPAWN_INTERVAL, BERRY_MAX_COUNT, BERRY_LIFETIME,
  BERRY_VALUES, WEATHER_CHANGE_INTERVAL, WEATHER_EFFECTS,
  DAY_DURATION, INITIAL_FOOD, MIN_EGGS, MAX_EGGS,
  MAX_BREEDING_ROUNDS, BIRD_NAMES,
  STAGE_NAMES, STAGE_EMOJI, BERRY_COLORS, BERRY_EMOJI,
  WEATHER_NAMES, WEATHER_COLORS, PERSONALITY_NAMES, PERSONALITY_EMOJI,
} from '../src/utils/constants'
import type { GrowthStage, Weather, BerryType, Personality } from '../src/types/game'

export const validateNumericConstants = (): ValidationResult => {
  const r = createResult('配置: 数值常量合理性 (Numeric Constants)')

  if (ATTR_MIN !== 0) r.addWarning('ATTR_MIN_VALUE', `ATTR_MIN=${ATTR_MIN}, 建议为 0`)
  if (ATTR_MAX !== 100) r.addWarning('ATTR_MAX_VALUE', `ATTR_MAX=${ATTR_MAX}, 建议为 100`)
  if (ATTR_MIN >= ATTR_MAX) r.addError('ATTR_MINMAX_ORDER', `ATTR_MIN(${ATTR_MIN}) >= ATTR_MAX(${ATTR_MAX})`)

  if (DEATH_THRESHOLD <= ATTR_MIN || DEATH_THRESHOLD >= ATTR_MAX) {
    r.addError('DEATH_THRESHOLD_RANGE', `DEATH_THRESHOLD=${DEATH_THRESHOLD} 应在 (${ATTR_MIN},${ATTR_MAX})`)
  }
  if (DEATH_THRESHOLD > 30) {
    r.addWarning('DEATH_THRESHOLD_HIGH', `DEATH_THRESHOLD=${DEATH_THRESHOLD} 过高, 容易死亡`)
  }

  if (HUNGER_DECAY_RATE <= 0) r.addError('HUNGER_DECAY_POS', `HUNGER_DECAY_RATE=${HUNGER_DECAY_RATE} 必须 >0`)
  if (FEAR_DECAY_RATE <= 0) r.addError('FEAR_DECAY_POS', `FEAR_DECAY_RATE=${FEAR_DECAY_RATE} 必须 >0`)
  if (HEALTH_RECOVERY_RATE <= 0) r.addError('HEALTH_RECOVERY_POS', `HEALTH_RECOVERY_RATE=${HEALTH_RECOVERY_RATE} 必须 >0`)

  if (HUNGER_DECAY_RATE > 10) r.addWarning('HUNGER_DECAY_FAST', `HUNGER_DECAY_RATE=${HUNGER_DECAY_RATE} 过快`)
  if (HEALTH_RECOVERY_RATE > 5) r.addWarning('HEALTH_RECOVERY_FAST', `HEALTH_RECOVERY_RATE=${HEALTH_RECOVERY_RATE} 恢复过快`)

  const approxHungerDepleteSec = ATTR_MAX / HUNGER_DECAY_RATE
  if (approxHungerDepleteSec < 20) {
    r.addWarning('HUNGER_TOO_FAST', `估算完全饥饿时间约 ${approxHungerDepleteSec.toFixed(0)} 秒, 可能过短`)
  } else if (approxHungerDepleteSec > 500) {
    r.addWarning('HUNGER_TOO_SLOW', `估算完全饥饿时间约 ${approxHungerDepleteSec.toFixed(0)} 秒, 可能过长`)
  }
  r.addInfo('HUNGER_TIME', `估算饥饿到 0 需约 ${approxHungerDepleteSec.toFixed(0)} 秒`)

  if (DAY_DURATION < 10000) r.addError('DAY_TOO_SHORT', `DAY_DURATION=${DAY_DURATION}ms < 10s`)
  if (DAY_DURATION > 10 * 60 * 1000) r.addWarning('DAY_TOO_LONG', `DAY_DURATION=${DAY_DURATION}ms > 10min`)
  r.addInfo('DAY_LENGTH', `1 天 = ${(DAY_DURATION / 1000).toFixed(1)} 秒`)

  if (INITIAL_FOOD < 0) r.addError('INITIAL_FOOD_NEG', `INITIAL_FOOD=${INITIAL_FOOD} 不能为负`)
  if (INITIAL_FOOD === 0) r.addWarning('INITIAL_FOOD_ZERO', '初始食物为 0, 开局可能很困难')
  if (INITIAL_FOOD > 500) r.addWarning('INITIAL_FOOD_HIGH', `INITIAL_FOOD=${INITIAL_FOOD} 开局资源过多`)

  if (MIN_EGGS < 1) r.addError('MIN_EGGS_LOW', `MIN_EGGS=${MIN_EGGS} 至少为 1`)
  if (MAX_EGGS < MIN_EGGS) r.addError('MAX_EGGS_ORDER', `MAX_EGGS(${MAX_EGGS}) < MIN_EGGS(${MIN_EGGS})`)
  if (MAX_EGGS > 10) r.addWarning('MAX_EGGS_HIGH', `MAX_EGGS=${MAX_EGGS} 过多`)

  if (MAX_BREEDING_ROUNDS < 0) r.addError('BREEDING_ROUNDS_NEG', `MAX_BREEDING_ROUNDS=${MAX_BREEDING_ROUNDS} 不能为负`)
  if (MAX_BREEDING_ROUNDS > 10) r.addWarning('BREEDING_ROUNDS_HIGH', `MAX_BREEDING_ROUNDS=${MAX_BREEDING_ROUNDS} 过多`)

  r.addInfo('EGG_BREEDING', `蛋数: ${MIN_EGGS}~${MAX_EGGS}, 繁殖上限: ${MAX_BREEDING_ROUNDS} 窝`)
  return r.finish()
}

export const validateStageConfig = (): ValidationResult => {
  const r = createResult('配置: 成长阶段配置 (Stage Config)')

  const stages: GrowthStage[] = ['egg', 'chick', 'juvenile', 'subadult', 'adult']
  const stageDurKeys = Object.keys(STAGE_DURATION)

  if (stageDurKeys.includes('adult')) {
    r.addWarning('STAGE_ADULT_DUR', 'adult 不应在 STAGE_DURATION 中 (已停止成长)')
  }

  const nonAdultStages = stages.filter(s => s !== 'adult')
  nonAdultStages.forEach(s => {
    if (!(s in STAGE_DURATION)) {
      r.addError('STAGE_DURATION_MISSING', `STAGE_DURATION 缺少 ${s}`)
      return
    }
    const d = (STAGE_DURATION as Record<string, number>)[s]
    if (d <= 0) r.addError(`DUR_NONPOS_${s}`, `STAGE_DURATION.${s} = ${d} 必须 >0`)
    if (d > 30) r.addWarning(`DUR_LONG_${s}`, `STAGE_DURATION.${s} = ${d} 天, 可能过长`)
  })

  stages.forEach(s => {
    if (!(s in STAGE_NAMES)) r.addError('STAGE_NAMES_MISSING', `STAGE_NAMES 缺少 ${s}`)
    if (!(s in STAGE_EMOJI)) r.addError('STAGE_EMOJI_MISSING', `STAGE_EMOJI 缺少 ${s}`)
  })

  const stagesNeedFood = stages.filter(s => s !== 'egg')
  stagesNeedFood.forEach(s => {
    if (!(s in FOOD_NEED_MULTIPLIER)) {
      r.addError('FOOD_MULT_MISSING', `FOOD_NEED_MULTIPLIER 缺少 ${s}`)
      return
    }
    const m = (FOOD_NEED_MULTIPLIER as Record<string, number>)[s]
    if (m <= 0) r.addError(`FOOD_MULT_POS_${s}`, `FOOD_NEED_MULTIPLIER.${s} = ${m} 必须 >0`)
  })

  r.addInfo('STAGE_SUMMARY', `阶段: ${stages.join(' → ')}, 无食物消耗: egg`)
  return r.finish()
}

export const validateBerryConfig = (): ValidationResult => {
  const r = createResult('配置: 浆果系统配置 (Berry Config)')

  const types: BerryType[] = ['red', 'blue', 'golden']

  if (BERRY_SPAWN_INTERVAL < 500) r.addError('SPAWN_TOO_FAST', `BERRY_SPAWN_INTERVAL=${BERRY_SPAWN_INTERVAL}ms 太快`)
  if (BERRY_SPAWN_INTERVAL > 60000) r.addWarning('SPAWN_TOO_SLOW', `BERRY_SPAWN_INTERVAL=${BERRY_SPAWN_INTERVAL}ms >60s`)

  if (BERRY_MAX_COUNT < 1) r.addError('MAX_BERRIES_LOW', `BERRY_MAX_COUNT=${BERRY_MAX_COUNT} 至少为 1`)
  if (BERRY_MAX_COUNT > 50) r.addWarning('MAX_BERRIES_HIGH', `BERRY_MAX_COUNT=${BERRY_MAX_COUNT} 数量过多`)

  if (BERRY_LIFETIME < BERRY_SPAWN_INTERVAL * 2) {
    r.addWarning('BERRY_LIFETIME_SHORT', `BERRY_LIFETIME(${BERRY_LIFETIME}ms) < 2x SPAWN_INTERVAL, 可能经常无浆果`)
  }
  if (BERRY_LIFETIME > 5 * 60 * 1000) {
    r.addWarning('BERRY_LIFETIME_LONG', `BERRY_LIFETIME=${BERRY_LIFETIME}ms >5min`)
  }

  types.forEach(t => {
    if (!(t in BERRY_VALUES)) r.addError('BERRY_VALUE_MISSING', `BERRY_VALUES 缺少 ${t}`)
    else {
      const v = BERRY_VALUES[t]
      if (v <= 0) r.addError(`BERRY_VALUE_POS_${t}`, `BERRY_VALUES.${t} = ${v} 必须 >0`)
    }
    if (!(t in BERRY_COLORS)) r.addWarning('BERRY_COLOR_MISSING', `BERRY_COLORS 缺少 ${t}`)
    if (!(t in BERRY_EMOJI)) r.addWarning('BERRY_EMOJI_MISSING', `BERRY_EMOJI 缺少 ${t}`)
  })

  if (BERRY_VALUES.red >= BERRY_VALUES.blue) {
    r.addWarning('BERRY_VALUE_ORDER', `BERRY_VALUES.red(${BERRY_VALUES.red}) 应 < blue(${BERRY_VALUES.blue})`)
  }
  if (BERRY_VALUES.blue >= BERRY_VALUES.golden) {
    r.addWarning('BERRY_VALUE_ORDER2', `BERRY_VALUES.blue(${BERRY_VALUES.blue}) 应 < golden(${BERRY_VALUES.golden})`)
  }

  r.addInfo('BERRY_SUMMARY', `每 ${(BERRY_SPAWN_INTERVAL / 1000).toFixed(1)}s 生成, 最多 ${BERRY_MAX_COUNT} 个, 存活 ${(BERRY_LIFETIME / 1000).toFixed(0)}s`)
  return r.finish()
}

export const validateWeatherConfig = (): ValidationResult => {
  const r = createResult('配置: 天气系统配置 (Weather Config)')

  const weathers: Weather[] = ['sunny', 'rainy', 'snowy', 'stormy']

  if (WEATHER_CHANGE_INTERVAL < 5000) {
    r.addError('WEATHER_CHANGE_FAST', `WEATHER_CHANGE_INTERVAL=${WEATHER_CHANGE_INTERVAL}ms < 5s 太频繁`)
  }
  if (WEATHER_CHANGE_INTERVAL > 10 * 60 * 1000) {
    r.addWarning('WEATHER_CHANGE_SLOW', `WEATHER_CHANGE_INTERVAL=${WEATHER_CHANGE_INTERVAL}ms > 10min`)
  }

  weathers.forEach(w => {
    if (!(w in WEATHER_EFFECTS)) {
      r.addError('WEATHER_EFFECT_MISSING', `WEATHER_EFFECTS 缺少 ${w}`)
      return
    }
    const eff = (WEATHER_EFFECTS as Record<string, { hungerMod: number; fearMod: number; healthMod: number; awayChance?: number; sickChance?: number }>)[w]
    if (eff.hungerMod <= 0) r.addError(`HUNGER_MOD_POS_${w}`, `hungerMod(${w})=${eff.hungerMod} 必须 >0`)
    if (eff.fearMod <= 0) r.addError(`FEAR_MOD_POS_${w}`, `fearMod(${w})=${eff.fearMod} 必须 >0`)
    if (eff.healthMod <= 0) r.addError(`HEALTH_MOD_POS_${w}`, `healthMod(${w})=${eff.healthMod} 必须 >0`)
    if (eff.awayChance !== undefined && (eff.awayChance < 0 || eff.awayChance > 1)) {
      r.addError(`AWAY_CHANCE_RANGE_${w}`, `awayChance(${w})=${eff.awayChance} 应在 [0,1]`)
    }
    if (eff.sickChance !== undefined && (eff.sickChance < 0 || eff.sickChance > 1)) {
      r.addError(`SICK_CHANCE_RANGE_${w}`, `sickChance(${w})=${eff.sickChance} 应在 [0,1]`)
    }
    if (!(w in WEATHER_NAMES)) r.addWarning('WEATHER_NAMES_MISSING', `WEATHER_NAMES 缺少 ${w}`)
    if (!(w in WEATHER_COLORS)) r.addWarning('WEATHER_COLORS_MISSING', `WEATHER_COLORS 缺少 ${w}`)
  })

  const sunny = WEATHER_EFFECTS.sunny
  Object.entries(WEATHER_EFFECTS).forEach(([w, eff]) => {
    if (w === 'sunny') return
    if (eff.hungerMod < sunny.hungerMod) {
      r.addWarning(`HUNGER_MOD_SUNNY_${w}`, `${w}.hungerMod=${eff.hungerMod} < sunny(${sunny.hungerMod}), 非好天气应更容易饿`)
    }
    if (eff.fearMod < sunny.fearMod) {
      r.addWarning(`FEAR_MOD_SUNNY_${w}`, `${w}.fearMod=${eff.fearMod} < sunny(${sunny.fearMod})`)
    }
    if (eff.healthMod > sunny.healthMod) {
      r.addWarning(`HEALTH_MOD_SUNNY_${w}`, `${w}.healthMod=${eff.healthMod} > sunny(${sunny.healthMod}), 非好天气不应恢复更快`)
    }
  })

  r.addInfo('WEATHER_SUMMARY', `共 ${weathers.length} 种天气, 每 ${(WEATHER_CHANGE_INTERVAL / 1000).toFixed(0)}s 可能变化`)
  return r.finish()
}

export const validatePersonalityConfig = (): ValidationResult => {
  const r = createResult('配置: 性格系统配置 (Personality Config)')

  const personalities: Personality[] = ['bold', 'shy', 'gentle', 'curious', 'stubborn']

  personalities.forEach(p => {
    if (!(p in PERSONALITY_NAMES)) r.addError('PERSONALITY_NAME_MISSING', `PERSONALITY_NAMES 缺少 ${p}`)
    if (!(p in PERSONALITY_EMOJI)) r.addWarning('PERSONALITY_EMOJI_MISSING', `PERSONALITY_EMOJI 缺少 ${p}`)
  })

  if (BIRD_NAMES.length < 10) {
    r.addWarning('BIRD_NAMES_FEW', `BIRD_NAMES 仅有 ${BIRD_NAMES.length} 个, 建议 >=20`)
  }

  const uniqueNames = new Set(BIRD_NAMES)
  if (uniqueNames.size !== BIRD_NAMES.length) {
    r.addError('BIRD_NAMES_DUP', `BIRD_NAMES 存在重复 (${BIRD_NAMES.length} vs ${uniqueNames.size})`)
  }

  r.addInfo('PERSONALITY_SUMMARY', `${personalities.length} 种性格, ${BIRD_NAMES.length} 个名字备选`)
  return r.finish()
}

export const validateBalanceRules = (): ValidationResult => {
  const r = createResult('配置: 数值平衡性检查 (Balance Rules)')

  const foodPerDayPerBird = (HUNGER_DECAY_RATE * (FOOD_NEED_MULTIPLIER as Record<string, number>)['chick'] * (DAY_DURATION / 1000))
  const approxBerryPerDay = (DAY_DURATION / BERRY_SPAWN_INTERVAL)
  const avgBerryValue = (BERRY_VALUES.red * 0.5 + BERRY_VALUES.blue * 0.33 + BERRY_VALUES.golden * 0.17)
  const dailyFoodGain = approxBerryPerDay * avgBerryValue
  const sustainableBirds = dailyFoodGain / foodPerDayPerBird

  r.addInfo('BALANCE_ESTIMATE', `估算: 每日食物≈${dailyFoodGain.toFixed(0)}, 单只雏鸟消耗≈${foodPerDayPerBird.toFixed(0)}, 可养活≈${sustainableBirds.toFixed(1)}只`)

  if (sustainableBirds < MIN_EGGS * 0.5) {
    r.addWarning('BALANCE_TIGHT', `食物资源紧缺: 可养${sustainableBirds.toFixed(1)}只 < 开局蛋数下限${MIN_EGGS}的 50%`)
  } else if (sustainableBirds > MAX_EGGS * 5) {
    r.addWarning('BALANCE_LOOSE', `食物资源过剩: 可养${sustainableBirds.toFixed(1)}只 >> 开局蛋数上限${MAX_EGGS}`)
  }

  const totalGrowthDays = Object.values(STAGE_DURATION).reduce((s, n) => s + n, 0)
  const totalGrowthMs = totalGrowthDays * DAY_DURATION
  r.addInfo('GROWTH_TIME', `从蛋到成鸟约 ${totalGrowthDays} 天 = ${(totalGrowthMs / 1000).toFixed(0)} 秒`)

  if (totalGrowthDays > 30) {
    r.addWarning('GROWTH_TOO_LONG', `总成长时间 ${totalGrowthDays} 天, 可能过长`)
  } else if (totalGrowthDays < 3) {
    r.addWarning('GROWTH_TOO_FAST', `总成长时间 ${totalGrowthDays} 天, 可能过短`)
  }

  return r.finish()
}

export const runConstantsValidators = (): ValidationResult[] => [
  validateNumericConstants(),
  validateStageConfig(),
  validateBerryConfig(),
  validateWeatherConfig(),
  validatePersonalityConfig(),
  validateBalanceRules(),
]
