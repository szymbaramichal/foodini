import { useState } from 'react'
import { Icon } from './Icon.tsx'
import { MealPickerDialog } from './MealPickerDialog.tsx'
import {
  calculateDayCalories,
  isBatchExcludedFromShopping,
  isBatchLocked,
  portionLabel,
} from '../domain.ts'
import type { MealPlanDay, MealSlot, MealType, PlanSettings, Recipe } from '../types.ts'

interface MealPlanSlotRowProps {
  mealType: MealType
  slot: MealSlot
  recipe: Recipe
  dayIndex: number
  isLocked: boolean
  isExcludedFromShopping: boolean
  onSelectRecipe: (recipe: Recipe) => void
  onToggleLock: () => void
  onToggleExcludeFromShopping: () => void
  onPickMeal: () => void
  onReroll: () => void
}

function MealPlanSlotRow({
  mealType,
  slot,
  recipe,
  dayIndex,
  isLocked,
  isExcludedFromShopping,
  onSelectRecipe,
  onToggleLock,
  onToggleExcludeFromShopping,
  onPickMeal,
  onReroll,
}: MealPlanSlotRowProps) {
  const isLunch = mealType === 'lunch'
  const slotLabel = isLunch ? 'Obiad' : 'Kolacja'
  const slotAccusative = isLunch ? 'obiad' : 'kolację'

  return (
    <div
      className={`grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 p-3.5 transition sm:grid-cols-[85px_minmax(0,1fr)_auto] sm:gap-4 sm:p-4 ${
        slot.isLeftoverDay ? 'bg-foodini-subtle/50' : ''
      }`}
    >
      <span
        className={`text-xs font-semibold uppercase tracking-wider max-sm:col-start-1 max-sm:row-start-1 ${
          isLocked ? 'text-brand' : 'text-foodini-muted'
        }`}
      >
        {slotLabel}
      </span>
      <div className="min-w-0 max-sm:col-span-2 max-sm:row-start-2">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <h2 className="text-base font-semibold leading-snug sm:text-[17px]">
            <button
              className={`min-h-[44px] cursor-pointer bg-transparent p-0 text-left hover:text-brand ${
                isExcludedFromShopping ? 'text-foodini-muted' : 'text-inherit'
              }`}
              onClick={() => onSelectRecipe(recipe)}
            >
              {recipe.name}
            </button>
          </h2>
          {isExcludedFromShopping && (
            <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800">
              Poza listą zakupów
            </span>
          )}
        </div>
        <p className="text-[13px] leading-relaxed text-foodini-muted">
          {slot.isLeftoverDay
            ? `${recipe.caloriesKcal} kcal · ${slot.servings} ${portionLabel(slot.servings)} · porcja z wczoraj (dzień ${dayIndex})`
            : `${recipe.caloriesKcal} kcal · ${slot.servings} ${portionLabel(slot.servings)} do przygotowania${
                slot.coversDays === 2 ? ' · na dwa dni' : ''
              } · ${recipe.prepTimeMinutes} min`}
        </p>
      </div>
      <div className="flex gap-1 justify-self-end max-sm:col-start-2 max-sm:row-start-1">
        <button
          className={`btn-icon ${
            isExcludedFromShopping
              ? 'bg-amber-50 text-amber-800 hover:bg-amber-100 hover:text-amber-900'
              : ''
          }`}
          onClick={onToggleExcludeFromShopping}
          aria-pressed={isExcludedFromShopping}
          aria-label={
            isExcludedFromShopping
              ? `Przywróć ${slotAccusative} na dzień ${dayIndex + 1} na listę zakupów`
              : `Wyklucz ${slotAccusative} na dzień ${dayIndex + 1} z listy zakupów`
          }
          title={isExcludedFromShopping ? 'Przywróć na listę zakupów' : 'Wyklucz z listy zakupów'}
        >
          <Icon name={isExcludedFromShopping ? 'cartOff' : 'cart'} size={18} />
        </button>
        <button
          className={`btn-icon ${isLocked ? 'bg-brand-light text-brand' : ''}`}
          onClick={onToggleLock}
          aria-label={`${isLocked ? 'Odblokuj' : 'Zablokuj'} ${slotAccusative} na dzień ${dayIndex + 1}`}
          title={
            isLocked ? `Odblokuj ${slotAccusative}` : `Zachowaj ${slotAccusative} przy losowaniu`
          }
        >
          <Icon name={isLocked ? 'lock' : 'unlock'} size={18} />
        </button>
        {!slot.isLeftoverDay && (
          <>
            <button
              className="btn-icon"
              disabled={isLocked}
              onClick={onPickMeal}
              aria-label={`Wybierz inn${isLunch ? 'y obiad' : 'ą kolację'} na dzień ${dayIndex + 1}`}
              title={`Wybierz inn${isLunch ? 'y obiad' : 'ą kolację'}`}
            >
              <Icon name="edit" size={18} />
            </button>
            <button
              className="btn-icon"
              disabled={isLocked}
              onClick={onReroll}
              aria-label={`Wylosuj inn${isLunch ? 'y obiad' : 'ą kolację'} na dzień ${dayIndex + 1}`}
              title={`Wylosuj inn${isLunch ? 'y obiad' : 'ą kolację'}`}
            >
              <Icon name="shuffle" size={18} />
            </button>
          </>
        )}
      </div>
    </div>
  )
}

interface PlannerViewProps {
  plan: MealPlanDay[]
  settings: PlanSettings
  allRecipes: Recipe[]
  onUpdateSettings: (updater: (prev: PlanSettings) => PlanSettings) => void
  onCreatePlan: () => void
  onToggleLock: (dayIndex: number, mealType: MealType) => void
  onToggleExcludeFromShopping: (dayIndex: number, mealType: MealType) => void
  onReplaceSlot: (dayIndex: number, mealType: MealType, recipeId: string) => void
  onRerollSlot: (dayIndex: number, mealType: MealType) => void
  onSelectRecipe: (recipe: Recipe) => void
  onNavigateToShopping: () => void
  onNavigateToRecipes: () => void
}

export function PlannerView({
  plan,
  settings,
  allRecipes,
  onUpdateSettings,
  onCreatePlan,
  onToggleLock,
  onToggleExcludeFromShopping,
  onReplaceSlot,
  onRerollSlot,
  onSelectRecipe,
  onNavigateToShopping,
  onNavigateToRecipes,
}: PlannerViewProps) {
  const [editingSlot, setEditingSlot] = useState<{
    dayIndex: number
    mealType: MealType
  } | null>(null)
  const activeEditingSlot = editingSlot ? plan[editingSlot.dayIndex]?.[editingSlot.mealType] : null
  const cookingCount = plan.reduce(
    (sum, day) => sum + Number(!day.lunch.isLeftoverDay) + Number(!day.dinner.isLeftoverDay),
    0,
  )
  const excludedCookingCount = plan.reduce(
    (sum, day) =>
      sum +
      Number(!day.lunch.isLeftoverDay && Boolean(day.lunch.excludeFromShopping)) +
      Number(!day.dinner.isLeftoverDay && Boolean(day.dinner.excludeFromShopping)),
    0,
  )
  const totalDailyCalories = plan.reduce(
    (sum, day) => sum + calculateDayCalories(day, allRecipes),
    0,
  )
  const averageDailyCalories = plan.length ? Math.round(totalDailyCalories / plan.length) : 0

  return (
    <section aria-label="Plan posiłków">
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3 sm:items-center sm:gap-4">
        <h1 className="text-[23px] font-semibold tracking-tight sm:text-[26px]">Planer</h1>
        <button className="btn-secondary" onClick={onNavigateToShopping}>
          Przejdź do zakupów
        </button>
      </div>

      <section
        className="grid grid-cols-1 items-end gap-3 rounded-md border border-foodini-border bg-white p-4 sm:grid-cols-2 sm:gap-4 sm:p-5 lg:grid-cols-[140px_140px_1fr_auto]"
        aria-label="Ustawienia planu"
      >
        <div>
          <label htmlFor="duration" className="mb-1.5 block text-[13px] font-medium">
            Na ile dni?
          </label>
          <select
            id="duration"
            className="form-input"
            value={settings.duration}
            onChange={event =>
              onUpdateSettings(current => ({
                ...current,
                duration: Number(event.target.value),
              }))
            }
          >
            {[3, 4, 5, 6, 7].map(days => (
              <option key={days} value={days}>
                {days} dni
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="people" className="mb-1.5 block text-[13px] font-medium">
            Porcje posiłku
          </label>
          <select
            id="people"
            className="form-input"
            value={settings.people}
            onChange={event =>
              onUpdateSettings(current => ({
                ...current,
                people: Number(event.target.value),
              }))
            }
          >
            {[1, 2, 3, 4, 5, 6, 7, 8].map(people => (
              <option key={people} value={people}>
                {people} {portionLabel(people)}
              </option>
            ))}
          </select>
        </div>
        <label className="checkbox-label self-end max-sm:col-span-full">
          <input
            type="checkbox"
            className="form-checkbox"
            checked={settings.batch}
            onChange={event =>
              onUpdateSettings(current => ({
                ...current,
                batch: event.target.checked,
              }))
            }
          />
          Gotuję na dwa dni
        </label>
        <button className="btn-primary self-end max-sm:col-span-full" onClick={onCreatePlan}>
          Ułóż nowy plan
        </button>
        <p className="col-span-full text-[13px] leading-relaxed text-foodini-muted">
          Plan układa obiad i kolację na każdy dzień. Obiady można przygotowywać na dwa dni, a
          kolacje są zawsze na jeden dzień. Zablokowane posiłki zachowają dania i porcje, a ikoną
          koszyka możesz wykluczyć wybrane posiłki z listy zakupów.
        </p>
      </section>

      <div className="my-4 flex items-center justify-between gap-3 text-sm sm:my-5">
        <p className="text-foodini-muted">
          Dni: {plan.length} · Posiłki do przygotowania: {cookingCount}
          {excludedCookingCount > 0 && ` · Poza listą zakupów: ${excludedCookingCount}`}
          {plan.length > 0 && ` · Średnio: ${averageDailyCalories} kcal / os.`}
        </p>
        <button className="btn-text" onClick={onNavigateToRecipes}>
          Przeglądaj posiłki
        </button>
      </div>

      <div className="space-y-4">
        {plan.map((day, index) => {
          const fallbackLunch = allRecipes.find(recipe => recipe.mealType === 'lunch')!
          const fallbackDinner = allRecipes.find(recipe => recipe.mealType === 'dinner')!
          const lunchRecipe =
            allRecipes.find(recipe => recipe.id === day.lunch.recipeId) || fallbackLunch
          const dinnerRecipe =
            allRecipes.find(recipe => recipe.id === day.dinner.recipeId) || fallbackDinner
          const lunchLocked = isBatchLocked(plan, index, 'lunch')
          const dinnerLocked = isBatchLocked(plan, index, 'dinner')
          const lunchExcluded = isBatchExcludedFromShopping(plan, index, 'lunch')
          const dinnerExcluded = isBatchExcludedFromShopping(plan, index, 'dinner')
          const dayCalories = calculateDayCalories(day, allRecipes)

          return (
            <article
              key={day.dayIndex}
              className="overflow-hidden rounded-md border border-foodini-border bg-white"
            >
              <div className="flex items-center justify-between border-b border-foodini-border bg-foodini-subtle/80 px-4 py-2 sm:px-5">
                <span className="text-sm font-semibold text-foodini-text">Dzień {index + 1}</span>
                <span
                  className="flex items-center gap-1 text-xs font-medium text-foodini-muted sm:text-sm"
                  title={`${dayCalories} kcal na osobę`}
                >
                  <Icon name="flame" size={15} />
                  <span className="hidden sm:inline">{dayCalories} kcal na osobę</span>
                  <span className="sm:hidden">{dayCalories} kcal / os.</span>
                </span>
              </div>

              <div className="divide-y divide-foodini-border/60">
                <MealPlanSlotRow
                  mealType="lunch"
                  slot={day.lunch}
                  recipe={lunchRecipe}
                  dayIndex={index}
                  isLocked={lunchLocked}
                  isExcludedFromShopping={lunchExcluded}
                  onSelectRecipe={onSelectRecipe}
                  onToggleLock={() => onToggleLock(index, 'lunch')}
                  onToggleExcludeFromShopping={() => onToggleExcludeFromShopping(index, 'lunch')}
                  onPickMeal={() => setEditingSlot({ dayIndex: index, mealType: 'lunch' })}
                  onReroll={() => onRerollSlot(index, 'lunch')}
                />
                <MealPlanSlotRow
                  mealType="dinner"
                  slot={day.dinner}
                  recipe={dinnerRecipe}
                  dayIndex={index}
                  isLocked={dinnerLocked}
                  isExcludedFromShopping={dinnerExcluded}
                  onSelectRecipe={onSelectRecipe}
                  onToggleLock={() => onToggleLock(index, 'dinner')}
                  onToggleExcludeFromShopping={() => onToggleExcludeFromShopping(index, 'dinner')}
                  onPickMeal={() => setEditingSlot({ dayIndex: index, mealType: 'dinner' })}
                  onReroll={() => onRerollSlot(index, 'dinner')}
                />
              </div>
            </article>
          )
        })}
      </div>

      {editingSlot && activeEditingSlot && (
        <MealPickerDialog
          key={`${editingSlot.dayIndex}:${editingSlot.mealType}`}
          dayIndex={editingSlot.dayIndex}
          mealType={editingSlot.mealType}
          coversDays={activeEditingSlot.coversDays}
          currentRecipeId={activeEditingSlot.recipeId}
          recipes={allRecipes}
          onChoose={recipeId => {
            if (recipeId !== activeEditingSlot.recipeId) {
              onReplaceSlot(editingSlot.dayIndex, editingSlot.mealType, recipeId)
            }
            setEditingSlot(null)
          }}
          onClose={() => setEditingSlot(null)}
        />
      )}
    </section>
  )
}
