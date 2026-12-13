---
name: frisco-shopper
description: >-
  Prepares and fills the grocery shopping cart on frisco.pl based on the active Foodini meal plan shopping list.
  Use this skill whenever the user asks to order groceries, fill the Frisco cart, synchronize shopping items with Frisco,
  or prepare shopping on frisco.pl.
---

# Frisco Shopper Skill (Autonomous Cart Preparation)

This skill enables the agent to completely automate grocery cart preparation on **frisco.pl** based on the active Foodini meal plan shopping list.

> [!IMPORTANT]
> **Safety Rule**: The agent's responsibility is solely to prepare the cart. Never attempt to finalize checkout, pick paid delivery slots, or enter payment details. Leave the prepared cart on the user's account for final review.

---

## Autonomous Workflow (Single Entry Point)

When the user asks to prepare the cart (e.g. _"Przygotuj koszyk Frisco"_, _"Zrób zakupy z Foodini"_):

```mermaid
flowchart TD
    User["Użytkownik: 'Przygotuj koszyk Frisco'"] --> CheckEnv{"1. Sprawdzenie .env"}
    CheckEnv -->|Brak danych| PromptCredentials["Poproś o uzupełnienie .env (EMAIL/HASŁO/SYNC_KEY)"]
    CheckEnv -->|OK| ExecCart["2. Uruchom: npm run frisco prepare"]
    ExecCart --> AuditLog{"3. Audyt logów: błędy dopasowań, ilości, duplikaty lub braki?"}
    AuditLog -->|Tak| AskUser["4. Zapytaj użytkownika (ask_question)"]
    AskUser --> FixCart["Skoryguj koszyk przez updateCartApi i zaktualizuj mappings.json"]
    FixCart --> Report["5. Wyświetl podsumowanie koszyka i link /stn,cart"]
    AuditLog -->|Nie| Report
```

---

### Krok 1: Weryfikacja konfiguracji `.env`

Sprawdź obecność wymaganych zmiennych w `.env` (w katalogu głównym lub `foodini-ui/.env`) **bez wypisywania ich wartości**:

- `FOODINI_SYNC_URL`: adres aplikacji Foodini
- `FOODINI_SYNC_KEY`: klucz synchronizacji gospodarstwa
- `FRISCO_EMAIL`: adres e-mail do konta na Frisco.pl
- `FRISCO_PASSWORD`: hasło do konta na Frisco.pl

Jeśli brakuje danych do Frisco, poinstruuj użytkownika, aby uzupełnił je w `.env` lub zapytaj o nie w czacie.

---

### Krok 2: Uruchomienie automatycznego przygotowania koszyka

Wykonaj z poziomu katalogu `foodini-ui`:

```bash
npm run frisco prepare
```

> [!NOTE]
> Polecenie wymaga dostępu do sieci (API synchronizacji Foodini oraz `frisco.pl`). Domyślnie działa w trybie **headless** i zamyka przeglądarkę po zapisaniu koszyka na koncie użytkownika (użyj `--headful`, jeśli użytkownik poprosi o widoczne okno).

Skrypt automatycznie:

1. Pobiera aktualną listę niekupionych produktów z Foodini przez API synchronizacji.
2. Uruchamia przeglądarkę Playwright z utrwalonym profilem sesji (`~/.foodini-frisco-profile`).
3. Rozpoznaje aktywną sesję (`sessionIdN` + `userIdN`) lub loguje się automatycznie z `.env`.
4. W trybie hybrydowym API dopasowuje produkty z `resources/mappings.json` (po `productId`) albo wyszukuje brakujące przez `/offer/products/query`, przelicza ilości i zapisuje nowe `productId` w `resources/mappings.json`.
5. Atomowo aktualizuje koszyk na koncie przez `PUT /app/commerce/api/v1/users/{userId}/cart`.

---

### Krok 3: Audyt wyników i korekty (Human-in-the-loop)

Skrypt `prepare` automatycznie wybiera pierwszy dostępny wynik wyszukiwania (`available[0]`), dlatego po jego zakończeniu **zawsze przeanalizuj log wyjściowy**, zwracając szczególną uwagę na:

1. **Błędne dopasowania semantyczne** (szczególnie przy liniach `Szukam:` — np. owoce mrożone zamiast warzyw mrożonych, zła kategoria produktu).
2. **Błędne liczby opakowań**:
   - składniki w jednostce `pack` (jeśli brak `packageAmount` w `mappings.json`, skrypt może dodać `1` zamiast wymaganej liczby opakowań),
   - produkty wielosztukowe w `pcs` bez liczby sztuk w nazwie (np. frankfurterki, ogórki kiszone — skrypt może kupić po 1 opakowaniu na każdą sztukę),
   - produkty z ułamkową gramaturą w `kg`/`l` (np. `0.45 Kilogram`).
3. **Duplikaty produktów lub kategorii** (np. ten sam składnik w dwóch jednostkach `tbsp`/`tsp` albo dwa różne masła orzechowe dla `Masło orzechowe` i `Tahini lub masło orzechowe`).
4. **Nienaturalnie drogie warianty BIO/premium** wybrane przy pierwszym wyszukiwaniu oraz **braki** (`BRAK WYNIKÓW`).

Jeżeli wykryjesz powyższe problemy lub braki:

- Użyj narzędzia `ask_question`, aby krótko przedstawić wykryte nieścisłości i zaproponować konkretne korekty.
- Do podglądu alternatywnych produktów możesz użyć `npm run frisco -- search "<fraza>"` (uwaga: komenda `search` **tylko wyszukuje**, nie modyfikuje koszyka).
- Aby wprowadzić zatwierdzone zmiany w koszyku (podmiana produktu, zmiana ilości, usunięcie pozycji), użyj `getCartApi` i `updateCartApi` z `foodini-ui/scripts/frisco-browser.ts` (`PUT /app/commerce/api/v1/users/{userId}/cart`).
- **Zawsze popraw błędne lub niepełne wpisy w `resources/mappings.json`** (w tym `productId`, `preferredQuery`, `packageUnit` oraz `packageAmount`), aby problem nie powtarzał się przy kolejnych zakupach.

---

### Krok 4: Raport i przekazanie gotowego koszyka

Zwróć użytkownikowi zwięzłe podsumowanie:

- **Liczba pozycji w koszyku** (z uwzględnieniem, że Frisco automatycznie dorzuca 1 bezpłatną ulotkę) oraz **łączna wartość koszyka w zł**.
- **Lista wprowadzonych korekt** (jeśli były w Kroku 3).
- **Lista ewentualnych braków** (produkty niedostępne na Frisco do kupienia stacjonarnie).
- **Bezpośredni link do koszyka**: `https://www.frisco.pl/stn,cart` z informacją, że koszyk jest zapisany na koncie użytkownika i czeka na wybór terminu dostawy oraz płatność.

---

## Baza wiedzy i optymalizacja wydajności

Szczegółowa specyfikacja wewnętrznego API Frisco.pl oraz architektury trybu hybrydowego znajduje się w:
👉 [`references/performance-and-api-guide.md`](references/performance-and-api-guide.md)

Kluczowe zasady:

1. **Cache `productId` i gramatur**: Zawsze utrwalaj sprawdzone `productId` oraz `packageUnit` / `packageAmount` w `resources/mappings.json`, aby przy kolejnych zakupach pomijać wyszukiwanie i błędne przeliczenia ilości.
2. **Modyfikacja i usuwanie pozycji przez API**: Preferuj atomowe `PUT /app/commerce/api/v1/users/{userId}/cart` (`updateCartApi`), przekazując docelową listę `{ productId, quantity }`. Usunięcie pozycji polega na pominięciu jej na liście. Fallback UI to przycisk `button.horizontal-product-box__delete-button` na stronie `https://www.frisco.pl/stn,cart`.
3. **Ulotka tygodnia**: Frisco automatycznie dorzuca do każdego koszyka 1 bezpłatną pozycję reklamową (`pid: 157372`, cena `0,00 zł`).
4. **Wewnętrzne API**: Preferuj zapytania REST (`/app/commerce/api/v1/`) zamiast pełnych nawigacji `page.goto()`.
