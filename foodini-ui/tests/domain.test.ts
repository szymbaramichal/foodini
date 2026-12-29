import assert from 'node:assert/strict'
import test from 'node:test'
import { recipes } from '../src/data/recipes.ts'
import {
  aggregateShoppingList,
  calculateDayCalories,
  filterRecipes,
  generatePlan,
  isBatchExcludedFromShopping,
  isBatchLocked,
  pickRecipe,
  replacePlanMeal,
  retainCheckedItems,
  shoppingSignature,
  toggleItemChecked,
  togglePlanLock,
  togglePlanShoppingExclusion,
} from '../src/domain.ts'
import { createInitialState, parseSavedState } from '../src/storage.ts'
import type { Recipe } from '../src/types.ts'

const settings = { duration: 5, people: 2, batch: true }
const fixedRandom = () => 0

test('search finds Polish names without accents and also searches ingredients', () => {
  assert.equal(filterRecipes(recipes, 'wolowy', [], '')[0]?.id, 'beef-stew')
  assert.equal(filterRecipes(recipes, 'REKAWA', [], '')[0]?.id, 'roast-chicken')
  assert.equal(filterRecipes(recipes, 'maslo orzechowe', [], '')[0]?.id, 'konjac-chicken')
  assert.equal(filterRecipes(recipes, '  CIECIERZYCY  ', [], '').length, 4)
})

test('selected tags use AND matching and meal types are respected', () => {
  assert.deepEqual(
    filterRecipes(recipes, '', ['quick', 'high-protein'], 'dinner').map(recipe => recipe.id),
    [
      'veggie-ham-sandwiches',
      'keto-waffles-berries',
      'tuna-paste-sandwiches',
      'halloumi-salad',
      'smoked-salmon-salad',
      'frankfurters-buns',
    ],
  )
  assert.equal(filterRecipes(recipes, '', ['vegan', 'high-protein'], '').length, 0)
  assert.ok(filterRecipes(recipes, '', [], 'lunch').every(recipe => recipe.mealType === 'lunch'))
  assert.ok(filterRecipes(recipes, '', [], 'dinner').every(recipe => recipe.mealType === 'dinner'))
})

test('random selection stays in the filtered pool and avoids the current recipe when possible', () => {
  assert.equal(pickRecipe([], undefined, fixedRandom), undefined)
  assert.equal(pickRecipe([recipes[2]], undefined, fixedRandom)?.id, recipes[2].id)
  assert.equal(pickRecipe([recipes[0], recipes[1]], recipes[0].id, fixedRandom)?.id, recipes[1].id)
})

test('an odd plan ends with a single cooking day and counts batch portions once', () => {
  const plan = generatePlan(recipes, settings, [], fixedRandom)
  assert.deepEqual(
    plan.map(day => day.lunch.isLeftoverDay),
    [false, true, false, true, false],
  )
  assert.deepEqual(
    plan.map(day => day.lunch.servings),
    [4, 2, 4, 2, 2],
  )
  assert.deepEqual(
    plan.map(day => day.dinner.isLeftoverDay),
    [false, false, false, false, false],
  )
  assert.deepEqual(
    plan.map(day => day.dinner.servings),
    [2, 2, 2, 2, 2],
  )
  assert.deepEqual(
    plan.map(day => day.dinner.coversDays),
    [1, 1, 1, 1, 1],
  )
  const items = aggregateShoppingList(plan, recipes)
  assert.ok(items.length > 0)
})

test('all supported plan settings preserve batch invariants and exactly cover the requested days', () => {
  for (let duration = 3; duration <= 7; duration++) {
    for (let people = 1; people <= 8; people++) {
      for (const batch of [false, true]) {
        const plan = generatePlan(recipes, { duration, people, batch }, [], fixedRandom)
        assert.equal(plan.length, duration)
        assert.equal(
          plan
            .filter(day => !day.lunch.isLeftoverDay)
            .reduce((total, day) => total + day.lunch.servings, 0),
          duration * people,
        )
        assert.equal(
          plan
            .filter(day => !day.dinner.isLeftoverDay)
            .reduce((total, day) => total + day.dinner.servings, 0),
          duration * people,
        )
        for (const [index, day] of plan.entries()) {
          assert.equal(day.dayIndex, index)
          assert.equal(day.dinner.coversDays, 1)
          assert.equal(day.dinner.isLeftoverDay, false)
          assert.equal(day.dinner.servings, people)

          const slot = day.lunch
          if (slot.isLeftoverDay) {
            assert.equal(plan[index - 1].lunch.coversDays, 2)
            assert.equal(plan[index - 1].lunch.recipeId, slot.recipeId)
            assert.equal(plan[index - 1].lunch.servings, slot.servings * 2)
          }
        }
        assert.doesNotThrow(() =>
          parseSavedState(
            JSON.stringify({
              version: 2,
              settings: { duration, people, batch },
              plan,
              customItems: [],
              checked: {},
            }),
          ),
        )
      }
    }
  }
})

test('locking a leftover protects its whole batch during regeneration and portion changes', () => {
  const original = generatePlan(recipes, settings, [], fixedRandom)
  const locked = togglePlanLock(original, 1, 'lunch')
  assert.equal(isBatchLocked(locked, 0, 'lunch'), true)
  assert.equal(locked[1].lunch.isLocked, true)
  assert.equal(isBatchLocked(locked, 0, 'dinner'), false)
  const next = generatePlan(recipes, { duration: 6, people: 4, batch: false }, locked, fixedRandom)
  assert.deepEqual(
    next.slice(0, 2).map(d => d.lunch),
    locked.slice(0, 2).map(d => d.lunch),
  )
  assert.throws(() => replacePlanMeal(locked, 1, 'lunch', recipes[4].id), /odblokuj/)
})

test('locking a dinner protects that single day while remaining days can regenerate', () => {
  const original = generatePlan(recipes, settings, [], fixedRandom)
  const locked = togglePlanLock(original, 1, 'dinner')
  assert.equal(locked[1].dinner.isLocked, true)
  assert.equal(locked[0].dinner.isLocked, false)
  assert.equal(isBatchLocked(locked, 1, 'dinner'), true)
  assert.equal(isBatchLocked(locked, 0, 'dinner'), false)
  const next = generatePlan(recipes, { duration: 5, people: 2, batch: true }, locked, () => 0.5)
  assert.equal(next[1].dinner.recipeId, locked[1].dinner.recipeId)
  assert.equal(next[1].dinner.isLocked, true)
  assert.equal(next[1].dinner.coversDays, 1)
  assert.equal(next[1].dinner.isLeftoverDay, false)
})

test('dinners are only planned for one day and use single-day ingredient amounts in shopping list', () => {
  const lunch = recipes.find(r => r.mealType === 'lunch')!
  const dinner = recipes.find(r => r.id === 'veggie-ham-sandwiches')!
  const plan = generatePlan(
    [lunch, dinner],
    { duration: 3, people: 2, batch: true },
    [],
    fixedRandom,
  )
  assert.ok(plan.every(day => !day.dinner.isLeftoverDay && day.dinner.coversDays === 1))
  const items = aggregateShoppingList(plan, [lunch, dinner])
  // veggie-ham-sandwiches has 100g ham for 2 portions. 3 single-day dinners for 2 people = 300g ham
  assert.equal(items.find(item => item.ingredientId === 'sliced-ham')?.amount, 300)
})

test('locked batches cannot be cut off by a shorter duration', () => {
  const plan = togglePlanLock(
    generatePlan(recipes, { ...settings, duration: 6 }, [], fixedRandom),
    4,
    'lunch',
  )
  assert.throws(() => generatePlan(recipes, settings, plan, fixedRandom), /odblokuj/)
})

test('new batches cannot overlap a preserved single-day lock', () => {
  const plan = togglePlanLock(
    generatePlan(recipes, { ...settings, batch: false }, [], fixedRandom),
    1,
    'lunch',
  )
  const next = generatePlan(recipes, settings, plan, fixedRandom)
  assert.equal(next[0].lunch.coversDays, 1)
  assert.deepEqual(next[1].lunch, plan[1].lunch)
  assert.equal(next[2].lunch.coversDays, 2)
  assert.equal(next[3].lunch.isLeftoverDay, true)
})

test('replacing either day updates both batch references without changing portions', () => {
  const plan = generatePlan(recipes, settings, [], fixedRandom)
  const next = replacePlanMeal(plan, 1, 'lunch', recipes[1].id)
  assert.equal(next[0].lunch.recipeId, recipes[1].id)
  assert.equal(next[1].lunch.recipeId, recipes[1].id)
  assert.equal(next[0].lunch.servings, 4)
  assert.equal(next[1].lunch.servings, 2)
  assert.deepEqual(next.slice(2), plan.slice(2))
  assert.equal(plan[0].lunch.recipeId, recipes[0].id)
})

test('ingredients with different units are kept separate while matching units are summed', () => {
  const lunchRecipe: Recipe = {
    ...recipes[0],
    id: 'test-recipe-1',
    mealType: 'lunch',
    basePortions: 2,
    ingredients: [
      { id: 'oil', name: 'Oliwa', amount: 10, unit: 'ml', category: 'canned_condiments' },
      { id: 'oil', name: 'Oliwa', amount: 1, unit: 'tbsp', category: 'canned_condiments' },
    ],
  }
  const dinnerRecipe: Recipe = {
    ...recipes[2],
    id: 'test-recipe-2',
    mealType: 'dinner',
    basePortions: 2,
    ingredients: [
      { id: 'oil', name: 'Oliwa', amount: 5, unit: 'ml', category: 'canned_condiments' },
    ],
  }
  const plan = generatePlan(
    [lunchRecipe, dinnerRecipe],
    { duration: 3, people: 2, batch: false },
    [],
    fixedRandom,
  )
  const items = aggregateShoppingList(plan, [lunchRecipe, dinnerRecipe])
  assert.equal(items.length, 2)
  assert.equal(items.find(item => item.unit === 'ml')?.amount, 45)
  assert.equal(items.find(item => item.unit === 'tbsp')?.amount, 3)
})

test('changed required quantities reset checks and unchanged quantities retain checks', () => {
  const plan = generatePlan(recipes, settings, [], fixedRandom)
  const items = aggregateShoppingList(plan, recipes)
  const checked = Object.fromEntries(items.map(item => [item.id, shoppingSignature(item)]))
  assert.deepEqual(retainCheckedItems(plan, recipes, checked), checked)
  const biggerPlan = generatePlan(recipes, { ...settings, people: 4 }, [], fixedRandom)
  assert.deepEqual(retainCheckedItems(biggerPlan, recipes, checked), {})
  assert.deepEqual(retainCheckedItems([], recipes, checked), {})
})

test('empty recipe pools and invalid portion settings fail with a clear message', () => {
  assert.throws(() => generatePlan([], settings), /Brak przepisów/)
  assert.throws(() => generatePlan(recipes, { ...settings, people: 0 }), /porcji/)
  assert.throws(() => generatePlan(recipes, { ...settings, duration: 2 }), /dni/)
  const plan = generatePlan(recipes, settings)
  const invalidLunch = { ...recipes.find(r => r.id === plan[0].lunch.recipeId)!, basePortions: 0 }
  const dinner = recipes.find(r => r.id === plan[0].dinner.recipeId)!
  assert.throws(() => aggregateShoppingList(plan, [invalidLunch, dinner]), /porcji/)
  assert.throws(
    () => aggregateShoppingList(plan, [{ ...invalidLunch, basePortions: NaN }, dinner]),
    /porcji/,
  )
  assert.throws(() => aggregateShoppingList(plan, []), /nieznany/)
})

test('saved state round-trips including custom items and check state', () => {
  const state = createInitialState()
  const item = aggregateShoppingList(state.plan, recipes)[0]
  state.checked[item.id] = shoppingSignature(item)
  state.customItems.push({
    id: 'custom:test',
    name: 'Kawa',
    amount: 1,
    unit: 'pack',
    category: 'other',
    isCustom: true,
    isChecked: true,
  })
  assert.deepEqual(parseSavedState(JSON.stringify(state)), state)
})

test('invalid storage cannot introduce unknown recipes, incomplete batches, or invalid units', () => {
  assert.throws(() => parseSavedState('{'))
  assert.throws(() => parseSavedState('null'))
  assert.throws(() => parseSavedState(JSON.stringify({ ...createInitialState(), version: 1 })))
  const unknownRecipe = createInitialState()
  unknownRecipe.plan[0].lunch.recipeId = 'unknown'
  assert.throws(() => parseSavedState(JSON.stringify(unknownRecipe)))
  const truncatedBatch = createInitialState()
  truncatedBatch.plan.pop()
  truncatedBatch.plan.pop()
  assert.throws(() => parseSavedState(JSON.stringify(truncatedBatch)))
  const invalidDinnerBatch = createInitialState()
  invalidDinnerBatch.plan[0].dinner.coversDays = 2
  assert.throws(() => parseSavedState(JSON.stringify(invalidDinnerBatch)), /Invalid meal slot/)
  const invalidItem = {
    ...createInitialState(),
    customItems: [
      {
        id: 'custom:x',
        name: 'Kawa',
        amount: 1,
        unit: '__proto__',
        category: 'other',
        isChecked: false,
        isCustom: true,
      },
    ],
  }
  assert.throws(() => parseSavedState(JSON.stringify(invalidItem)))
})

test('legacy and removed recipes in saved state are migrated cleanly to valid current recipes', () => {
  const legacyState = createInitialState()
  legacyState.plan[0].lunch.recipeId = 'turkey-meatballs'
  if (legacyState.plan[0].lunch.coversDays === 2) {
    legacyState.plan[1].lunch.recipeId = 'turkey-meatballs'
  }
  legacyState.plan[0].dinner.recipeId = 'vegetable-bake'
  legacyState.plan[1].dinner.recipeId = 'konjac-chicken'
  legacyState.plan[2].lunch.recipeId = 'salmon-buckwheat'
  if (legacyState.plan[2].lunch.coversDays === 2) {
    legacyState.plan[3].lunch.recipeId = 'salmon-buckwheat'
  }
  legacyState.plan[2].dinner.recipeId = 'chicken-garlic-salad'
  legacyState.plan[3].dinner.recipeId = 'homemade-smash-burgers'
  legacyState.plan[4].lunch.recipeId = 'stuffed-chicken-breast-broccoli'

  const parsed = parseSavedState(JSON.stringify(legacyState))
  assert.equal(parsed.plan[0].lunch.recipeId, 'tomato-meatballs')
  if (legacyState.plan[0].lunch.coversDays === 2) {
    assert.equal(parsed.plan[1].lunch.recipeId, 'tomato-meatballs')
  }
  assert.equal(parsed.plan[0].dinner.recipeId, 'vegetable-cream-soup')
  assert.equal(parsed.plan[1].dinner.recipeId, 'halloumi-salad')
  assert.equal(parsed.plan[2].lunch.recipeId, 'salmon-broccoli')
  assert.equal(parsed.plan[2].dinner.recipeId, 'feta-salad')
  assert.equal(parsed.plan[3].dinner.recipeId, 'frankfurters-buns')
  assert.equal(parsed.plan[4].lunch.recipeId, 'stuffed-chicken-breast-mozzarella')
})

test('the seed catalog has valid quantities, identifiers, tags, and Polish instructions', () => {
  assert.equal(recipes.length, 33)
  assert.equal(new Set(recipes.map(recipe => recipe.id)).size, recipes.length)
  for (const recipe of recipes) {
    assert.ok(recipe.basePortions > 0)
    assert.ok(recipe.caloriesKcal > 0)
    assert.ok(Number.isInteger(recipe.caloriesKcal))
    assert.ok(['lunch', 'dinner'].includes(recipe.mealType))
    assert.ok(recipe.instructions.length >= 4)
    assert.ok(recipe.ingredients.every(item => item.amount > 0))
    assert.ok(recipe.tags.includes('low-gi'))
    assert.equal(
      new Set(recipe.ingredients.map(item => `${item.id}:${item.unit}`)).size,
      recipe.ingredients.length,
    )
    if (recipe.tags.includes('quick')) assert.ok(recipe.prepTimeMinutes <= 25)
    if (recipe.tags.includes('vegan'))
      assert.ok(recipe.tags.includes('vegetarian') && recipe.tags.includes('dairy-free'))
  }
})

test('mixed-pasta bolognese keeps both pasta types separate and in equal dry weights in a batch plan', () => {
  const recipe = recipes.find(recipe => recipe.id === 'bolognese-mixed-pasta')!
  const dinner = recipes.find(recipe => recipe.id === 'veggie-ham-sandwiches')!
  const plan = generatePlan(
    [recipe, dinner],
    { duration: 3, people: 2, batch: true },
    [],
    fixedRandom,
  )
  const items = aggregateShoppingList(plan, [recipe, dinner])
  const wheatPasta = items.find(item => item.ingredientId === 'wheat-pasta')!
  const chickpeaPasta = items.find(item => item.ingredientId === 'chickpea-pasta')!
  assert.notEqual(wheatPasta.id, chickpeaPasta.id)
  assert.equal(wheatPasta.amount, 240)
  assert.equal(chickpeaPasta.amount, 240)
  assert.equal(wheatPasta.unit, 'g')
  assert.equal(chickpeaPasta.unit, 'g')
})

test('four-serving beef stew scales to a two-person plan without counting leftovers twice', () => {
  const recipe = recipes.find(recipe => recipe.id === 'beef-stew')!
  const dinner = recipes.find(recipe => recipe.id === 'veggie-ham-sandwiches')!
  const plan = generatePlan(
    [recipe, dinner],
    { duration: 3, people: 2, batch: true },
    [],
    fixedRandom,
  )
  const items = aggregateShoppingList(plan, [recipe, dinner])
  assert.equal(items.find(item => item.ingredientId === 'beef-stew')?.amount, 1200)
  assert.equal(items.find(item => item.ingredientId === 'bacon')?.amount, 450)
  assert.doesNotThrow(() => parseSavedState(JSON.stringify({ ...createInitialState(), plan })))
})

test('toggleItemChecked toggles items idempotently and safely for fast clicks', () => {
  const item = {
    id: 'canned-chickpeas:g',
    name: 'Ciecierzyca',
    amount: 480,
    unit: 'g' as const,
    category: 'canned_condiments' as const,
    isChecked: false,
    isCustom: false,
  }
  let checked: Record<string, string> = {}

  // 1st click: checks
  checked = toggleItemChecked(checked, item)
  assert.equal(checked[item.id], '480:g')

  // 2nd click: unchecks (even if item.isChecked was still false in stale props)
  checked = toggleItemChecked(checked, item)
  assert.equal(checked[item.id], undefined)

  // 3rd click: checks again
  checked = toggleItemChecked(checked, item)
  assert.equal(checked[item.id], '480:g')
})

test('calculateDayCalories computes total calories per person per day correctly', () => {
  const lunch = recipes.find(r => r.id === 'chickpea-curry')!
  const dinner = recipes.find(r => r.id === 'veggie-ham-sandwiches')!
  const day = {
    dayIndex: 0,
    dayLabel: 'Dzień 1',
    lunch: {
      recipeId: lunch.id,
      servings: 4,
      coversDays: 2,
      isLeftoverDay: false,
      isLocked: false,
    },
    dinner: {
      recipeId: dinner.id,
      servings: 2,
      coversDays: 1,
      isLeftoverDay: false,
      isLocked: false,
    },
  }
  const dayCalories = calculateDayCalories(day, recipes)
  assert.equal(dayCalories, lunch.caloriesKcal + dinner.caloriesKcal)
  assert.equal(dayCalories, 650 + 330)

  // On leftover day, the person still consumes one portion of the lunch and one portion of dinner
  const leftoverDay = {
    ...day,
    dayIndex: 1,
    dayLabel: 'Dzień 2',
    lunch: {
      ...day.lunch,
      servings: 2,
      coversDays: 1,
      isLeftoverDay: true,
    },
  }
  assert.equal(calculateDayCalories(leftoverDay, recipes), lunch.caloriesKcal + dinner.caloriesKcal)

  // Unknown recipe fallback
  const unknownDay = {
    ...day,
    lunch: { ...day.lunch, recipeId: 'non-existent' },
  }
  assert.equal(calculateDayCalories(unknownDay, recipes), dinner.caloriesKcal)
})

test('optional ingredients stay in recipes but are excluded from generated shopping lists', () => {
  const lunchRecipe: Recipe = {
    ...recipes[0],
    id: 'test-optional-lunch',
    mealType: 'lunch',
    basePortions: 2,
    ingredients: [
      { id: 'rice', name: 'Ryż', amount: 100, unit: 'g', category: 'grains_pantry' },
      {
        id: 'salt',
        name: 'Sól',
        amount: 1,
        unit: 'pinch',
        category: 'canned_condiments',
        optional: true,
      },
    ],
  }
  const dinnerRecipe: Recipe = {
    ...recipes[20],
    id: 'test-optional-dinner',
    mealType: 'dinner',
    basePortions: 2,
    ingredients: [
      { id: 'bread', name: 'Bułka', amount: 2, unit: 'pcs', category: 'bakery' },
      {
        id: 'pepper',
        name: 'Pieprz',
        amount: 1,
        unit: 'pinch',
        category: 'canned_condiments',
        optional: true,
      },
    ],
  }
  const plan = generatePlan(
    [lunchRecipe, dinnerRecipe],
    { duration: 3, people: 2, batch: false },
    [],
    fixedRandom,
  )
  const items = aggregateShoppingList(plan, [lunchRecipe, dinnerRecipe])
  assert.deepEqual(
    items.map(item => item.ingredientId),
    ['rice', 'bread'],
  )
})

test('excluding a dinner omits its ingredients from shopping list while preserving calories', () => {
  const lunch = recipes.find(r => r.id === 'chickpea-curry')!
  const dinner = recipes.find(r => r.id === 'veggie-ham-sandwiches')!
  const plan = generatePlan(
    [lunch, dinner],
    { duration: 3, people: 2, batch: false },
    [],
    fixedRandom,
  )

  const excludedPlan = togglePlanShoppingExclusion(plan, 0, 'dinner')
  assert.equal(isBatchExcludedFromShopping(excludedPlan, 0, 'dinner'), true)
  assert.equal(isBatchExcludedFromShopping(excludedPlan, 1, 'dinner'), false)
  assert.equal(
    calculateDayCalories(excludedPlan[0], [lunch, dinner]),
    lunch.caloriesKcal + dinner.caloriesKcal,
  )

  // veggie-ham-sandwiches has 100g ham for 2 servings; 2 remaining dinners = 200g instead of 300g
  const items = aggregateShoppingList(excludedPlan, [lunch, dinner])
  assert.equal(items.find(item => item.ingredientId === 'sliced-ham')?.amount, 200)

  // Toggling again restores the dinner to the shopping list
  const restoredPlan = togglePlanShoppingExclusion(excludedPlan, 0, 'dinner')
  assert.equal(isBatchExcludedFromShopping(restoredPlan, 0, 'dinner'), false)
  assert.equal(restoredPlan[0].dinner.excludeFromShopping, undefined)
  const restoredItems = aggregateShoppingList(restoredPlan, [lunch, dinner])
  assert.equal(restoredItems.find(item => item.ingredientId === 'sliced-ham')?.amount, 300)
})

test('excluding a two-day lunch batch updates both days and works from leftover day too', () => {
  const lunch = recipes.find(r => r.id === 'beef-stew')!
  const dinner = recipes.find(r => r.id === 'veggie-ham-sandwiches')!
  const plan = generatePlan(
    [lunch, dinner],
    { duration: 3, people: 2, batch: true },
    [],
    fixedRandom,
  )

  // Toggle from day 2 (leftover day of the 2-day batch covering days 1 and 2)
  const excludedPlan = togglePlanShoppingExclusion(plan, 1, 'lunch')
  assert.equal(excludedPlan[0].lunch.excludeFromShopping, true)
  assert.equal(excludedPlan[1].lunch.excludeFromShopping, true)
  assert.equal(isBatchExcludedFromShopping(excludedPlan, 0, 'lunch'), true)
  assert.equal(isBatchExcludedFromShopping(excludedPlan, 1, 'lunch'), true)
  assert.equal(isBatchExcludedFromShopping(excludedPlan, 2, 'lunch'), false)

  // Only day 3 (2 portions = 400g beef) remains on the shopping list instead of 6 portions (1200g)
  const items = aggregateShoppingList(excludedPlan, [lunch, dinner])
  assert.equal(items.find(item => item.ingredientId === 'beef-stew')?.amount, 400)

  // Validated saved state accepts matching batch exclusion and preserves it on locked regeneration
  const lockedAndExcluded = togglePlanLock(excludedPlan, 0, 'lunch')
  assert.doesNotThrow(() =>
    parseSavedState(JSON.stringify({ ...createInitialState(), plan: lockedAndExcluded })),
  )
  const regenerated = generatePlan(
    [lunch, dinner],
    { duration: 3, people: 2, batch: true },
    lockedAndExcluded,
    fixedRandom,
  )
  assert.equal(regenerated[0].lunch.excludeFromShopping, true)
  assert.equal(regenerated[1].lunch.excludeFromShopping, true)
})

test('storage validation rejects invalid or mismatched excludeFromShopping flags', () => {
  const invalidType = createInitialState()
  ;(invalidType.plan[0].dinner as unknown as Record<string, unknown>).excludeFromShopping = 'yes'
  assert.throws(() => parseSavedState(JSON.stringify(invalidType)), /Invalid meal slot/)

  const mismatchedBatch = createInitialState()
  mismatchedBatch.plan[0].lunch.excludeFromShopping = true
  // Day 1 is leftover day of day 0 batch in initial state (batch: true)
  assert.equal(mismatchedBatch.plan[1].lunch.isLeftoverDay, true)
  assert.throws(() => parseSavedState(JSON.stringify(mismatchedBatch)), /Orphan leftover/)
})

test('excluding a meal resets checks on changed ingredients and keeps checks on unchanged ones', () => {
  const lunch: Recipe = {
    ...recipes[0],
    id: 'test-excl-lunch',
    mealType: 'lunch',
    basePortions: 2,
    ingredients: [{ id: 'rice', name: 'Ryż', amount: 100, unit: 'g', category: 'grains_pantry' }],
  }
  const dinner: Recipe = {
    ...recipes[20],
    id: 'test-excl-dinner',
    mealType: 'dinner',
    basePortions: 2,
    ingredients: [{ id: 'bread', name: 'Bułka', amount: 2, unit: 'pcs', category: 'bakery' }],
  }
  const plan = generatePlan(
    [lunch, dinner],
    { duration: 3, people: 2, batch: false },
    [],
    fixedRandom,
  )
  const items = aggregateShoppingList(plan, [lunch, dinner])
  const checked = Object.fromEntries(items.map(item => [item.id, shoppingSignature(item)]))

  const excludedDinnerPlan = togglePlanShoppingExclusion(plan, 0, 'dinner')
  const retained = retainCheckedItems(excludedDinnerPlan, [lunch, dinner], checked)
  assert.equal(retained['rice:g'], checked['rice:g'])
  assert.equal(retained['bread:pcs'], undefined)
})
