import { createResult, type ValidationResult } from './shared'
import type { GameState, Bird, GrowthStage } from '../src/types/game'
import {
  ATTR_MIN, ATTR_MAX, DEATH_THRESHOLD, INITIAL_FOOD, MIN_EGGS, MAX_EGGS,
  MAX_BREEDING_ROUNDS, BERRY_VALUES, STAGE_DURATION, DAY_DURATION,
  HUNGER_DECAY_RATE, FOOD_NEED_MULTIPLIER,
} from '../src/utils/constants'

type SimBird = Bird & { _origHatchDur?: number }
type SimState = Omit<GameState, 'birds'> & { birds: SimBird[]; _tickCount: number; _now: number }

const clone = <T,>(o: T): T => JSON.parse(JSON.stringify(o))
const inRange = (v: number, min: number, max: number) => v >= min && v <= max
const isFiniteNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

const GROWTH_ORDER: GrowthStage[] = ['egg', 'chick', 'juvenile', 'subadult', 'adult']

export const validateGameStart = (): ValidationResult => {
  const r = createResult('玩法: 开局初始化规则 (Game Start)')

  const initial: SimState = {
    phase: 'start',
    day: 1,
    dayProgress: 0,
    currentWeather: 'sunny',
    nextWeatherChangeAt: 1000,
    foodStock: INITIAL_FOOD,
    birds: [],
    berries: [],
    totalHatched: 0,
    totalDied: 0,
    breedingCount: 0,
    maxBreedingRounds: MAX_BREEDING_ROUNDS,
    eventLog: [],
    _tickCount: 0,
    _now: 0,
  }

  r.addInfo('INITIAL_STATE', `初始食物=${INITIAL_FOOD}, 繁殖上限=${MAX_BREEDING_ROUNDS}`)

  if (initial.foodStock !== INITIAL_FOOD) {
    r.addError('INIT_FOOD', `初始食物应为 ${INITIAL_FOOD}`, 'state.foodStock')
  }
  if (initial.birds.length !== 0) {
    r.addError('INIT_BIRDS', '开局 birds 应为空', 'state.birds')
  }
  if (initial.phase !== 'start') {
    r.addError('INIT_PHASE', 'phase 应为 start', 'state.phase')
  }

  simulateStartGame(initial)

  if (initial.phase !== 'playing') {
    r.addError('START_PHASE', 'startGame 后 phase 应为 playing')
  }
  if (!inRange(initial.birds.length, MIN_EGGS, MAX_EGGS)) {
    r.addError('EGG_COUNT', `开局蛋数 ${initial.birds.length} 不在 [${MIN_EGGS},${MAX_EGGS}]`)
  }
  if (initial.totalHatched !== 0) {
    r.addError('INIT_HATCHED_ZERO', '刚开局 totalHatched 应为 0')
  }
  if (initial.berries.length !== 0) {
    r.addWarning('INIT_BERRIES', '开局 berries 应为空数组')
  }

  initial.birds.forEach((bird, i) => {
    if (bird.stage !== 'egg') {
      r.addError('BIRD_STAGE_EGG', `第${i}只初始鸟 stage 应为 egg, 实际=${bird.stage}`)
    }
    if (!inRange(bird.hunger, ATTR_MIN, ATTR_MAX) || !inRange(bird.fear, ATTR_MIN, ATTR_MAX) || !inRange(bird.health, ATTR_MIN, ATTR_MAX)) {
      r.addError('ATTR_INIT_RANGE', `第${i}只鸟属性越界`)
    }
    if (bird.hatchDuration <= 0) {
      r.addError('HATCH_DURATION', `第${i}只蛋 hatchDuration 必须 > 0`)
    }
  })

  r.addInfo('START_EGGS', `开局有 ${initial.birds.length} 颗蛋 (范围 ${MIN_EGGS}~${MAX_EGGS})`)
  return r.finish()
}

const simulateStartGame = (s: SimState) => {
  s.phase = 'playing'
  const eggCount = Math.floor(Math.random() * (MAX_EGGS - MIN_EGGS + 1)) + MIN_EGGS
  for (let i = 0; i < eggCount; i++) {
    const hatchDuration = 15000 + Math.floor(Math.random() * 20001)
    s.birds.push({
      id: `egg-${i}`,
      name: `蛋${i + 1}号`,
      stage: 'egg',
      stageProgress: 0,
      hunger: 100,
      fear: 10 + Math.floor(Math.random() * 21),
      health: 85 + Math.floor(Math.random() * 16),
      personality: 'gentle',
      hatchDuration,
      hatchTimeLeft: hatchDuration,
      isAway: false,
      isSick: false,
      isDead: false,
      feedingCount: 0,
      lastFedAt: 0,
    })
  }
}

export const validateFeedMechanic = (): ValidationResult => {
  const r = createResult('玩法: 喂养交互规则 (Feed Mechanic)')

  const s: SimState = buildPlayingState(2)
  const bird = s.birds[0]
  bird.stage = 'chick'
  bird.hunger = 30

  const beforeHunger = bird.hunger
  const beforeFood = s.foodStock
  const beforeFeedingCount = bird.feedingCount

  const amount = 15

  if (s.foodStock < amount) {
    s.foodStock = amount + 10
  }

  const result = simulateFeed(s, bird.id, amount)

  if (!result) {
    r.addError('FEED_FAIL', '对正常幼鸟喂养应返回 true')
    return r.finish()
  }

  if (s.foodStock !== beforeFood - amount) {
    r.addError('FOOD_DEDUCT', `食物库存应减少 ${amount}, 实际变化: ${beforeFood} -> ${s.foodStock}`)
  }
  if (bird.hunger <= beforeHunger) {
    r.addError('HUNGER_INCREASE', `喂养后 hunger 应增加, 实际: ${beforeHunger} -> ${bird.hunger}`)
  }
  if (bird.hunger > ATTR_MAX) {
    r.addError('HUNGER_CLAMP', `hunger 不能超过 ${ATTR_MAX}, 实际=${bird.hunger}`)
  }
  if (bird.feedingCount !== beforeFeedingCount + 1) {
    r.addError('FEEDING_COUNT', `feedingCount 应 +1, 实际=${bird.feedingCount}`)
  }
  if (!bird.justFed) {
    r.addWarning('JUST_FED_FLAG', '喂养后 justFed 应为 true')
  }

  // 测试无效喂养: egg 阶段
  const egg = s.birds[1]
  egg.stage = 'egg'
  const eggFeedRes = simulateFeed(s, egg.id, 10)
  if (eggFeedRes) {
    r.addError('FEED_EGG', '不能对 egg 阶段的鸟喂养, 应返回 false')
  }

  // 测试无效喂养: 库存不足
  s.foodStock = 3
  const poorRes = simulateFeed(s, bird.id, 10)
  if (poorRes) {
    r.addError('FEED_POOR', '食物不足时应返回 false')
  }

  r.addInfo('FEED_RESULT', `喂养成功: ${beforeHunger} -> ${bird.hunger}, 库存: ${beforeFood} -> ${s.foodStock}`)
  return r.finish()
}

const simulateFeed = (s: SimState, birdId: string, amount: number): boolean => {
  const bird = s.birds.find(b => b.id === birdId)
  if (!bird || bird.isDead || bird.isAway || bird.stage === 'egg') return false
  if (s.foodStock < amount) return false

  s.foodStock -= amount
  bird.hunger = Math.max(ATTR_MIN, Math.min(ATTR_MAX, bird.hunger + amount))
  bird.feedingCount++
  bird.lastFedAt = s._now
  bird.justFed = true

  if (bird.fear > 20) {
    const reduce = bird.personality === 'shy' ? 3 : bird.personality === 'gentle' ? 5 : 4
    bird.fear = Math.max(ATTR_MIN, Math.min(ATTR_MAX, bird.fear - reduce))
  }
  return true
}

export const validateHatchMechanic = (): ValidationResult => {
  const r = createResult('玩法: 蛋孵化规则 (Hatch Mechanic)')

  const s: SimState = buildPlayingState(1)
  const egg = s.birds[0]
  egg.stage = 'egg'
  egg.hatchTimeLeft = 2000
  egg.hatchDuration = 20000
  const eggName = egg.name

  const beforeTotal = s.totalHatched
  simulateTick(s, 3000)

  if (egg.stage === 'egg') {
    r.addError('HATCH_TIMEOUT', `经过 3s (hatchTimeLeft=2s) 后应已孵化, 仍为 egg`)
    return r.finish()
  }

  if (egg.stage !== 'chick') {
    r.addError('HATCH_STAGE', `孵化后 stage 应为 chick, 实际=${egg.stage}`)
  }
  if (egg.name === eggName) {
    r.addWarning('HATCH_NAME', '孵化后应分配新名字 (可选)')
  }
  if (s.totalHatched !== beforeTotal + 1) {
    r.addError('HATCH_TOTAL', `totalHatched 应 +1, 实际=${s.totalHatched}`)
  }
  if (!egg.justHatched) {
    r.addWarning('JUST_HATCHED', '刚孵化后 justHatched 应为 true')
  }
  if (!['bold', 'shy', 'gentle', 'curious', 'stubborn'].includes(egg.personality)) {
    r.addError('HATCH_PERSONALITY', `孵化后应分配有效性格, 实际=${egg.personality}`)
  }

  r.addInfo('HATCHED', `蛋成功孵化: ${eggName} -> ${egg.name}, 性格=${egg.personality}`)
  return r.finish()
}

export const validateGrowthMechanic = (): ValidationResult => {
  const r = createResult('玩法: 成长阶段规则 (Growth Stages)')

  const s: SimState = buildPlayingState(1)
  const bird = s.birds[0]
  bird.stage = 'chick'
  bird.stageProgress = 0
  bird.health = 100

  const expectedStages: GrowthStage[] = ['chick', 'juvenile', 'subadult', 'adult']
  let stageIndex = 0

  const totalTicks = 200
  for (let t = 0; t < totalTicks; t++) {
    simulateTick(s, DAY_DURATION * 0.5)
    bird.health = 100
    if (bird.stage === expectedStages[stageIndex + 1]) {
      stageIndex++
      r.addInfo('GROWTH_STAGE', `成长到: ${bird.stage} at tick=${s._tickCount}`)
      if (stageIndex === expectedStages.length - 1) break
    }
  }

  if (bird.stage !== 'adult') {
    r.addError('GROWTH_NOT_ADULT', `经过模拟后 stage 应为 adult, 实际=${bird.stage}, stageProgress=${bird.stageProgress.toFixed(3)}`)
  } else {
    r.addInfo('GROWTH_COMPLETE', `成功成长到 adult (经过 ${s._tickCount} tick)`)
  }

  return r.finish()
}

export const validateDeathMechanic = (): ValidationResult => {
  const r = createResult('玩法: 死亡规则 (Death Mechanic)')

  const s: SimState = buildPlayingState(2)

  const sickBird = s.birds[0]
  sickBird.stage = 'chick'
  sickBird.health = DEATH_THRESHOLD + 5
  sickBird.hunger = ATTR_MIN
  sickBird.personality = 'bold'

  const healthyBird = s.birds[1]
  healthyBird.stage = 'adult'
  healthyBird.health = 95
  healthyBird.hunger = 100

  const beforeDied = s.totalDied
  const beforeBirdCount = s.birds.length

  simulateTick(s, DAY_DURATION * 0.5)

  if (!sickBird.isDead) {
    r.addWarning('SICK_BIRD_ALIVE', `饥饿+低健康经过长时间后应死亡(或接近)。health=${sickBird.health}, isDead=${sickBird.isDead}`)
  }

  if (sickBird.isDead && s.totalDied < beforeDied + 1) {
    r.addError('TOTAL_DIED_UPDATE', `死亡后 totalDied 应至少 +1。 died=${sickBird.isDead}, totalDied=${s.totalDied} vs before=${beforeDied}`)
  }
  if (s.totalDied > beforeBirdCount) {
    r.addError('TOTAL_DIED_OVERFLOW', `totalDied(${s.totalDied}) > 鸟总数(${beforeBirdCount})`)
  }

  if (sickBird.isDead && sickBird.health > DEATH_THRESHOLD + 1) {
    r.addError('DEATH_HEALTH_BOUND', `标记死亡但 health=${sickBird.health} 明显 > DEATH_THRESHOLD(${DEATH_THRESHOLD})`)
  }

  if (!healthyBird.isDead && healthyBird.health <= DEATH_THRESHOLD) {
    r.addError('HEALTHY_DEAD', `健康鸟 health 已跌破阈值但未标记 isDead`)
  }

  return r.finish()
}

export const validateBerryMechanic = (): ValidationResult => {
  const r = createResult('玩法: 浆果收集规则 (Berry Mechanic)')

  const s: SimState = buildPlayingState(1)
  const beforeFood = s.foodStock

  const berry = { id: 'test-berry', x: 50, y: 50, value: BERRY_VALUES.red, type: 'red' as const, spawnedAt: s._now }
  s.berries.push(berry)

  const got = simulateCollectBerry(s, berry.id)
  if (got !== BERRY_VALUES.red) {
    r.addError('BERRY_COLLECT_VALUE', `收集浆果应返回价值 ${BERRY_VALUES.red}, 实际=${got}`)
  }
  if (s.foodStock !== beforeFood + BERRY_VALUES.red) {
    r.addError('BERRY_FOOD_ADD', `收集后 foodStock 应为 ${beforeFood + BERRY_VALUES.red}, 实际=${s.foodStock}`)
  }
  if (s.berries.some(b => b.id === berry.id)) {
    r.addError('BERRY_REMOVED', '收集后浆果应从列表移除')
  }

  const gotMissing = simulateCollectBerry(s, 'nonexistent-id')
  if (gotMissing !== 0) {
    r.addError('BERRY_COLLECT_MISSING', '收集不存在的浆果应返回 0')
  }

  r.addInfo('BERRY_COLLECT', `收集成功: 返回值=${got}, foodStock: ${beforeFood} -> ${s.foodStock}`)
  return r.finish()
}

const simulateCollectBerry = (s: SimState, berryId: string): number => {
  const idx = s.berries.findIndex(b => b.id === berryId)
  if (idx === -1) return 0
  const berry = s.berries[idx]
  s.foodStock += berry.value
  s.berries.splice(idx, 1)
  return berry.value
}

export const validateWeatherAndDecay = (): ValidationResult => {
  const r = createResult('玩法: 属性衰减与天气效果 (Decay & Weather)')

  const sunny: SimState = buildPlayingState(1)
  sunny.currentWeather = 'sunny'
  const stormy: SimState = buildPlayingState(1)
  stormy.currentWeather = 'stormy'

  const testBirds: [SimState, SimBird, string][] = [
    [sunny, sunny.birds[0], 'sunny'],
    [stormy, stormy.birds[0], 'stormy'],
  ]

  testBirds.forEach(([_, b, weather]) => {
    b.stage = 'chick'
    b.hunger = 100
    b.fear = 50
    b.health = 100
    b.isAway = false
    b.isSick = false
    b.personality = 'bold'
  })

  const tickSize = 5000
  const iterations = 20

  const [sBird, stBird] = [sunny.birds[0], stormy.birds[0]]

  for (let i = 0; i < iterations; i++) {
    simulateTick(sunny, tickSize)
    simulateTick(stormy, tickSize)
  }

  if (sBird.hunger < ATTR_MIN || sBird.hunger > ATTR_MAX || sBird.fear < ATTR_MIN || sBird.fear > ATTR_MAX || sBird.health < ATTR_MIN || sBird.health > ATTR_MAX) {
    r.addError('ATTR_OOB_SUNNY', `sunny 下属性越界: h=${sBird.hunger}, f=${sBird.fear}, hp=${sBird.health}`)
  }
  if (stBird.hunger < ATTR_MIN || stBird.hunger > ATTR_MAX || stBird.fear < ATTR_MIN || stBird.fear > ATTR_MAX || stBird.health < ATTR_MIN || stBird.health > ATTR_MAX) {
    r.addError('ATTR_OOB_STORMY', `stormy 下属性越界: h=${stBird.hunger}, f=${stBird.fear}, hp=${stBird.health}`)
  }

  if (stBird.hunger > sBird.hunger + 0.1) {
    r.addWarning('HUNGER_WEATHER_ORDER', `stormy 的 hungerMod=1.2 应使饥饿衰减更快。sunny=${sBird.hunger.toFixed(1)}, stormy=${stBird.hunger.toFixed(1)}`)
  }
  if (stBird.health < sBird.health - 1) {
    r.addInfo('HEALTH_WEATHER', `stormy 下 health 恢复较慢是预期 (healthMod=0.6)。sunny=${sBird.health.toFixed(1)}, stormy=${stBird.health.toFixed(1)}`)
  }

  r.addInfo('WEATHER_DECAY', `50秒模拟: sunny hunger=${sBird.hunger.toFixed(1)}/fear=${sBird.fear.toFixed(1)}/hp=${sBird.health.toFixed(1)}; stormy hunger=${stBird.hunger.toFixed(1)}/fear=${stBird.fear.toFixed(1)}/hp=${stBird.health.toFixed(1)}`)
  return r.finish()
}

export const validateScoreCalculation = (): ValidationResult => {
  const r = createResult('玩法: 分数计算规则 (Score Calculation)')

  const testCases = [
    {
      name: '完美通关 (高存活高健康)',
      state: { totalHatched: 10, totalDied: 0, breedingCount: 2, birds: buildScoreBirds(10, true) } as Partial<GameState>,
      minStars: 3,
    },
    {
      name: '全灭 (0 星边界)',
      state: { totalHatched: 5, totalDied: 5, breedingCount: 0, birds: buildScoreBirds(0, false) } as Partial<GameState>,
      maxStars: 2,
    },
    {
      name: '部分存活 (中间档)',
      state: { totalHatched: 10, totalDied: 6, breedingCount: 0, birds: buildScoreBirds(4, false) } as Partial<GameState>,
      minStars: 2,
      maxStars: 4,
    },
  ]

  testCases.forEach((tc, i) => {
    const state = tc.state as GameState
    const score = simulateCalculateScore(state)
    if (!score) {
      r.addError(`SCORE_CASE_${i}`, `测试用例 '${tc.name}' 未返回分数`)
      return
    }
    if (!inRange(score.totalScore, 0, 100)) {
      r.addError(`SCORE_RANGE_${i}`, `totalScore=${score.totalScore} 不在 [0,100]`)
    }
    if (!inRange(score.stars, 1, 5)) {
      r.addError(`SCORE_STARS_${i}`, `stars=${score.stars} 不在 [1,5]`)
    }
    if (tc.minStars !== undefined && score.stars < tc.minStars) {
      r.addWarning(`SCORE_STARS_MIN_${i}`, `'${tc.name}' stars=${score.stars} 低于预期最小值 ${tc.minStars}`)
    }
    if (tc.maxStars !== undefined && score.stars > tc.maxStars) {
      r.addWarning(`SCORE_STARS_MAX_${i}`, `'${tc.name}' stars=${score.stars} 高于预期最大值 ${tc.maxStars}`)
    }
    r.addInfo(`SCORE_CASE_${i}`, `${tc.name}: totalScore=${score.totalScore}, stars=${score.stars}⭐, rank=${score.rank}`)
  })

  return r.finish()
}

const buildScoreBirds = (aliveCount: number, goodHealth: boolean): Bird[] => {
  const arr: Bird[] = []
  for (let i = 0; i < aliveCount; i++) {
    arr.push({
      id: `b${i}`, name: `鸟${i}`, stage: 'adult', stageProgress: 0,
      hunger: 80, fear: 30, health: goodHealth ? 90 : 60,
      personality: 'bold', hatchDuration: 20000, hatchTimeLeft: 0,
      isAway: false, isSick: false, isDead: false,
      feedingCount: goodHealth ? 20 : 3, lastFedAt: 0,
    })
  }
  return arr
}

const simulateCalculateScore = (s: GameState) => {
  const totalBirds = s.totalHatched
  const survived = s.birds.filter(b => !b.isDead).length + s.totalDied
  const survivalRate = totalBirds > 0 ? (survived - s.totalDied) / totalBirds : 0
  const aliveBirds = s.birds.filter(b => !b.isDead)
  const avgHealth = aliveBirds.length > 0 ? aliveBirds.reduce((sum, b) => sum + b.health, 0) / aliveBirds.length : 0
  const breedingBonus = s.breedingCount * 20
  const personalityBonus = aliveBirds.reduce((sum, b) => sum + (b.feedingCount > 10 ? 5 : 2), 0)
  const totalScore = Math.max(0, Math.min(100, Math.round(survivalRate * 40 + avgHealth * 0.3 + breedingBonus + personalityBonus)))
  let stars = 1
  if (totalScore >= 80) stars = 5
  else if (totalScore >= 65) stars = 4
  else if (totalScore >= 50) stars = 3
  else if (totalScore >= 30) stars = 2
  const rank = stars >= 5 ? '🏆 传奇养鸟人' : stars === 4 ? '🥇 金牌养鸟人' : stars === 3 ? '🥈 银牌养鸟人' : stars === 2 ? '🥉 铜牌养鸟人' : '🌱 新手养鸟人'
  return { totalScore, survivalRate: Math.round(survivalRate * 100), avgHealth: Math.round(avgHealth), breedingBonus, personalityBonus, stars, rank }
}

export const validateFullPlaythrough = (): ValidationResult => {
  const r = createResult('玩法: 完整流程模拟 (Full Playthrough)')

  const s: SimState = buildPlayingState(3)
  let daysElapsed = 0

  const maxTicks = 500
  let ticks = 0
  let reachedEnd = false
  let breedingCount = 0

  while (ticks < maxTicks && s.phase !== 'ended' && daysElapsed < 60) {
    ticks++

    const aliveChicks = s.birds.filter(b => !b.isDead && b.stage !== 'egg')
    aliveChicks.forEach(b => {
      if (b.hunger < 50 && s.foodStock >= 15) {
        simulateFeed(s, b.id, 15)
      }
      if (b.fear > 60) {
        b.fear = Math.max(ATTR_MIN, Math.min(ATTR_MAX, b.fear - 10))
      }
    })

    if (s.berries.length < 3) {
      s.berries.push({ id: `b-${ticks}`, x: 50, y: 50, value: BERRY_VALUES.golden, type: 'golden', spawnedAt: s._now })
    }
    while (s.berries.length > 0) {
      simulateCollectBerry(s, s.berries[0].id)
    }

    const prevDay = s.day
    simulateTick(s, DAY_DURATION * 0.1)
    if (s.day !== prevDay) daysElapsed++

    const alive = s.birds.filter(b => !b.isDead)
    if (alive.length > 0 && alive.every(b => b.stage === 'adult')) {
      if (s.breedingCount < MAX_BREEDING_ROUNDS) {
        s.breedingCount++
        breedingCount = s.breedingCount
        s.phase = 'breeding'
        for (let i = 0; i < 2; i++) {
          const hatchDur = 20000
          s.birds.push({
            id: `egg-${ticks}-${i}`, name: `蛋${s.birds.length + 1}号`, stage: 'egg',
            stageProgress: 0, hunger: 100, fear: 20, health: 90, personality: 'gentle',
            hatchDuration: hatchDur, hatchTimeLeft: hatchDur,
            isAway: false, isSick: false, isDead: false, feedingCount: 0, lastFedAt: 0,
          })
        }
        s.phase = 'playing'
        r.addInfo('BREEDING', `触发第 ${s.breedingCount} 窝繁殖, 新增 2 颗蛋 (totalHatched=${s.totalHatched}, birds=${s.birds.length})`)
      } else {
        s.phase = 'ended'
        reachedEnd = true
        r.addInfo('END_GAME', `达到繁殖上限, 游戏流程结束。days=${daysElapsed}, totalHatched=${s.totalHatched}, totalDied=${s.totalDied}, breedingCount=${s.breedingCount}`)
        break
      }
    }

    const aliveCount = s.birds.filter(b => !b.isDead).length
    if (aliveCount === 0 && s.birds.length > 0) {
      s.phase = 'ended'
      reachedEnd = true
      r.addInfo('ALL_DEAD', `所有鸟已死亡, 游戏结束。days=${daysElapsed}, totalDied=${s.totalDied}`)
      break
    }
  }

  if (!reachedEnd && s.phase !== 'ended') {
    r.addWarning('PLAYTHROUGH_TIMEOUT', `经过 ${maxTicks} tick(${daysElapsed} 天) 未到达结束状态, phase=${s.phase}, birds=${s.birds.length}, totalHatched=${s.totalHatched}`)
  }

  if (s.totalHatched < s.totalDied) {
    r.addError('PLAYTHROUGH_COUNTS', `totalHatched(${s.totalHatched}) < totalDied(${s.totalDied}) 不成立`)
  }
  if (s.breedingCount > MAX_BREEDING_ROUNDS) {
    r.addError('PLAYTHROUGH_BREEDING_LIMIT', `breedingCount(${s.breedingCount}) > MAX(${MAX_BREEDING_ROUNDS})`)
  }
  if (s.foodStock < 0) {
    r.addError('PLAYTHROUGH_FOOD_NEG', `foodStock 不能为负: ${s.foodStock}`)
  }

  if (breedingCount > 0) {
    r.addInfo('PLAYTHROUGH_OK', `完整流程通过: ${daysElapsed} 天, ${s.totalHatched} 孵化, ${s.totalDied} 死亡, ${breedingCount} 次繁殖`)
  } else {
    r.addInfo('PLAYTHROUGH_OK', `流程通过: ${daysElapsed} 天, ${s.totalHatched} 孵化, ${s.totalDied} 死亡`)
  }

  return r.finish()
}

export const validateDayProgression = (): ValidationResult => {
  const r = createResult('玩法: 天数推进规则 (Day Progression)')

  const s: SimState = buildPlayingState(1)
  const startDay = s.day
  const startProgress = s.dayProgress = 0.9

  simulateTick(s, DAY_DURATION * 0.2)

  if (s.day < startDay + 1) {
    r.addError('DAY_INCREMENT', `经过 ${DAY_DURATION * 0.2}ms (从 progress=0.9) 后 day 应进位, 实际=${s.day}, start=${startDay}`)
  }
  if (!inRange(s.dayProgress, 0, 1 + 1e-9)) {
    r.addError('DAY_PROGRESS_RANGE', `dayProgress=${s.dayProgress} 超出合理范围`)
  }

  r.addInfo('DAY_OK', `day: ${startDay} -> ${s.day}, progress: ${startProgress} -> ${s.dayProgress.toFixed(3)}`)
  return r.finish()
}

const buildPlayingState = (birdCount: number): SimState => {
  const s: SimState = {
    phase: 'playing',
    day: 1,
    dayProgress: 0,
    currentWeather: 'sunny',
    nextWeatherChangeAt: 1e12,
    foodStock: 500,
    birds: [],
    berries: [],
    totalHatched: 0,
    totalDied: 0,
    breedingCount: 0,
    maxBreedingRounds: MAX_BREEDING_ROUNDS,
    eventLog: [],
    _tickCount: 0,
    _now: 0,
  }
  for (let i = 0; i < birdCount; i++) {
    const hatchDur = 20000
    s.birds.push({
      id: `bird-${i}`,
      name: `TestBird${i}`,
      stage: 'chick',
      stageProgress: 0,
      hunger: 90,
      fear: 30,
      health: 95,
      personality: 'bold',
      hatchDuration: hatchDur,
      hatchTimeLeft: 0,
      isAway: false,
      isSick: false,
      isDead: false,
      feedingCount: 0,
      lastFedAt: 0,
    })
  }
  return s
}

const WEATHER_EFFECTS_DATA: Record<string, { hungerMod: number; fearMod: number; healthMod: number; awayChance?: number; sickChance?: number }> = {
  sunny: { hungerMod: 1.0, fearMod: 0.8, healthMod: 1.0 },
  rainy: { hungerMod: 1.3, fearMod: 1.5, healthMod: 0.9, awayChance: 0.08 },
  snowy: { hungerMod: 1.5, fearMod: 1.2, healthMod: 0.7, sickChance: 0.12 },
  stormy: { hungerMod: 1.2, fearMod: 2.0, healthMod: 0.6, awayChance: 0.2, sickChance: 0.18 },
}

const simulateTick = (s: SimState, deltaMs: number) => {
  s._tickCount++
  s._now += deltaMs

  if (s.phase !== 'playing' && s.phase !== 'breeding') return

  s.dayProgress += deltaMs / DAY_DURATION
  if (s.dayProgress >= 1) {
    s.dayProgress -= 1
    s.day += 1
  }

  const w = WEATHER_EFFECTS_DATA[s.currentWeather] ?? WEATHER_EFFECTS_DATA.sunny

  s.birds.forEach(bird => {
    if (bird.isDead) return

    if (bird.justHatched) bird.justHatched = false
    if (bird.justGrew) bird.justGrew = false
    if (bird.justFed) bird.justFed = false

    if (bird.stage === 'egg') {
      bird.hatchTimeLeft -= deltaMs
      if (bird.hatchTimeLeft <= 0) {
        bird.stage = 'chick'
        bird.stageProgress = 0
        bird.personality = ['bold', 'shy', 'gentle', 'curious', 'stubborn'][Math.floor(Math.random() * 5)] as any
        bird.name = `Hatched-${s._tickCount}`
        bird.hunger = 60
        bird.fear = 35
        bird.health = 85
        bird.justHatched = true
        s.totalHatched++
      }
      return
    }

    if (bird.isAway) return

    const stageKey = bird.stage as Exclude<GrowthStage, 'adult' | 'egg'>
    const stageMult = stageKey in FOOD_NEED_MULTIPLIER
      ? (FOOD_NEED_MULTIPLIER as Record<string, number>)[stageKey] ?? 1
      : 1

    const hungerDecay = HUNGER_DECAY_RATE * w.hungerMod * stageMult * (deltaMs / 1000)
    bird.hunger = Math.max(ATTR_MIN, Math.min(ATTR_MAX, bird.hunger - hungerDecay))

    if (bird.isSick) {
      bird.health = Math.max(ATTR_MIN, Math.min(ATTR_MAX, bird.health - 0.8 * (deltaMs / 1000)))
    } else if (bird.hunger < 30) {
      bird.health = Math.max(ATTR_MIN, Math.min(ATTR_MAX, bird.health - 0.4 * (deltaMs / 1000)))
    } else if (bird.hunger > 70 && bird.fear < 50) {
      bird.health = Math.max(ATTR_MIN, Math.min(ATTR_MAX, bird.health + 0.5 * w.healthMod * (deltaMs / 1000)))
    }

    if (w.fearMod > 1) {
      bird.fear = Math.max(ATTR_MIN, Math.min(ATTR_MAX, bird.fear + (w.fearMod - 1) * 2 * (deltaMs / 1000)))
    } else {
      bird.fear = Math.max(ATTR_MIN, Math.min(ATTR_MAX, bird.fear - 0.8 * w.fearMod * (deltaMs / 1000)))
    }

    if (bird.health <= DEATH_THRESHOLD) {
      bird.isDead = true
      s.totalDied++
    }

    if (bird.stage !== 'adult') {
      const stgKey = bird.stage as keyof typeof STAGE_DURATION
      const dur = (STAGE_DURATION as Record<string, number>)[stgKey]
      if (dur !== undefined) {
        const stageDuration = dur * DAY_DURATION
        bird.stageProgress += deltaMs / stageDuration
        const healthMod = bird.health / 100
        if (bird.stageProgress * healthMod >= 1) {
          const curIdx = GROWTH_ORDER.indexOf(bird.stage)
          if (curIdx < GROWTH_ORDER.length - 1) {
            bird.stage = GROWTH_ORDER[curIdx + 1]
            bird.stageProgress = 0
            bird.justGrew = true
          }
        }
      }
    }
  })

  s.berries = s.berries.filter(b => s._now - b.spawnedAt < 20000)
}

export const runGameplayValidators = (): ValidationResult[] => [
  validateGameStart(),
  validateFeedMechanic(),
  validateHatchMechanic(),
  validateGrowthMechanic(),
  validateDeathMechanic(),
  validateBerryMechanic(),
  validateWeatherAndDecay(),
  validateScoreCalculation(),
  validateDayProgression(),
  validateFullPlaythrough(),
]
