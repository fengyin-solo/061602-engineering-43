import { createResult, type ValidationResult } from './shared'
import type {
  GameState, Bird, Berry, GamePhase, GrowthStage, Weather, Personality, BerryType,
} from '../src/types/game'
import {
  ATTR_MIN, ATTR_MAX, DEATH_THRESHOLD, MIN_EGGS, MAX_EGGS, MAX_BREEDING_ROUNDS,
  BERRY_VALUES, BERRY_MAX_COUNT,
} from '../src/utils/constants'

const VALID_PHASES: GamePhase[] = ['start', 'playing', 'breeding', 'ended']
const VALID_STAGES: GrowthStage[] = ['egg', 'chick', 'juvenile', 'subadult', 'adult']
const VALID_WEATHERS: Weather[] = ['sunny', 'rainy', 'snowy', 'stormy']
const VALID_PERSONALITIES: Personality[] = ['bold', 'shy', 'gentle', 'curious', 'stubborn']
const VALID_BERRY_TYPES: BerryType[] = ['red', 'blue', 'golden']

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const isInteger = (v: unknown): v is number => isNumber(v) && Number.isInteger(v)
const isString = (v: unknown): v is string => typeof v === 'string'
const isBoolean = (v: unknown): v is boolean => typeof v === 'boolean'
const isEnum = <T>(v: unknown, values: readonly T[]): v is T => values.includes(v as T)
const inRange = (v: number, min: number, max: number) => v >= min && v <= max

export const validateGameState = (data: unknown): ValidationResult => {
  const r = createResult('存档数据完整性 (GameState Schema)')

  if (!isRecord(data)) {
    r.addError('STATE_NOT_OBJECT', '存档不是有效对象', 'state')
    return r.finish()
  }

  const state = data as Record<string, unknown>
  const path = (p: string) => `state.${p}`

  if (!isEnum(state.phase, VALID_PHASES)) {
    r.addError('INVALID_PHASE', `phase 无效: ${String(state.phase)}`, path('phase'))
  }
  if (!isInteger(state.day) || state.day < 1) {
    r.addError('INVALID_DAY', `day 必须是 >=1 的整数, 实际: ${String(state.day)}`, path('day'))
  }
  if (!isNumber(state.dayProgress) || !inRange(state.dayProgress, 0, 2)) {
    r.addWarning('INVALID_DAY_PROGRESS', `dayProgress 应在 [0,2), 实际: ${state.dayProgress}`, path('dayProgress'))
  }
  if (!isEnum(state.currentWeather, VALID_WEATHERS)) {
    r.addError('INVALID_WEATHER', `currentWeather 无效: ${String(state.currentWeather)}`, path('currentWeather'))
  }
  if (!isInteger(state.nextWeatherChangeAt) || state.nextWeatherChangeAt < 0) {
    r.addError('INVALID_WEATHER_TIMESTAMP', 'nextWeatherChangeAt 必须是有效时间戳', path('nextWeatherChangeAt'))
  }
  if (!isInteger(state.foodStock) || state.foodStock < 0) {
    r.addError('INVALID_FOOD', `foodStock 必须 >=0, 实际: ${state.foodStock}`, path('foodStock'))
  }
  if (!isInteger(state.totalHatched) || state.totalHatched < 0) {
    r.addError('INVALID_TOTAL_HATCHED', 'totalHatched 必须 >=0', path('totalHatched'))
  }
  if (!isInteger(state.totalDied) || state.totalDied < 0) {
    r.addError('INVALID_TOTAL_DIED', 'totalDied 必须 >=0', path('totalDied'))
  }
  if (!isInteger(state.breedingCount) || state.breedingCount < 0) {
    r.addError('INVALID_BREEDING_COUNT', 'breedingCount 必须 >=0', path('breedingCount'))
  }
  if (!isInteger(state.maxBreedingRounds) || state.maxBreedingRounds !== MAX_BREEDING_ROUNDS) {
    r.addWarning('MAX_BREEDING_MISMATCH', `maxBreedingRounds=${state.maxBreedingRounds} 与常量不一致(${MAX_BREEDING_ROUNDS})`, path('maxBreedingRounds'))
  }

  if (state.totalHatched > 0 && state.totalHatched < state.totalDied) {
    r.addError('HATCHED_VS_DIED', `totalHatched(${state.totalHatched}) < totalDied(${state.totalDied})`, path('totalHatched'))
  }
  if (isInteger(state.breedingCount) && state.breedingCount > state.maxBreedingRounds as number) {
    r.addError('BREEDING_EXCEED_MAX', `breedingCount(${state.breedingCount}) > maxBreedingRounds(${state.maxBreedingRounds})`, path('breedingCount'))
  }

  if (!Array.isArray(state.birds)) {
    r.addError('BIRDS_NOT_ARRAY', 'birds 不是数组', path('birds'))
  } else {
    validateBirds(state.birds, r)
  }

  if (!Array.isArray(state.berries)) {
    r.addError('BERRIES_NOT_ARRAY', 'berries 不是数组', path('berries'))
  } else {
    validateBerries(state.berries, r)
  }

  if (!Array.isArray(state.eventLog)) {
    r.addWarning('EVENTLOG_NOT_ARRAY', 'eventLog 不是数组', path('eventLog'))
  }

  if (state.phase === 'ended' && state.score === undefined) {
    r.addWarning('ENDED_WITHOUT_SCORE', 'phase=ended 但缺少 score', path('score'))
  }

  return r.finish()
}

const validateBirds = (birds: unknown[], r: ReturnType<typeof createResult>) => {
  const ids = new Set<string>()
  const path = (i: number, p: string) => `state.birds[${i}].${p}`

  if (birds.length === 0) {
    r.addInfo('NO_BIRDS', 'birds 数组为空')
  }

  let eggCount = 0
  let nonEggAliveCount = 0

  birds.forEach((bird, i) => {
    if (!isRecord(bird)) {
      r.addError('BIRD_NOT_OBJECT', `第${i}只鸟不是对象`, `state.birds[${i}]`)
      return
    }
    const b = bird as Record<string, unknown>

    if (!isString(b.id) || b.id.length === 0) {
      r.addError('BIRD_ID_INVALID', `缺少有效 id`, path(i, 'id'))
    } else if (ids.has(b.id)) {
      r.addError('BIRD_ID_DUPLICATE', `id 重复: ${b.id}`, path(i, 'id'))
    } else {
      ids.add(b.id)
    }

    if (!isString(b.name) || b.name.length === 0) {
      r.addError('BIRD_NAME_INVALID', `缺少有效 name`, path(i, 'name'))
    }

    if (!isEnum(b.stage, VALID_STAGES)) {
      r.addError('BIRD_STAGE_INVALID', `stage 无效: ${String(b.stage)}`, path(i, 'stage'))
    } else if (b.stage === 'egg') {
      eggCount++
    } else if (!b.isDead) {
      nonEggAliveCount++
    }

    if (!isNumber(b.stageProgress) || b.stageProgress < 0) {
      r.addWarning('BIRD_STAGE_PROGRESS', `stageProgress 应为 >=0`, path(i, 'stageProgress'))
    }

    if (!isNumber(b.hunger) || !inRange(b.hunger, ATTR_MIN, ATTR_MAX)) {
      r.addError('BIRD_HUNGER_OOB', `hunger=${b.hunger} 不在 [${ATTR_MIN},${ATTR_MAX}]`, path(i, 'hunger'))
    }
    if (!isNumber(b.fear) || !inRange(b.fear, ATTR_MIN, ATTR_MAX)) {
      r.addError('BIRD_FEAR_OOB', `fear=${b.fear} 不在 [${ATTR_MIN},${ATTR_MAX}]`, path(i, 'fear'))
    }
    if (!isNumber(b.health) || !inRange(b.health, ATTR_MIN, ATTR_MAX)) {
      r.addError('BIRD_HEALTH_OOB', `health=${b.health} 不在 [${ATTR_MIN},${ATTR_MAX}]`, path(i, 'health'))
    }

    if (!isBoolean(b.isDead)) {
      r.addError('BIRD_ISDEAD_TYPE', 'isDead 不是 boolean', path(i, 'isDead'))
    }

    if (b.isDead && isNumber(b.health) && b.health > DEATH_THRESHOLD) {
      r.addWarning('BIRD_DEAD_HEALTH', `标记死亡但 health=${b.health} > DEATH_THRESHOLD(${DEATH_THRESHOLD})`, path(i, 'health'))
    }

    if (b.stage !== 'egg' && !isEnum(b.personality, VALID_PERSONALITIES)) {
      r.addWarning('BIRD_PERSONALITY', `非蛋阶段 personality 无效: ${String(b.personality)}`, path(i, 'personality'))
    }

    if (!isInteger(b.feedingCount) || b.feedingCount < 0) {
      r.addWarning('BIRD_FEEDING_COUNT', 'feedingCount 应为 >=0 的整数', path(i, 'feedingCount'))
    }

    if (b.stage === 'egg') {
      if (!isInteger(b.hatchDuration) || b.hatchDuration <= 0) {
        r.addWarning('BIRD_HATCH_DURATION', 'hatchDuration 应为正整数', path(i, 'hatchDuration'))
      }
      if (!isNumber(b.hatchTimeLeft)) {
        r.addWarning('BIRD_HATCH_TIMELEFT', 'hatchTimeLeft 缺失', path(i, 'hatchTimeLeft'))
      }
    }
  })

  if (isInteger(birds[0] as unknown) && (eggCount > 0) && (birds.length - eggCount > 0)) {
    r.addInfo('BIRD_MIX_STAGES', `蛋=${eggCount}, 已孵化=${birds.length - eggCount}`)
  }
}

const validateBerries = (berries: unknown[], r: ReturnType<typeof createResult>) => {
  const ids = new Set<string>()
  const path = (i: number, p: string) => `state.berries[${i}].${p}`

  if (berries.length > BERRY_MAX_COUNT) {
    r.addWarning('BERRY_EXCEED_MAX', `浆果数=${berries.length} > BERRY_MAX_COUNT(${BERRY_MAX_COUNT})`)
  }

  berries.forEach((berry, i) => {
    if (!isRecord(berry)) {
      r.addError('BERRY_NOT_OBJECT', `第${i}个浆果不是对象`, `state.berries[${i}]`)
      return
    }
    const b = berry as Record<string, unknown>

    if (!isString(b.id) || b.id.length === 0) {
      r.addError('BERRY_ID_INVALID', `缺少有效 id`, path(i, 'id'))
    } else if (ids.has(b.id)) {
      r.addError('BERRY_ID_DUPLICATE', `id 重复: ${b.id}`, path(i, 'id'))
    } else {
      ids.add(b.id)
    }

    if (!isEnum(b.type, VALID_BERRY_TYPES)) {
      r.addError('BERRY_TYPE_INVALID', `type 无效: ${String(b.type)}`, path(i, 'type'))
    }

    if (isEnum(b.type, VALID_BERRY_TYPES)) {
      const expected = BERRY_VALUES[b.type]
      if (isInteger(b.value) && b.value !== expected) {
        r.addWarning('BERRY_VALUE_MISMATCH', `type=${b.type} 的 value=${b.value} != ${expected}`, path(i, 'value'))
      }
    }

    if (!isNumber(b.x) || !inRange(b.x, 0, 100)) {
      r.addWarning('BERRY_POS_X', `x=${b.x} 不在 [0,100]`, path(i, 'x'))
    }
    if (!isNumber(b.y) || !inRange(b.y, 0, 100)) {
      r.addWarning('BERRY_POS_Y', `y=${b.y} 不在 [0,100]`, path(i, 'y'))
    }

    if (!isInteger(b.spawnedAt) || b.spawnedAt < 0) {
      r.addWarning('BERRY_SPAWNED_AT', `spawnedAt 无效: ${b.spawnedAt}`, path(i, 'spawnedAt'))
    }
  })
}

export const validateArchiveRoundtrip = (
  original: GameState,
  serialized: string,
  deserialized: GameState,
): ValidationResult => {
  const r = createResult('存档序列化往返一致性 (JSON Roundtrip)')

  try {
    const origStr = JSON.stringify(original)
    const reSer = JSON.stringify(deserialized)

    if (origStr.length === 0) {
      r.addError('EMPTY_ORIG', '原始数据序列化后为空')
      return r.finish()
    }
    if (serialized.length === 0) {
      r.addError('EMPTY_SER', '提供的 serialized 为空')
      return r.finish()
    }

    const origParsed = JSON.parse(origStr)
    const deserParsed = JSON.parse(reSer)

    const compareKeys = <T extends Record<string, unknown>>(a: T, b: T, prefix: string) => {
      const keys = new Set([...Object.keys(a), ...Object.keys(b)])
      keys.forEach(k => {
        const pa = `${prefix}.${k}`
        const va = a[k]
        const vb = b[k]
        if (typeof va !== typeof vb) {
          r.addError('RT_TYPE_MISMATCH', `类型不一致 ${pa}: ${typeof va} vs ${typeof vb}`, pa)
          return
        }
        if (isRecord(va) && isRecord(vb)) {
          compareKeys(va, vb, pa)
        } else if (Array.isArray(va) && Array.isArray(vb)) {
          if (va.length !== vb.length) {
            r.addError('RT_ARRAY_LEN', `数组长度不一致 ${pa}: ${va.length} vs ${vb.length}`, pa)
            return
          }
          va.forEach((_, i) => {
            const ai = va[i]
            const bi = vb[i]
            if (isRecord(ai) && isRecord(bi)) {
              compareKeys(ai, bi, `${pa}[${i}]`)
            } else if (JSON.stringify(ai) !== JSON.stringify(bi)) {
              r.addWarning('RT_ARRAY_ITEM', `数组项不一致 ${pa}[${i}]`, `${pa}[${i}]`)
            }
          })
        } else if (va !== vb && k !== 'nextWeatherChangeAt' && k !== 'spawnedAt' && k !== 'lastFedAt' && k !== 'awayUntil' && k !== 'sickUntil') {
          if (typeof va === 'number' && typeof vb === 'number' && Math.abs(va - vb) < 1e-6) {
            return
          }
          r.addWarning('RT_VALUE_MISMATCH', `值不一致 ${pa}: ${String(va)} vs ${String(vb)}`, pa)
        }
      })
    }

    compareKeys(origParsed, deserParsed, 'state')
  } catch (e) {
    r.addError('RT_EXCEPTION', `往返校验异常: ${(e as Error).message}`, undefined, e)
  }

  return r.finish()
}

export const validateArchiveBoundaries = (state: GameState): ValidationResult => {
  const r = createResult('存档业务边界规则 (Business Boundaries)')

  if (state.phase === 'start' && state.birds.length > 0) {
    r.addWarning('START_WITH_BIRDS', 'phase=start 但 birds 非空')
  }

  if (state.phase === 'playing' || state.phase === 'breeding') {
    const aliveNonEgg = state.birds.filter(b => !b.isDead && b.stage !== 'egg').length
    const eggs = state.birds.filter(b => b.stage === 'egg').length
    if (state.birds.length === 0) {
      r.addWarning('PLAYING_NO_BIRDS', '游戏中但 birds 为空')
    }
    if (aliveNonEgg + eggs === 0 && state.birds.length > 0) {
      r.addWarning('PLAYING_ALL_DEAD', '游戏中但所有鸟死亡, 应进入 ended')
    }
  }

  const deadBirds = state.birds.filter(b => b.isDead)
  if (deadBirds.length !== state.totalDied) {
    r.addWarning('DEAD_COUNT_MISMATCH', `birds.isDead=true 有 ${deadBirds.length} 只, 但 totalDied=${state.totalDied}`, 'state.totalDied')
  }

  const hatchedNonEgg = state.birds.filter(b => b.stage !== 'egg')
  if (hatchedNonEgg.length > state.totalHatched) {
    r.addError('HATCHED_COUNT_UNDERFLOW', `非蛋阶段鸟(${hatchedNonEgg.length}) > totalHatched(${state.totalHatched})`, 'state.totalHatched')
  }

  if (state.berries.some(b => !(b.type in BERRY_VALUES))) {
    r.addError('BERRY_TYPE_KEYS', '存在未定义的浆果类型')
  }

  const eggStage = state.birds.filter(b => b.stage === 'egg')
  if (state.phase === 'start' && eggStage.length > 0) {
    // 正常
  } else if (state.phase === 'playing' || state.phase === 'breeding') {
    if (eggStage.length > MAX_EGGS * (MAX_BREEDING_ROUNDS + 1)) {
      r.addWarning('EGG_TOO_MANY', `蛋数量异常: ${eggStage.length}`)
    }
  }

  if (state.foodStock > 99999) {
    r.addWarning('FOOD_TOO_LARGE', `foodStock 异常大: ${state.foodStock}`)
  }

  return r.finish()
}

export const runArchiveValidators = (sampleState?: GameState): ValidationResult[] => {
  const results: ValidationResult[] = []

  if (sampleState) {
    results.push(validateGameState(sampleState))
    results.push(validateArchiveBoundaries(sampleState))

    try {
      const ser = JSON.stringify(sampleState)
      const deser = JSON.parse(ser) as GameState
      results.push(validateArchiveRoundtrip(sampleState, ser, deser))
    } catch (e) {
      const r = createResult('存档序列化往返一致性 (JSON Roundtrip)')
      r.addError('SER_EXCEPTION', `序列化异常: ${(e as Error).message}`, undefined, e)
      results.push(r.finish())
    }
  }

  const syntheticState = buildSyntheticState()
  results.push(validateGameState(syntheticState))
  results.push(validateArchiveBoundaries(syntheticState))

  return results
}

const buildSyntheticState = (): GameState => ({
  phase: 'playing',
  day: 5,
  dayProgress: 0.42,
  currentWeather: 'rainy',
  nextWeatherChangeAt: Date.now() + 10000,
  foodStock: 120,
  birds: [
    {
      id: 'bird1',
      name: '毛毛',
      stage: 'adult',
      stageProgress: 0.8,
      hunger: 72,
      fear: 25,
      health: 88,
      personality: 'bold',
      hatchDuration: 25000,
      hatchTimeLeft: 0,
      isAway: false,
      isSick: false,
      isDead: false,
      feedingCount: 18,
      lastFedAt: Date.now() - 5000,
    },
    {
      id: 'bird2',
      name: '豆豆',
      stage: 'chick',
      stageProgress: 0.3,
      hunger: 55,
      fear: 40,
      health: 80,
      personality: 'shy',
      hatchDuration: 30000,
      hatchTimeLeft: 0,
      isAway: false,
      isSick: false,
      isDead: false,
      feedingCount: 6,
      lastFedAt: Date.now() - 8000,
      justHatched: true,
    },
  ],
  berries: [
    { id: 'b1', x: 25, y: 60, value: 10, type: 'red', spawnedAt: Date.now() - 2000 },
    { id: 'b2', x: 70, y: 35, value: 15, type: 'blue', spawnedAt: Date.now() - 5000 },
  ],
  totalHatched: 2,
  totalDied: 0,
  breedingCount: 0,
  maxBreedingRounds: MAX_BREEDING_ROUNDS,
  eventLog: [
    { id: 'e1', message: '测试开始', type: 'info', timestamp: Date.now() - 60000 },
  ],
})

export const validateSampleMalformed = (): ValidationResult[] => {
  const results: ValidationResult[] = []

  const badState = {
    phase: 'invalid',
    day: -1,
    dayProgress: -0.5,
    currentWeather: 'hurricane',
    nextWeatherChangeAt: 'not-a-number',
    foodStock: -5,
    birds: [
      { id: 'dup', stage: 'adult', hunger: 999, fear: -10, health: 200, isDead: 0, name: '' },
      { id: 'dup', stage: 'egg', personality: 'nonexistent', hunger: 50, fear: 50, health: 50, isDead: false, name: 'x' },
    ],
    berries: [{ id: 'x', type: 'purple', value: 999 }],
    totalHatched: 0,
    totalDied: 5,
    breedingCount: 10,
    maxBreedingRounds: 2,
    eventLog: {},
  } as unknown as GameState

  results.push(validateGameState(badState))
  return results
}
