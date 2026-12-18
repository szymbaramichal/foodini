import { useEffect, useRef, useState } from 'react'
import { filterRecipes } from '../domain.ts'
import type { MealType, Recipe } from '../types.ts'
import { Icon } from './Icon.tsx'

interface MealPickerDialogProps {
  dayIndex: number
  mealType: MealType
  coversDays: number
  currentRecipeId: string
  recipes: Recipe[]
  onChoose: (recipeId: string) => void
  onClose: () => void
}

export function MealPickerDialog({
  dayIndex,
  mealType,
  coversDays,
  currentRecipeId,
  recipes,
  onChoose,
  onClose,
}: MealPickerDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [query, setQuery] = useState('')
  const isLunch = mealType === 'lunch'
  const filtered = filterRecipes(recipes, query, [], mealType)
  const dayLabel =
    coversDays === 2 ? `Dzień ${dayIndex + 1} i ${dayIndex + 2}` : `Dzień ${dayIndex + 1}`

  useEffect(() => {
    const node = dialog.current
    if (node && !node.open) {
      node.showModal()
    }
  }, [])

  return (
    <dialog
      ref={dialog}
      className="dialog-modal"
      onClose={onClose}
      onClick={event => {
        if (event.target === event.currentTarget) onClose()
      }}
      aria-labelledby="meal-picker-title"
    >
      <div className="p-5 sm:p-6">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h2
              id="meal-picker-title"
              className="pt-1 text-lg font-semibold text-foodini-text sm:text-xl"
            >
              {isLunch ? 'Wybierz obiad' : 'Wybierz kolację'}
            </h2>
            <p className="mt-0.5 text-[13px] text-foodini-muted">{dayLabel}</p>
          </div>
          <button
            className="btn-icon -mr-2 -mt-1"
            onClick={onClose}
            aria-label="Zamknij wybór posiłku"
          >
            <Icon name="close" />
          </button>
        </div>

        <div className="mb-4 flex items-center gap-2">
          <input
            type="search"
            className="form-input flex-1"
            placeholder={isLunch ? 'Szukaj obiadu lub składnika' : 'Szukaj kolacji lub składnika'}
            aria-label="Szukaj dania lub składnika"
            value={query}
            onChange={event => setQuery(event.target.value)}
          />
          {query.trim() && (
            <button className="btn-text whitespace-nowrap" onClick={() => setQuery('')}>
              Wyczyść
            </button>
          )}
        </div>

        {filtered.length ? (
          <ul className="list-none space-y-2 p-0">
            {filtered.map(recipe => {
              const isCurrent = recipe.id === currentRecipeId
              return (
                <li key={recipe.id}>
                  <button
                    type="button"
                    onClick={() => onChoose(recipe.id)}
                    className={`flex min-h-[44px] w-full cursor-pointer items-center gap-3 rounded-md border p-2.5 text-left transition hover:border-brand hover:bg-brand-light/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand ${
                      isCurrent
                        ? 'border-brand bg-brand-light/50'
                        : 'border-foodini-border bg-white'
                    }`}
                  >
                    <img
                      src={recipe.imageUrl}
                      alt=""
                      className="h-14 w-14 shrink-0 rounded bg-foodini-subtle object-cover"
                      style={{ objectPosition: recipe.imagePosition }}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="text-sm font-semibold leading-snug text-foodini-text sm:text-[15px]">
                          {recipe.name}
                        </span>
                        {isCurrent && (
                          <span className="rounded bg-brand/10 px-1.5 py-0.5 text-[11px] font-medium text-brand">
                            Aktualny
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-xs text-foodini-muted">
                        {recipe.caloriesKcal} kcal · {recipe.prepTimeMinutes} min
                      </p>
                    </div>
                  </button>
                </li>
              )
            })}
          </ul>
        ) : (
          <div className="rounded-md border border-foodini-border bg-foodini-subtle/50 p-6 text-center">
            <p className="text-sm text-foodini-muted">Brak pasujących przepisów.</p>
            <button className="btn-secondary mt-3" onClick={() => setQuery('')}>
              Wyczyść wyszukiwanie
            </button>
          </div>
        )}
      </div>
    </dialog>
  )
}
