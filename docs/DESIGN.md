# DESIGN.md — Дизайн-система и фронтенд-спецификация Burmalstu (Liquid Glass)

> **Статус:** канонический стандарт интерфейса университетского портала **Burmalstu**.
> **Синхронизация:** основана на утверждённых эталонных экранах (`Главная`, `Учёба`, `Задачи и нагрузка`, `Планировщик и аналитика нагрузки`, `Успеваемость`, `AI-помощник`, `Мессенджер`, `Университет`, `Навигация по кампусу`, `Новости кампуса`) и актуальной реализации в `frontend/lks/`, а также требованиях [`docs/design-system.md`](design-system.md), [`docs/code-style.md`](code-style.md), [`docs/screens.md`](screens.md), [`docs/features-description.md`](features-description.md), [`docs/api-schema.md`](api-schema.md) и [`backend/sso/docs/api-schema.md`](../backend/sso/docs/api-schema.md).

---

## 1. Философия стиля и идентичность бренда

### 1.1 Визуальная концепция: Academic Liquid Glass
Портал объединяет расписание, учебные задачи, мессенджер, ИИ-помощника и университетские заявки в единой спокойной среде:
1. **Атмосферная глубина вместо плоского белого полотна.** Базовый фон — ледяно-светлое полотно (`#F5F8FD` в светлой теме, `#04070C` в тёмной) с мягкими радиальными световыми пятнами. Панели не «висят в пустоте», а преломляют фон.
2. **Физика матового стекла и строгая иерархия высоты.** Чем выше элемент (шапка, основные панели, плавающий нижний док), тем сильнее `backdrop-filter`, светлее спекулярный верхний блик (`inset 0 1px 0`) и мягче диффузная тень.
3. **Хроматическая сдержанность и смысловые акценты.** Светлая тема использует лазурный акцент (`#0B74FF`), тёмная — ледяной голубой (`#9DC9E1`). Яркие семантические цвета применяются строго по назначению: для типов занятий и событий календаря (`--kind-*`), шести цветовых акцентов интерактивных карточек и иконочных плиток (`--tint-*` / `.card-accent-*`), графиков и уровней интенсивности в аналитике нагрузки, бейджей типов файлов (`PDF`, `DOCX`, `ICS`), статусов заявок и уведомлений.
4. **Точный числовой и табличный ритм.** Время пар (`11:00`, `12:50–14:20`), сетка календаря, длительности и KPI нагрузки (`3 ч 50 мин`) всегда набираются с `font-variant-numeric: tabular-nums` и разделяются тонкими `1px` линиями.
5. **Устойчивость к частичным сбоям и смене контекста.** Каждая стеклянная карточка независима: отказ одного виджета (например, `Входящие`) отображает локальное состояние ошибки внутри своей панели и не блокирует соседние карточки (`Календарь`, `Ближайшие занятия`).

### 1.2 Фирменный знак и шапка бренда
- **Словесный знак:** `Burmalstu` (RU / EN) — `font-weight: 700`, `font-size: 19px`, `letter-spacing: -0.045em`, цвет `--text-primary` (`text-ink`).
- **Графический знак:** три параллельные синусоидальные волны, скруглённые на концах (`viewBox="0 0 24 20"`, размер в шапке `26×22 px` в компоненте `BurmalstuLogo`), в цвете `--accent-primary`.

```svg
<!-- Эталонный SVG логотипа Burmalstu (aria-hidden="true") -->
<svg width="24" height="20" viewBox="0 0 24 20" fill="none" aria-hidden="true">
  <path d="M2 5.2C4.2 3.2 6.8 3.2 9 5.2C11.2 7.2 13.8 7.2 16 5.2C18.2 3.2 20.5 3.2 22 4.6"
        stroke="currentColor" stroke-width="2.2" stroke-linecap="round" />
  <path d="M2 10.2C4.2 8.2 6.8 8.2 9 10.2C11.2 12.2 13.8 12.2 16 10.2C18.2 8.2 20.5 8.2 22 9.6"
        stroke="currentColor" stroke-width="2.2" stroke-linecap="round" />
  <path d="M2 15.2C4.2 13.2 6.8 13.2 9 15.2C11.2 17.2 13.8 17.2 16 15.2C18.2 13.2 20.5 13.2 22 14.6"
        stroke="currentColor" stroke-width="2.2" stroke-linecap="round" />
</svg>
```

- **Компоновка в шапке (Top Bar Lockup):**
  `[SVG 26×22] Burmalstu` → отступ `14px` → левая hairline-граница `border-l border-glass-border pl-3.5` → хлебная крошка текущего раздела (`13px font-medium text-ink-muted`, например `Главная`, `Учёба`, `Успеваемость`, `Мессенджер`, `AI`, `Новости кампуса`).

---

## 2. Токены дизайн-системы и Tailwind CSS 4 (`@theme inline`)

По требованиям [`docs/code-style.md`](code-style.md) все цвета, поверхности, радиусы и тени обеих тем задаются CSS-переменными в [`frontend/lks/src/app/globals.css`](../frontend/lks/src/app/globals.css) и подключаются через `@theme inline`. Запрещено зашивать произвольные hex-значения и тени в JSX-компонентах.

Клиент звонков [`frontend/calling/src/app/globals.css`](../frontend/calling/src/app/globals.css) наследует ту же систему стеклянных поверхностей (дополняя её токенами тёмной видеосцены `--stage-*` и `.btn-danger-solid` по [`docs/live-lectures/DESIGN.md`](live-lectures/DESIGN.md)), а публичные и служебные страницы [`frontend/static-pages/app/portal.css`](../frontend/static-pages/app/portal.css) используют общую Ice/Obsidian палитру и локальный шрифт `Inter`.

### 2.1 Светлая тема (Light — «Ice Liquid Glass», по умолчанию)

| Токен | Значение | Контраст / Примечание | Применение |
| --- | --- | --- | --- |
| `--bg-canvas` | `#F5F8FD` | База полотна | Основной фон страницы (`Tier 0`) |
| `--bg-glow-top` | `radial-gradient(64% 38% at 50% -6%, rgba(147, 197, 253, 0.34) 0%, rgba(219, 234, 254, 0.14) 52%, transparent 100%)` | Декоративное свечение | Верхний рассеянный световой пул |
| `--bg-glow-left` | `radial-gradient(62% 46% at 6% 100%, rgba(166, 204, 255, 0.58) 0%, rgba(214, 232, 255, 0.24) 55%, transparent 100%)` | Декоративное свечение | Левый нижний световой пул |
| `--bg-glow-right` | `radial-gradient(58% 44% at 94% 98%, rgba(178, 212, 255, 0.48) 0%, rgba(224, 238, 255, 0.20) 55%, transparent 100%)` | Декоративное свечение | Правый нижний световой пул |
| `--surface-topbar` | `rgba(255, 255, 255, 0.76)` | `blur(20px) saturate(160%)` | Верхняя липкая полоса шапки |
| `--surface-glass` | `rgba(255, 255, 255, 0.80)` | `blur(20px) saturate(155%)` | Основные панели `Tier 1` |
| `--surface-glass-strong` | `rgba(255, 255, 255, 0.92)` | Повышенная плотность | Диалоги, поповеры, пузыри сообщений, ответы AI |
| `--surface-dock` | `rgba(255, 255, 255, 0.78)` | `blur(28px) saturate(180%)` | Нижний плавающий док (`Tier 3`) |
| `--surface-inset` | `rgba(240, 245, 252, 0.88)` | Утопленная поверхность | Поисковые поля, композеры, фон сегментов (`Tier 2`) |
| `--surface-bento-cell` | `rgba(249, 251, 255, 0.80)` | Внутренняя ячейка | Сетка метаданных `2×2` (`Tier 2`) |
| `--surface-subpanel` | `rgba(255, 255, 255, 0.64)` | `blur(12px) saturate(150%)` | Вложенная стеклянная подложка (`.glass-subpanel`) |
| `--surface-selected` | `rgba(11, 116, 255, 0.11)` | Активное выделение | Выбранная пара, чат, вкладка дока, подложка дедлайнов (`Tier 4`) |
| `--surface-selected-hover` | `rgba(11, 116, 255, 0.16)` | Hover выбранного | Наведение на выбранную строку / карточку дедлайна |
| `--surface-hover` | `rgba(15, 23, 42, 0.04)` | Hover обычного | Наведение на невыбранную строку или icon-кнопку |
| `--surface-scrim` | `rgba(0, 0, 0, 0.28)` | Подложка диалогов | Затемнение за модальными окнами (`bg-scrim`) |
| `--text-primary` | `#0F172A` | `15.4:1` на стекле | Заголовки H1–H3, названия предметов, имена, KPI |
| `--text-secondary` | `#334155` | `8.8:1` на стекле | Текст сообщений, темы занятий, описания задач |
| `--text-muted` | `#566378` | AA на стекле | Подписи полей `2×2`, даты, время в списке, превью |
| `--text-placeholder` | `#6E7D91` | >= `4.0:1` | Плейсхолдеры инпутов (`Поиск сообщений`, `Задать вопрос...`) |
| `--border-hairline` | `rgba(15, 23, 42, 0.08)` | Внутренняя сетка | Разделители строк, ячеек `2×2`, граница шапки |
| `--border-glass-outer` | `rgba(186, 206, 235, 0.52)` | Внешняя грань | Наружная обводка всех стеклянных панелей |
| `--border-glass-specular` | `rgba(255, 255, 255, 0.95)` | Верхний блик | `inset 0 1px 0` световая кромка стекла |
| `--accent-primary` | `#0B74FF` | UI-индикатор / фокус | Активные индикаторы, значки, точки непрочитанного |
| `--accent-cta` / `--accent-cta-ink` | `#0762DE` / `#FFFFFF` | Белый текст `>= 4.5:1` (AA) | Сплошная заливка и текст главных кнопок, дат, счётчиков |
| `--accent-primary-hover` | `#0056D2` | Hover CTA | Наведение на главную кнопку |
| `--accent-primary-active` | `#0047B3` | Active CTA | Нажатие главной кнопки |
| `--accent-primary-soft` | `#E3EEFF` | Мягкая заливка | Чип источника AI, исходящий пузырь, быстрый переход |
| `--accent-primary-text` | `#0558CC` | AA на `#E3EEFF` | Ссылки (`< К календарю`), текст бейджей и активной вкладки |
| `--focus-ring` | `#0B74FF` | `3:1+` UI | Видимый контур фокуса клавиатуры |

### 2.2 Тёмная тема (Dark)

Почти чёрный фон освещают широкие стально-голубые градиенты. Холодные полупрозрачные панели сохраняют читаемость поверх свечения. Ледяной голубой выделяет главные действия, выбранные даты и активную навигацию. Медно-розовый оттенок выделяет предупреждения. Модальные окна затемняют фон через `--surface-scrim`. Свечение, рамки и тени определяет общая тема портала. [Полный набор токенов](../frontend/lks/src/app/globals.css)

Атрибут `data-theme="dark"` на `<html>` включает тёмную палитру. При первом открытии портал использует светлую тему и русский язык независимо от системной темы; явный выбор пользователя сохраняется в `localStorage`.

| Токен | Значение | Применение |
| --- | --- | --- |
| `--bg-canvas` | `#04070C` | Основной фон |
| `--surface-topbar` | `rgba(9, 15, 23, 0.90)` | Верхняя липкая полоса шапки |
| `--surface-glass` | `rgba(14, 25, 36, 0.86)` | Карточки |
| `--surface-glass-strong` | `rgba(24, 39, 53, 0.96)` | Диалоги, входящие сообщения и ответы AI |
| `--surface-dock` | `rgba(15, 26, 38, 0.94)` | Нижний плавающий док (`Tier 3`) |
| `--surface-inset` | `rgba(7, 14, 23, 0.84)` | Поля ввода и вложенные поверхности |
| `--surface-bento-cell` | `rgba(20, 33, 47, 0.93)` | Вложенная сетка метаданных `2×2` |
| `--surface-subpanel` | `rgba(8, 17, 26, 0.65)` | Вложенная стеклянная подложка (`.glass-subpanel`) |
| `--surface-selected` | `rgba(154, 198, 226, 0.17)` | Выбранные элементы и подложка дедлайнов |
| `--surface-selected-hover` | `rgba(154, 198, 226, 0.25)` | Hover выбранного элемента |
| `--surface-hover` | `rgba(191, 219, 238, 0.08)` | Hover невыбранной строки |
| `--surface-scrim` | `rgba(3, 7, 13, 0.72)` | Затемнение за модальными окнами |
| `--text-primary` | `#F0F6FA` | Заголовки и основной текст |
| `--text-secondary` | `#D3E1EB` | Описания и сообщения |
| `--text-muted` | `#AEBFCE` | Подписи и время |
| `--text-placeholder` | `#95AABC` | Подсказки полей |
| `--border-hairline` | `rgba(193, 221, 240, 0.14)` | Внутренние разделители и сетка |
| `--border-glass-outer` | `rgba(160, 197, 224, 0.26)` | Наружная обводка панелей |
| `--border-glass-specular` | `rgba(219, 237, 250, 0.11)` | Верхняя спекулярная кромка |
| `--accent-primary` | `#9DC9E1` | Индикаторы и значки |
| `--accent-cta` / `--accent-cta-ink` | `#B4D7E9` / `#101D28` | Заливка и текст главных кнопок, дат и счётчиков |
| `--accent-primary-hover` / `--accent-primary-active` | `#CCE8F6` / `#8FBCD5` | Наведение и нажатие |
| `--accent-primary-soft` / `--accent-primary-text` | `#253E53` / `#BFDEF0` | Подложка и текст чипов, ссылок и исходящих сообщений |
| `--focus-ring` | `#D1EBFA` | Контур клавиатурного фокуса |

### 2.3 Семантические статусы, типы событий и акценты

Все статусы передаются **одновременно цветом, иконкой/меткой и текстом** — запрещено кодировать смысл только оттенком.

#### Статусы, файлы и демо-маркеры

| Категория | Значение в API / UI | Light (`bg` / `text` / `border`) | Dark (`bg` / `text` / `border`) |
| --- | --- | --- | --- |
| **Формат: Онлайн (бейдж в деталях)** | `online` / `Онлайн` | `#E3EEFF` / `#0558CC` / `rgba(11,116,255,0.14)` | `#253E53` / `#BFDEF0` / `--border-hairline` |
| **Формат: Очно (бейдж в деталях)** | `offline` / `Очно` | `#F1F5F9` / `#334155` / `rgba(15,23,42,0.08)` | `--surface-inset` / `--text-secondary` / `--border-hairline` |
| **Файл: PDF** | `PDF` | `#FDECEC` / `#B92B2B` / `transparent` | `#412735` / `#F3B2BE` / `transparent` |
| **Файл: DOCX** | `DOCX` | `#E3EEFF` / `#0558CC` / `transparent` | `#253E53` / `#BFDEF0` / `transparent` |
| **Файл: ICS** | `ICS` | `#EFEAFF` / `#5535BF` / `transparent` | `#343148` / `#DED5F2` / `transparent` |
| **Успех / Одобрено** | `approved`, `resolved`, `done` | `#E8F8EF` / `#137A42` / `#BCEAD0` | `#20382E` / `#B1DEC1` / `#436E57` |
| **Ожидание / В работе** | `pending`, `in_progress` | `#FFF6E5` / `#9A5B00` / `#FDE2B2` | `#413029` / `#F0B298` / `#805A48` |
| **Конфликт / Ошибка / Отказ** | `conflict`, `rejected`, `error` | `#FDECEC` / `#B92B2B` / `rgba(185,43,43,0.28)` | `#412735` / `#F3B2BE` / `#7D4D61` |
| **Отменено / Архив** | `cancelled`, `closed` | `--surface-inset` / `--text-secondary` / `--border-hairline` | `--surface-inset` / `--text-muted` / `--border-hairline` |
| **Демо-маркер** | `demo` | `--surface-inset` / `--text-secondary` / `--border-hairline` | `--surface-inset` / `--text-secondary` / `--border-hairline` |

#### Vivid-палитра расписания и календаря (`--kind-*`)

Карточки сетки (`.cal-event-card`, `.cal-agenda-card`) и маркеры типов занятий/нагрузки используют 8 насыщенных цветовых категорий (`bg / line / ink`):

| Тип | Класс | Light (`bg` / `line` / `ink`) | Dark (`bg` / `line` / `ink`) |
| --- | --- | --- | --- |
| **Лекция** | `.kind-lecture` | `#DBEAFE` / `#2563EB` / `#1D4ED8` | `#153461` / `#3B82F6` / `#93C5FD` |
| **Семинар** | `.kind-seminar` | `#D1FAE5` / `#059669` / `#047857` | `#0F3D33` / `#10B981` / `#6EE7B7` |
| **Практика** | `.kind-practice` | `#FFEDD5` / `#F97316` / `#9A3412` | `#472512` / `#FB923C` / `#FDBA74` |
| **Онлайн-пара** | `.is-online` / `.kind-online` | `#EDE9FE` / `#7C3AED` / `#6D28D9` | `#2E1D5E` / `#A78BFA` / `#DDD6FE` |
| **Учебный план** | `.kind-planned` | `#E0F2FE` / `#0284C7` / `#0369A1` | `#11384D` / `#38BDF8` / `#BAE6FD` |
| **Личное событие** | `.kind-personal` | `#FCE7F3` / `#DB2777` / `#BE185D` | `#4C1938` / `#F472B6` / `#FBCFE8` |
| **Пересдача** | `.kind-retake` | `#FFE4E6` / `#E11D48` / `#BE123C` | `#4C1726` / `#FB7185` / `#FECDD3` |
| **Событие группы** | `.kind-groupEvent` | `#CCFBF1` / `#0D9488` / `#0F766E` | `#113B3A` / `#2DD4BF` / `#99F6E4` |

- **Модификаторы событий:** `.is-online` перекрывает цвет карточки фиолетовой палитрой и добавляет внутреннее кольцо `inset 0 0 0 1.5px`; `.is-planned` задаёт пунктирный контур `1.5px dashed`; `.is-moved` делает левую акцентную полосу пунктирной; `.is-cancelled` снижает непрозрачность до `0.62` и перечёркивает заголовок; `.cal-now-line` рисует светящуюся линию текущего времени цветом `--status-danger`.

#### Акцентные оттенки карточек, иконочных плиток и интерактивная оптика (`--tint-*`)

Шесть цветовых акцентов для `InteractiveCard` (`.card-accent-*`) и иконочных контейнеров в списках и шапках карточек:

| Акцент | Класс | Light (`bg` / `ink`) | Dark (`bg` / `ink`) |
| --- | --- | --- | --- |
| `blue` | `.card-accent-blue` | `rgba(11, 116, 255, 0.12)` / `#0558CC` | `rgba(125, 172, 201, 0.17)` / `#B1D5E8` |
| `teal` | `.card-accent-teal` | `rgba(13, 148, 136, 0.12)` / `#0F766E` | `rgba(111, 172, 154, 0.18)` / `#A8D7CE` |
| `violet` | `.card-accent-violet` | `rgba(124, 58, 237, 0.12)` / `#6D28D9` | `rgba(162, 155, 201, 0.17)` / `#CFC7EB` |
| `amber` | `.card-accent-amber` | `rgba(217, 119, 6, 0.13)` / `#B45309` | `rgba(203, 140, 113, 0.19)` / `#F0B298` |
| `emerald` | `.card-accent-emerald` | `rgba(22, 163, 74, 0.12)` / `#15803D` | `rgba(126, 181, 139, 0.18)` / `#B5DCC1` |
| `rose` | `.card-accent-rose` | `rgba(225, 29, 72, 0.12)` / `#BE123C` | `rgba(205, 130, 148, 0.17)` / `#EFB4C3` |

- **Токены оптики карточек:** `--glass-sheen`, `--card-spotlight`, `--card-border-glow`, `--card-dot-color`, `--card-rim-highlight` (`#38BDF8` в Light, `#C6E5F6` в Dark), `--shadow-card-hover` и `--shadow-cta-hover`.

#### Интенсивность нагрузки (`LoadIntensity`)

| Уровень | RU / EN | Цветовая схема (`intensityBadgeClass` / график) |
| --- | --- | --- |
| `light` | `Лёгкая` / `Light` | `--status-success-*` |
| `balanced` | `Сбалансированная` / `Balanced` | `--kind-lecture-*` |
| `elevated` | `Повышенная` / `Elevated` | `--status-warning-*` |
| `high` | `Высокая` / `High` | `--status-danger-*` |

### 2.4 Геометрия, слои z-index и движение

| Группа токенов | Токен | Значение | Назначение |
| --- | --- | --- | --- |
| **Радиусы** | `--radius-panel` | `24px` (`1.5rem`, `rounded-3xl`) | Основные стеклянные панели (`Tier 1`) |
| | `--radius-inset` | `16px` (`1rem`) | Сетка `2×2`, композеры, пузыри сообщений |
| | `--radius-row` | `14px` (`0.875rem`) | Выбранные строки списков и быстрые вопросы |
| | `--radius-chip` | `10px` (`0.625rem`) | Бейджи файлов (`7px`), кнопка отправки (`10px`), иконочные плитки (`12px`) |
| | `--radius-pill` | `9999px` | Кнопки-пилюли, док, чипы статусов, поиск |
| **Размеры каркаса** | `--header-h` | `56px` | Липкая верхняя шапка |
| | `--dock-h` | `54px` (`min-h-[54px]`) | Плавающий нижний док |
| | `--page-max-w` | `1360px` | Максимальная ширина контента |
| | `--gutter` | `20px` (`gap-5` / `gap-4`) | Зазор между секциями и карточками |
| | `--page-pb` | `112px` (`max(112px, calc(92px + env(safe-area-inset-bottom)))`) | Безопасный нижний отступ над доком |
| **Слои (`z-index`)** | `z-0` / `z-10` | `0` / `10` | Полотно (`0`, фон свечения `-1`), стеклянные карточки (`10`) |
| | `z-20` / `z-30` | `20` / `30` | Внутренние шапки списков (`20`), Top Header (`30`) |
| | `z-40` / `z-50` / `z-60` | `40` / `50` / `60` | Док (`40`), модалки/поповеры (`50`), тосты и skip-link (`60`) |
| **Анимация** | `--ease-glass` | `cubic-bezier(0.22, 1, 0.36, 1)` | Плавное торможение без отскока |
| | `--dur-fast` / `--dur-base` | `150ms` / `220ms` | Hover/press кнопок (`150–160ms`), переходы вкладок и блика (`220–260ms`) |
| | `glow-drift` / `card-rim-spin` | `16s` / `4.5s` | Медленный дрейф фоновых пятен (`.app-canvas-ambient`) и вращение световой кромки (`.glass-card-rim` через `@property --card-rim-angle`) |
| | `overview-reveal` / `campus-route-flow` | `360ms` (+`80ms`) / `1.8s` | Появление карточек и бегущий пунктир маршрута на схеме кампуса |
| | `framer-motion` (`MotionConfig reducedMotion="user"`) | spring `stiffness: 380–440, damping: 32–34` | Перетекание активной таблетки (`layoutId` в `FloatingDock`, `SegmentedControl`), появление `GlassModal` и `ToastRegion`, анимация SVG-графиков и прогресс-баров |

### 2.5 Опорный блок `frontend/lks/src/app/globals.css` (Tailwind CSS 4)

Ниже приведены ключевые декларации светлой темы, `@theme inline`, компонентных утилит и правил доступности. Полные списки токенов тёмной темы (`[data-theme="dark"]`), `--kind-*` и `--tint-*` хранятся в [`frontend/lks/src/app/globals.css`](../frontend/lks/src/app/globals.css).

```css
@import "tailwindcss";

@property --card-rim-angle {
  syntax: "<angle>";
  inherits: false;
  initial-value: 0deg;
}

@property --card-glow {
  syntax: "<number>";
  inherits: true;
  initial-value: 0;
}

:root {
  color-scheme: light;
  --bg-canvas: #f5f8fd;
  --bg-glow-top: radial-gradient(64% 38% at 50% -6%, rgba(147, 197, 253, 0.34) 0%, rgba(219, 234, 254, 0.14) 52%, transparent 100%);
  --bg-glow-left: radial-gradient(62% 46% at 6% 100%, rgba(166, 204, 255, 0.58) 0%, rgba(214, 232, 255, 0.24) 55%, transparent 100%);
  --bg-glow-right: radial-gradient(58% 44% at 94% 98%, rgba(178, 212, 255, 0.48) 0%, rgba(224, 238, 255, 0.20) 55%, transparent 100%);

  --surface-topbar: rgba(255, 255, 255, 0.76);
  --surface-glass: rgba(255, 255, 255, 0.80);
  --surface-glass-strong: rgba(255, 255, 255, 0.92);
  --surface-dock: rgba(255, 255, 255, 0.78);
  --surface-inset: rgba(240, 245, 252, 0.88);
  --surface-bento-cell: rgba(249, 251, 255, 0.80);
  --surface-subpanel: rgba(255, 255, 255, 0.64);
  --surface-selected: rgba(11, 116, 255, 0.11);
  --surface-selected-hover: rgba(11, 116, 255, 0.16);
  --surface-hover: rgba(15, 23, 42, 0.04);
  --surface-scrim: rgba(0, 0, 0, 0.28);

  --text-primary: #0f172a;
  --text-secondary: #334155;
  --text-muted: #566378;
  --text-placeholder: #6e7d91;

  --border-hairline: rgba(15, 23, 42, 0.08);
  --border-glass-outer: rgba(186, 206, 235, 0.52);
  --border-glass-specular: rgba(255, 255, 255, 0.95);
  --glass-sheen: rgba(255, 255, 255, 0.55);
  --card-spotlight: rgba(255, 255, 255, 0.68);
  --card-border-glow: rgba(11, 116, 255, 0.42);
  --card-dot-color: rgba(11, 116, 255, 0.24);
  --card-rim-highlight: #38bdf8;

  --accent-primary: #0b74ff;
  --accent-cta: #0762de;
  --accent-cta-ink: #ffffff;
  --accent-primary-hover: #0056d2;
  --accent-primary-active: #0047b3;
  --accent-primary-soft: #e3eeff;
  --accent-primary-text: #0558cc;
  --focus-ring: #0b74ff;

  --shadow-glass: 0 8px 32px -4px rgba(15, 35, 75, 0.06), 0 2px 8px -2px rgba(15, 35, 75, 0.03);
  --shadow-card-hover: 0 18px 44px -10px rgba(11, 55, 130, 0.16), 0 6px 16px -4px rgba(15, 35, 75, 0.06);
  --shadow-dock: 0 12px 36px -6px rgba(15, 40, 90, 0.14), 0 4px 12px -2px rgba(15, 40, 90, 0.06);
  --shadow-cta: 0 8px 20px -4px rgba(7, 98, 222, 0.34);
  --shadow-cta-hover: 0 12px 26px -4px rgba(7, 98, 222, 0.44);
}

/* Значения [data-theme="dark"], --kind-* и --tint-* см. в frontend/lks/src/app/globals.css */

@theme inline {
  --font-sans: "Inter Variable", "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  --font-mono: "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace;

  --color-canvas: var(--bg-canvas);
  --color-topbar: var(--surface-topbar);
  --color-glass: var(--surface-glass);
  --color-glass-strong: var(--surface-glass-strong);
  --color-dock: var(--surface-dock);
  --color-inset: var(--surface-inset);
  --color-bento-cell: var(--surface-bento-cell);
  --color-selected: var(--surface-selected);
  --color-selected-hover: var(--surface-selected-hover);
  --color-hover: var(--surface-hover);
  --color-scrim: var(--surface-scrim);

  --color-ink: var(--text-primary);
  --color-ink-secondary: var(--text-secondary);
  --color-ink-muted: var(--text-muted);
  --color-placeholder: var(--text-placeholder);

  --color-hairline: var(--border-hairline);
  --color-glass-border: var(--border-glass-outer);

  --color-accent: var(--accent-primary);
  --color-accent-cta: var(--accent-cta);
  --color-accent-cta-ink: var(--accent-cta-ink);
  --color-accent-hover: var(--accent-primary-hover);
  --color-accent-active: var(--accent-primary-active);
  --color-accent-soft: var(--accent-primary-soft);
  --color-accent-text: var(--accent-primary-text);
  --color-focus: var(--focus-ring);

  --color-danger: var(--status-danger);
  --color-danger-bg: var(--status-danger-bg);
  --color-danger-border: var(--status-danger-border);

  --color-success: var(--status-success);
  --color-success-bg: var(--status-success-bg);
  --color-success-border: var(--status-success-border);

  --color-warning: var(--status-warning);
  --color-warning-bg: var(--status-warning-bg);
  --color-warning-border: var(--status-warning-border);

  --shadow-glass: var(--shadow-glass);
  --shadow-dock: var(--shadow-dock);
  --shadow-cta: var(--shadow-cta);
}

@layer components {
  .app-canvas {
    position: relative;
    min-height: 100dvh;
    isolation: isolate;
    background-color: var(--bg-canvas);
    background-image: var(--bg-glow-top), var(--bg-glow-left), var(--bg-glow-right);
    background-attachment: fixed;
    color: var(--text-primary);
  }

  .app-canvas-ambient {
    position: fixed;
    inset: 0;
    z-index: -1;
    pointer-events: none;
    background-image: var(--bg-glow-top), var(--bg-glow-left), var(--bg-glow-right);
    animation: glow-drift 16s ease-in-out infinite;
  }

  .glass-topbar {
    background-color: var(--surface-topbar);
    backdrop-filter: blur(20px) saturate(160%);
    -webkit-backdrop-filter: blur(20px) saturate(160%);
    border-bottom: 1px solid var(--border-hairline);
    box-shadow: inset 0 -1px 0 var(--border-hairline);
  }

  .glass-panel {
    position: relative;
    background-color: var(--surface-glass);
    backdrop-filter: blur(20px) saturate(155%);
    -webkit-backdrop-filter: blur(20px) saturate(155%);
    border: 1px solid var(--border-glass-outer);
    border-radius: 24px;
    box-shadow: var(--shadow-glass), inset 0 1px 0 var(--border-glass-specular);
  }

  .glass-dock {
    background-color: var(--surface-dock);
    backdrop-filter: blur(28px) saturate(180%);
    -webkit-backdrop-filter: blur(28px) saturate(180%);
    border: 1px solid var(--border-glass-outer);
    border-radius: 9999px;
    box-shadow: var(--shadow-dock), inset 0 1px 1px var(--border-glass-specular);
  }

  .glass-inset {
    background-color: var(--surface-inset);
    border: 1px solid var(--border-hairline);
  }

  .glass-strong {
    background-color: var(--surface-glass-strong);
    backdrop-filter: blur(24px) saturate(165%);
    -webkit-backdrop-filter: blur(24px) saturate(165%);
    border: 1px solid var(--border-glass-outer);
    box-shadow: var(--shadow-glass), inset 0 1px 0 var(--border-glass-specular);
  }

  /* Интерактивная оптика (.glass-card-interactive, .glass-card-dotgrid, .glass-card-rim, .glass-subpanel)
     и классы кнопок (.btn-primary-pill, .btn-glass-pill, .btn-danger-pill, .btn-square-submit, .tabular-num)
     определены полностью в frontend/lks/src/app/globals.css */
}

@supports not (backdrop-filter: blur(1px)) {
  .glass-panel,
  .glass-dock,
  .glass-topbar,
  .glass-strong {
    background-color: var(--bg-canvas);
  }
}

@media (forced-colors: active) {
  .glass-panel,
  .glass-dock,
  .glass-inset,
  .glass-strong,
  .glass-subpanel,
  .glass-card-interactive,
  .cal-event-card {
    border: 1px solid CanvasText;
  }
  .glass-card-interactive::before,
  .glass-card-interactive::after,
  .glass-card-dotgrid {
    display: none;
  }
  [aria-pressed="true"],
  [aria-current="page"] {
    outline: 2px solid Highlight;
  }
}

@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
    scroll-behavior: auto !important;
  }
  .app-canvas-ambient {
    animation: none !important;
  }
  .glass-card-interactive,
  .glass-card-interactive:hover,
  .glass-card-interactive:active {
    transform: none !important;
  }
  .glass-card-interactive.glass-card-rim::after,
  .btn-primary-pill::before {
    animation: none !important;
    display: none;
  }
}
```

---

## 3. Типографика и правила форматирования данных

### 3.1 Гарнитура и автономность
- **UI-шрифт:** `Inter Variable` подключается в [`frontend/lks/src/app/layout.tsx`](../frontend/lks/src/app/layout.tsx) из локального пакета `@fontsource-variable/inter` (встраивается в бандл на этапе сборки и работает **полностью без интернета**, без обращений к внешним CDN), fallback: `"Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`. В `frontend/calling` и `frontend/static-pages` те же подмножества `cyrillic` и `latin` подключены через локальные `@font-face` WOFF2.
- **Моноширинный шрифт:** `JetBrains Mono` (`@fontsource/jetbrains-mono/400.css` в LKS и локальный WOFF2 в `calling`, fallback `ui-monospace, SFMono-Regular, Menlo, monospace`) — для `requestId` ошибок, кодов подтверждения и индикаторов горячих клавиш (`⌘K`).

### 3.2 Иерархия размеров

| Уровень | Desktop / Mobile | Вес | Line-height | Tracking | Примеры |
| --- | --- | --- | --- | --- | --- |
| **Page H1** | `2rem` (`32px`) / `1.625rem` (`26px`) | `700` | `1.15` | `-0.025em` | `Привет, Артём!`, `Учёба`, `Мессенджер`, `AI-помощник` |
| **Detail / KPI H2** | `1.625rem` (`26px`) / `1.375rem` (`22px`) | `700` | `1.20` | `-0.02em` | `Алгоритмизация и программирования`, `3 ч 50 мин` |
| **Card Title H3** | `1.1875rem` (`19px`) | `700` | `1.30` | `-0.015em` | `Занятия`, `Календарь`, `Ближайшие занятия`, `Входящие` |
| **Section Title** | `0.9375rem` (`15px`) | `600` | `1.35` | `-0.01em` | `Тема занятия`, `Задача к занятию`, `Предстоит`, `Готово` |
| **Body / Item** | `0.875rem`–`0.9375rem` (`14–15px`) | `500` / `400` | `1.45` | `0` | Названия пар, сообщения чата, ответы AI |
| **Meta / Label** | `0.8125rem` (`13px`) | `500` / `400` | `1.35` | `0` | Подписи в сетке `2×2`, подзаголовки задач, превью |
| **Micro / Badge** | `0.75rem` (`12px`) | `600` / `500` | `1.20` | `0.01em` | `Онлайн`, `Очно`, `PDF`, `DOCX`, `ICS`, время `10:24` |

### 3.3 Правила форматирования дат, чисел и переполнения
- **Даты и интервалы:** в часовом поясе портала/пользователя (из ISO 8601 со смещением):
  - Заголовок дня: `9 декабря` (RU) / `Dec 9` (EN)
  - Полный интервал пары: `9 декабря, 12:50–14:20` (RU) / `Dec 9, 12:50–14:20` (EN) (используется короткое тире `–` без пробелов вокруг времени).
  - Относительные метки в мессенджере: `10:24` (сегодня), `Вчера, 18:40` / `Yesterday, 18:40`, `8 дек` / `Dec 8`.
  - Длительность задач: `1 ч 45 мин` / `1h 45m`, `50 мин` / `50m`.
- **Числа:** везде `tabular-nums`, чтобы столбцы времени и календарная сетка не «прыгали».
- **Переполнение строк:**
  - Заголовки в правой детальной карточке (`Алгоритмизация и программирования`) свободно переносятся.
  - В левом списке расписания и задач — максимум 2 строки (`line-clamp-2`).
  - В превью сообщений (`Входящие` и список чатов) — строго 1 строка (`truncate`) с `min-w-0` у flex-родителя.

---

## 4. Каркас приложения, навигация и ролевая модель

### 4.1 Глобальный App Shell

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ [≈ Burmalstu | Учёба]       [Сеть|Демо] [👥 ИУ5-12/4] [🔍 Поиск ⌘K] [А Артём ⌄] │  <- Top Header (56px, sticky)
├──────────────────────────────────────────────────────────────────────────────┤
│                                                                              │
│  Page H1 + Подзаголовок / < К календарю                 [ + Добавить задачу ] │  <- Page Header
│                                                                              │
│  ┌─────────────────────┐  ┌───────────────────────────────────────────────┐  │
│  │                     │  │                                               │  │
│  │  Left Glass Panel   │  │          Primary Detail / Bento Panel         │  │
│  │     (Tier 1)        │  │                   (Tier 1)                    │  │
│  │                     │  │                                               │  │
│  └─────────────────────┘  └───────────────────────────────────────────────┘  │
│                                                                              │
│                          pb-28 (112px safe zone)                             │
│          ╭────────────────────────────────────────────────────────╮          │
│          │ Главная · Календарь · Учёба · AI · Мессенджер · Университет │          │
│          ╰────────────────────────────────────────────────────────╯          │
└──────────────────────────────────────────────────────────────────────────────┘
```

### 4.2 Верхняя панель (`TopHeader`, `min-h-[56px]`)
- **Слева:** ссылка-логотип на `/` (`Burmalstu`, либо `/teacher` в кабинете преподавателя) + вертикальный разделитель `border-l border-glass-border` + текущий раздел.
- **Справа в студенческом интерфейсе:** чип режима работы (`Сеть` / `Live` или `Демо` / `Demo`), кнопка выбора потока/группы (`👥 ИУ5-12/4`, скрыта на `< sm`, открывает диалог `group`), кнопка поиска по порталу (`Поиск` + бейдж `⌘K` на десктопе, иконка на мобильном, `Cmd/Ctrl+K`) и кнопка профиля (`UserAvatar` + имя + шеврон), открывающая `account-menu`. На узком экране у профиля остаётся аватар, доступное имя кнопки включает имя пользователя.
- **Меню профиля (`account-menu`):** единый Liquid Glass поповер со сводкой пользователя и ролевым чипом, плитками навигации (на мобильном `< sm` — также строка выбора группы `Группа`, далее `Личный кабинет`, `Настройки`, `Обращения в службы`, для ролей `teacher` и `admin` также `Подбор аудиторий` и `Заявки на аудитории`; переход в `/admin` для администратора вынесен на страницу `/profile`), встроенными переключателями **Темы** (`Светлая | Тёмная`) и **Языка** (`RU | EN`) на базе `SegmentedControl`, а также выходом из SSO (`Выйти` в живом режиме) или сбросом демоданных (`Сбросить демоданные` в деморежиме). На экранах `/auth` и `/teacher` без меню профиля переключатели языка и темы сохраняются прямо в шапке (а на `/teacher` также кнопка выхода).
- **Учебная группа** выбирается в диалоге `group` (из шапки или `/profile`). В рабочем приложении список доступных групп поступает из `GET /groups`. При смене группы отменяются устаревшие запросы, а помощник заново читает расписание.

### 4.3 Нижний плавающий док и ролевое расширение маршрутов
Нижний док фиксирован по центру (`fixed inset-x-0 bottom-0 z-40`), содержит шесть основных разделов с плавным перетеканием активной подложки (`framer-motion` `layoutId="burmalstu-dock-pill"`) и счётчиком непрочитанных чатов на пункте `Мессенджер`.

| Слот дока | Маршрут | RU / EN | Компактно (`< md`) | Иконка (Lucide) |
| --- | --- | --- | --- | --- |
| 1 | `/` | `Главная` / `Home` | `Главная` / `Home` | `Home` |
| 2 | `/calendar` | `Календарь` / `Calendar` | `Календ.` / `Cal` | `CalendarDays` |
| 3 | `/study` | `Учёба` / `Study` | `Учёба` / `Study` | `GraduationCap` |
| 4 | `/ai` | `AI` / `AI` | `AI` / `AI` | `Sparkles` |
| 5 | `/messages` | `Мессенджер` / `Messages` | `Чаты` / `Chats` | `MessageCircle` |
| 6 | `/university` | `Университет` / `University` | `Вуз` / `Campus` | `Building2` |

**Подсветка активного пункта и маршруты вне дока:**
- **`Календарь`:** подсвечивается на `/calendar` и `/schedule?view=calendar`.
- **`Учёба`:** подсвечивается на `/study`, `/curriculum`, `/grades`, `/schedule` (без `view=calendar`) и `/lesson/*`.
- **`Университет`:** подсвечивается на `/university`, `/news` и `/navigation`.
- **Без подсветки в доке:** `/planner`, `/lead`, `/profile`, `/settings` (включая `/settings/integrations`), `/rooms`, `/requests`, `/tickets`, `/admin` открываются из карточек, `PageHeader`, поиска (`Cmd/Ctrl+K`) или `account-menu`.
- **Ролевые ограничения (`/rooms`, `/requests`, `/admin`):** панель администратора `/admin` доступна только при `role === 'admin'`; кнопки создания и согласования заявок не рендерятся ролям без прав (сервер перепроверяет права независимо).

### 4.4 Адаптивные брейкпоинты

| Диапазон | Сетка | Поведение Master-Detail (`/schedule`, `/messages`, `/ai`, `/navigation`) | Поведение дока и отступов |
| --- | --- | --- | --- |
| **Desktop (`>= 1280px`)** | `max-w-[1360px]`, `px-6`, `gap-5` | Левая панель `340px` + правая `1fr` рядом | Полный док (иконка + текст) |
| **Laptop (`1024–1279px`)** | `px-6`, `gap-5` | Левая панель `300px–320px` + правая `1fr` | Полный док |
| **Tablet (`768–1023px`)** | `px-5`, `gap-4` | Одноколоночный стек или переключатель Список/Детали | Полный док |
| **Compact / Mobile (`< 768px`)** | `px-4`, `gap-3.5` | Режим drill-down или стек с кнопкой `< Назад` | Компактный док (`w-full`, иконки + короткие подписи `10px`) с отступом `env(safe-area-inset-bottom)` |

---

## 5. Спецификация компонентов

### 5.1 Кнопки и переключатели
- **`PrimaryPill` (`.btn-primary-pill`)** (`Войти в конференцию`, `+ Добавить задачу`, `Отправить заявку`, `Одобрить`):
  - `min-h-10 px-5 rounded-full bg-accent-cta text-accent-cta-ink text-[14px] font-semibold shadow-cta` с верхним линейным бликом и скользящим световым лучом при наведении (`@media (hover: hover) and (pointer: fine)` при `prefers-reduced-motion: no-preference`).
  - Состояние `loading`: спиннер `Loader2` `16px` слева, текст не прыгает, `disabled` (`opacity: 0.48`) без повторной отправки.
- **`GlassPill` (`.btn-glass-pill`)** (`Все задачи`, `Режим старосты`, `[👥 ИУ5-12/4]`):
  - `min-h-9 px-[0.95rem] rounded-full bg-glass-strong border border-glass-border shadow-glass text-ink text-[13px] font-semibold`.
- **`DangerPill` (`.btn-danger-pill`)** (`Выйти`, `Сбросить демоданные`, `Удалить`):
  - `min-h-9 px-[0.95rem] rounded-full bg-danger-bg border border-danger-border text-danger text-[13px] font-semibold`. Для необратимого действия требуется подтверждение в `GlassModal`. (В `frontend/calling` для «Завершить для всех» дополнительно используется `.btn-danger-solid`.)
- **`RoundButton` и `AccentLinkButton`:**
  - `RoundButton`: `34×34px` (`h-[34px] w-[34px] rounded-full`), вариант по умолчанию (`bg-glass-strong border-glass-border shadow-glass`) и `ghost` (`hover:bg-hover`).
  - `AccentLinkButton`: `min-h-[33px] text-[13px] font-semibold text-accent-text`.
- **`SegmentedControl` (`Предстоит | Выполнено`, `По типам | Кривая ритма`, `Тема`, `Язык`):**
  - Контейнер: `glass-inset inline-flex flex-wrap items-center rounded-[18px] sm:rounded-full p-[3px]` с `role="group"`.
  - Сегменты (`aria-pressed`): `min-h-[28px] rounded-full px-3 py-1 text-[12px] font-semibold`, активный фон `bg-selected shadow-xs` перетекает через `framer-motion` `layoutId`, опциональный счётчик `count` в пилюле `tabular-num bg-hover`.
- **Submit Square-Rounded Button (`.btn-square-submit`, в композерах сообщений и AI):**
  - `w-9 h-9 rounded-[10px] bg-accent-cta text-accent-cta-ink shadow-cta flex items-center justify-center shrink-0`; disabled при пустом поле (`opacity: 0.45 cursor-not-allowed`).

### 5.2 Списки и интерактивные строки
- **Строка занятия в левой панели (`11:00 | Физическая культура и спорт`):**
  - Контейнер: `relative flex items-center gap-3 px-3.5 py-3 rounded-[14px] text-left transition-colors`.
  - Левая колонка времени: `w-11 shrink-0 tabular-nums text-[13px] text-ink-muted`.
  - Вертикальный разделитель: `w-px self-stretch my-0.5 bg-hairline`.
  - Выбранная строка: `bg-selected` + левая вертикальная акцентная полоска `absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-full bg-accent`, время и название `font-semibold text-ink`.
- **Строка диалога в Мессенджере (`УО Учебный офис 10:24`):**
  - Слева слот `w-2.5 flex justify-center shrink-0`: для непрочитанного — точка `w-1.5 h-1.5 rounded-full bg-accent`, для прочитанного — пустое место той же ширины для ровной вертикали аватаров.
  - Аватар-монограмма: `w-9 h-9 rounded-full flex items-center justify-center text-[12px] font-semibold shrink-0` (`bg-accent-soft text-accent-text` по умолчанию, либо нейтральный `#ECEFF8 / #475569` для разнообразия контактов).
  - Справа: заголовок (имя `font-semibold truncate` + время `tabular-nums text-[12px] text-ink-muted shrink-0`) и строка превью (`text-[13px] text-ink-muted truncate`).
- **Строка задачи (`Предстоит` / `Готово`):**
  - Кастомный чекбокс `w-5 h-5 rounded-full`: невыполненный `border-[1.5px] border-placeholder bg-transparent`, выполненный `bg-accent-cta border-accent-cta text-accent-cta-ink` с галочкой `12px`. Кликабельная область минимум `40×40px` (через невидимый padding).
  - Справа: метаданные `9 декабря · 1 ч 45 мин` (`tabular-nums text-[13px] text-ink-muted shrink-0`).
- **Строка документа (`PDF Памятка студента ↓`):**
  - Цветной бейдж расширения `min-w-[44px] h-6 px-2 rounded-md text-[11px] font-bold tracking-wide` + название `truncate` + кнопка скачивания `w-8 h-8 rounded-full hover:bg-hover`.

### 5.3 Вложенные блоки и карточки данных
- **Сетка метаданных `2×2`:**
  - Внешний контейнер: `rounded-2xl bg-bento-cell border border-hairline grid grid-cols-1 sm:grid-cols-2 overflow-hidden`.
  - Разделители: `1px solid var(--border-hairline)` между строками и столбцами (крестовина).
  - Внутри ячейки (`px-4 py-3.5 flex items-start gap-3`): иконка `18px text-ink-muted mt-0.5 shrink-0`, подпись `text-[12px] text-ink-muted`, значение `text-[14px] font-semibold text-ink`.
- **Пузыри сообщений и карточки AI:**
  - Входящий пузырь: аватар `28px` + карточка `bg-glass-strong border border-hairline rounded-2xl rounded-tl-[6px] px-4 py-3 max-w-[78%]`; таймстамп `12px text-ink-muted tabular-nums` в конце строки или внизу справа.
  - Исходящий пузырь: справа, `bg-accent-soft text-ink rounded-2xl rounded-tr-[6px] px-4 py-2.5 max-w-[78%]`.
  - **Карточка ответа AI:** иконка `Sparkles` (`16px text-accent`) слева от тела; жирная главная строка вывода; список фактов (`Сегодня, 15:10–16:40`, `Конгресс-холл, ауд. 637к`); чипы источников `sources` (`inline-flex items-center gap-1.5 rounded-full bg-accent-soft text-accent-text px-3 py-1 text-[12px] font-medium`). Если ответ AI содержит черновик обращения (`action`), ниже отображается карточка предпросмотра с явной кнопкой `Подтвердить отправку` (без автоматического создания записи).
- **Виджет и аналитика нагрузки (`StudyWorkload` и `WorkloadAnalytics`):**
  - **Компактная карточка `StudyWorkload` на `/study`:** заголовок с иконочной плиткой (`--tint-teal`) + бейдж интенсивности (`intensityBadgeClass`), крупный KPI (`3 ч 50 мин`, `text-3xl font-bold tabular-nums`) + `осталось по задачам`, сегментированная шкала `По типам задач` (`homework`, `prep`, `other` цветами `--kind-lecture-line`, `--kind-online-line`, `--kind-seminar-line`), список полос `По дням сдачи` (`bg-selected` + `bg-accent`), прогресс выполнения и кнопка-переход `/planner`.
  - **Полная панель `WorkloadAnalytics` на `/planner`:**
    1. *4 KPI-карточки `InteractiveCard` (`rim`, `dotGrid`, `tilt={false}`):* `Тип нагрузки` (полукруглая SVG-шкала `0–100%` + среднее в день + бейдж интенсивности), `Суммарно за неделю` (за `7 дней` + чипы `Пары`, `Задачи`, `Личное`), `Прогресс задач` (круговое SVG-кольцо + выполнено/осталось) и `Пиковый день`.
    2. *Основной ряд (`xl:grid-cols-12`):* слева `Недельная нагрузка` с `SegmentedControl` (`По типам` — 7-дневный стек-бар по `--kind-*-line` и клику по дню; `Кривая ритма` — сглаженная SVG-кривая с градиентной заливкой и пунктирной линией комфортного лимита), вложенной панелью `.glass-subpanel` выбранного дня и цветовой легендой; справа `Распределение задач по типам` (интерактивная SVG donut-диаграмма, фильтр категорий и встроенный список задач с отметкой и редактированием).
    3. *Вторичный ряд (`lg:grid-cols-2`):* `Структура нагрузки и приоритеты` (горизонтальный состав активностей + разбивка приоритетов) и `По дисциплинам и срокам` с `SegmentedControl` (`Дисциплины | Дедлайны` с обратным отсчётом оставшегося времени до срока и пометкой `срочно` для высокого приоритета).

### 5.4 Базовые UI-примитивы и интерактивные карточки
- **`InteractiveCard` и `GlassPanel`:** базовые стеклянные контейнеры `Tier 1` (`rounded-3xl`). `InteractiveCard` поддерживает `as` (`div | article | section | button`), `rim` (вращающаяся световая кромка `.glass-card-rim`), `dotGrid` (курсорная точечная матрица `.glass-card-dotgrid`), `tilt` (микронаклон 3D в пределах `±2deg` через `requestAnimationFrame` с `--mx`, `--my`, `--rx`, `--ry`) и 6 цветовых акцентов (`accent="blue | teal | violet | amber | emerald | rose"`). Все hover-подсветки и наклон ограничены `@media (hover: hover) and (pointer: fine)` и отключаются при `prefers-reduced-motion: reduce` и `forced-colors: active`.
- **`PageHeader`:** опциональная пилюля возврата `backHref` + `backLabel`, заголовок `H1` (`26px` / `sm:32px`), опциональный `eyebrow`-бейдж, подзаголовок и правый слот `actions`.
- **`GlassModal`:** единый модальный контейнер поверх `bg-scrim backdrop-blur-[6px]` (обычный `440px`, `wide` `540px`) или выплывающий поповер `popover` (`316px`, привязан к правому верхнему углу без затемнения). Управляет ловушкой фокуса (`Tab`/`Shift+Tab`), закрытием по `Escape` и возвратом фокуса.
- **`StateBlock`:** унифицированный блок состояний `loading` (скелетон `animate-pulse`), `empty` (`glass-inset` карточка с иконкой) и `error` (`role="alert"`, цвета `danger`, моноширинный `requestId` и кнопка повтора).
- **`ToastRegion`:** скрытый `aria-live="polite"` статус для скринридера и плавающая пилюля `glass-strong shadow-dock` на слое `z-[60]` над доком.
- **Бейджи и аватары (`Badges.tsx`):** `Chip` (нейтральный и акцентный), `WorkflowStatusChip`, `TicketStatusChip`, `FileFormatBadge` (`PDF`, `DOCX`, `ICS`) и `UserAvatar` (`sm` `26px`, `md` `33px`, `lg` `58px`).

---

## 6. Поэкранная спецификация и привязка к API

### 6.1 `Главная` (`/`)

- На широком экране первый ряд делят поровну `Ближайшие дедлайны` и `Календарь`. На узком экране карточки выстраиваются в одну колонку.
- В дедлайнах показаны до трёх незавершённых задач из «Учёбы». Название, описание, срок, длительность и ближайшее окно плана находятся внутри одной карточки с акцентной подложкой. Из неё можно открыть окно плана и отредактировать задачу при наличии прав. Чтобы изменить статус задачи, перейдите в «Учёбу» по ссылке `Все задачи`.
- Календарь показывает события выбранного дня со временем и местом. Можно перелистывать дни, вернуться к сегодняшней дате и открыть полный календарь на выбранном дне. Загрузка, пустое состояние и ошибка с повтором показываются внутри карточки.
- Ниже расположены `Важное`, объявления группы и `Входящие` с поиском и счётчиком непрочитанных. Преподаватель и администратор также видят ссылки на подбор аудиторий, заявки и обращения.
- Виджеты появляются с коротким смещением и проявлением. При наведении используется подсветка границы и курсора. При включённом в системе уменьшении движения анимации отключаются.

### 6.2 `Учёба: Расписание` (`/schedule`)
- **Данные API:** `GET /groups` (выбор доступной группы) и `GET /groups/{groupId}/schedule?from=...&to=...` (занятия с `id`, `title`, `startsAt`, `endsAt`, `room`).
- **Левая панель (`Занятия`):** заголовок `Занятия` + выбранная дата (`9 декабря`). Выбранная дата синхронизирована с календарём.
- **Правая панель (Детали занятия):**
  - Заголовок `H2` + бейдж формата справа (`Онлайн` / `Очно`).
  - Сетка `2×2`: `Дата и время`, `Вид занятия`, `Преподаватель`, `Группа`.
  - Секция `Тема занятия`.
  - Условный блок проведения:
    - Для **онлайн**: акцентная пилюля-кнопка `Войти в конференцию` с иконкой камеры.
    - Для **очно**: строка адреса с иконкой пина карты (`Конгресс-холл, ауд. 637к`); если `room === null`, отображается явная метка *«Аудитория не указана»* без выдуманных значений.
  - Секция `Задача к занятию` (если к паре привязаны задачи).
- **Отклонения от обычного пути:**
  - Пустой день: слева и/или справа аккуратное пустое состояние *«На выбранный день занятий нет»*.
  - Чужая группа по прямому URL (`403`): экран/баннер отсутствия доступа с предложением выбрать доступную группу.
  - Ошибка источника (`503`): сообщение о временной недоступности расписания и кнопка `Повторить`.

### 6.3 `Учёба: Задачи и нагрузка` (`/study`)

- На широком экране задачи занимают левую колонку, а нагрузка и быстрый доступ располагаются справа (`lg:grid-cols-[minmax(0,1fr)_340px]`). На узком экране сначала идут задачи, затем нагрузка и быстрый доступ.
- В шапке `PageHeader` доступна кнопка `Добавить задачу`. При открытии формы добавления экран переключается на предстоящие задачи.
- Слева `SegmentedControl` `Предстоит` / `Выполнено` показывает количество задач в каждом списке. В обоих списках задачи сгруппированы по дате сдачи. В строке открытой задачи видны длительность и высокий приоритет, если он задан. Круговой чекбокс меняет статус, а редактирование доступно при наличии прав.
- Правая колонка (`StudyWorkload`) показывает бейдж интенсивности нагрузки, суммарное время открытых задач, сегментированную шкалу `По типам задач`, разбивку `По дням сдачи`, общий прогресс и переход в `/planner`. Ниже в блоке `Быстрый доступ` находятся `Учебный план` (`/curriculum`), `Пересдачи` (модалка) и `Успеваемость` (`/grades`).

### 6.3а `Планировщик и аналитика нагрузки` (`/planner`) и `Навигация по кампусу` (`/navigation`)
- **`/planner`:** открывается со страницы `/study` (кнопка `Открыть планировщик`) или через поиск. Наверху отображает полный дашборд `WorkloadAnalytics` (4 KPI-карточки, недельный стек-бар / кривую ритма, донат-диаграмму задач, структуру приоритетов и разбивку по дисциплинам/дедлайнам), ниже — форму предпочтительного учебного времени (`08:00–20:00`, выходные) и панель предложенных окон `PlanPanel` / `LivePersonalPlanner` с подтверждением добавления в календарь.
- **`/navigation`:** 3-колоночная раскладка (`xl:grid-cols-[226px_minmax(0,1fr)_276px]`): слева поиск корпуса/аудитории и список корпусов; по центру переключатель `Кампус | Этаж`, выбор этажа и интерактивный SVG-план с анимированным маршрутом `.campus-route-path`; справа выбор точек `Откуда` / `Куда`, переключатель `Без лестниц` (`role="switch"`), метрики расстояния/времени и пошаговые подсказки.

### 6.4 `AI-помощник` (`/ai`)
- **Данные API:** `POST /assistant/questions` (`question`, опционально `groupId`) -> `{ text, sources, action }`.
- **Единая стеклянная студия:** полноширинная панель `InteractiveCard` с мягким верхним свечением, контекстной полосой выбранной группы (клик открывает смену группы) и счётчиком ответов (отображается только при наличии сообщений в сессии).
- **Стартовый экран пустого диалога:** персонализированное приветствие (`Чем помочь сегодня, <имя>?`) и сетка `2×2` акцентных карточек-подсказок (`Во сколько начинается следующая пара?`, `Кто ведёт ближайшую пару?`, `Какое расписание на завтра?`, `Каталог: линейная алгебра`).
- **Активный диалог и композер:** история диалога в рамках текущей сессии (при выходе или смене аккаунта история полностью очищается) и компактные чипы быстрых вопросов над единым стеклянным полем ввода.
- **Источники и достоверность:** ответ всегда показывает чипы источников (`Расписание ...`, карточка преподавателя или карточка НТБ) под текстом. Если группа не выбрана, помощник предлагает выбрать группу; если данных не хватает (например, нет номера аудитории), честно указывает, какого поля не хватает.
- **Черновик обращения (`action`):** при описании неисправности помощник формирует структурированную карточку-черновик (служба, место, описание) с явной кнопкой подтверждения `Открыть обращения`.

### 6.5 `Мессенджер` (`/messages`)
- **Единая стеклянная студия (`InteractiveCard` с `rim`, `dotGrid` и верхним свечением):** композиция повторяет студию `/ai` — слева переключатель `Диалоги | Люди` (`SegmentedControl`), поиск по чатам и ФИО (`#burmalstu-chat-search`) и вкладка поиска пользователей по ФИО (`#burmalstu-people-search`) с фильтрами ролей (`Все | Студенты | Старосты | Преподаватели`).
- **Центральная область переписки:** шапка с кнопкой открытия карточки собеседника (`Карточка` / `Profile`), группировка сообщений по датам, пузыри `rounded-[20px_6px_20px_20px]` и `glass-strong`, стартовые подсказки для новых диалогов и приподнятый стеклянный композер со скреплением файлов.
- **Карточка участника (`PersonProfileCard`):** выдвижная правая панель на широких экранах (`xl+`) и модальное окно `GlassModal` на меньших экранах. Для `student` отображаются группа, форма обучения и факультет; для `lead` (староста) — одновременно бейджи `Студент` и `Староста`, учебная группа, форма обучения и группа старосты; для `teacher` — кафедра, кабинет, список дисциплин и переход в расписание; кнопка `Написать сообщение` открывает прямой диалог.

### 6.6 `Успеваемость` (`/grades`) и `Новости кампуса` (`/news`)
- **`/grades` (Успеваемость):** 4 KPI-карточки (`Средний балл (GPA)`, `Средний рейтинг БРС`, `Аттестовано предметов`, `Зачётные единицы`), фильтры семестра и вида контроля (`Все | Экзамены | Зачёты | Внимание`), поиск по дисциплине/преподавателю и раскрываемые карточки предметов с прогрессом БРС 0–100 и контрольными точками модулей. При отсутствии данных с API используется демонстрационный набор данных с явным бейджем `Демо` / `Demo`.
- **`/news` (Новости кампуса):** симметричная структура Liquid Glass: 4 KPI-карточки (`Публикаций`, `Закреплённые`, `События кампуса`, `В закладках`), фильтр категорий (`Все | Учёба | Кампус | Наука | События | Закладки`), поиск, закреплённая главная карточка, сетка публикаций с закладками и модальный ридер статьи с прямыми ссылками в `/navigation` и `/tickets`. При отсутствии ответа от новостного API используется демонстрационный набор публикаций с бейджем `Демо` / `Demo`.

### 6.7 `Вход, регистрация и безопасность сессии` (`/auth`)
- **Связано с `backend/sso/docs/api-schema.md`:**
  - Центрированная стеклянная карточка (`max-w-[440px]`) поверх атмосферного полотна без нижнего дока.
  - Логотип `Burmalstu` и заголовок текущего режима, поля формы (email и password, минимум 12 символов для регистрации и смены пароля; шаг учебных данных при регистрации), основная кнопка действия (`Войти` / `Продолжить` / `Создать аккаунт`), а под ней — переключатель `Вход | Регистрация`, кнопка `Забыли пароль` (восстановление через привязанный Telegram или заявку в поддержку) и ссылка деморежима. Переключатели `RU | EN` и темы остаются в шапке `/auth`.
  - **Демо-вход:** если включены тестовые учётные записи для показа портала, блок быстрого выбора роли помечается явным бейджем `Демо` / `Demo`.
  - **Коды ошибок SSO в UI:**
    - `401 invalid_credentials` -> *«Неверный email или пароль»* (форма не сбрасывает email, очищает только при смене аккаунта).
    - `403 email_unconfirmed` -> сообщение о неподтверждённом адресе + кнопка `Отправить письмо повторно` (`POST /email/resend`).
    - `429 rate_limited` -> предупреждение о лимите попыток с предложением подождать.
    - `503 database_unavailable` -> сообщение о временной недоступности сервиса входа и кнопка `Повторить`.
  - **Смена пользователя на общем устройстве:** выход (`DELETE /session`) очищает выбранную группу, кэш расписания, сообщения и переписку с AI-помощником; при новом входе форма всегда пустая.

### 6.8 `Поиск` (`/search`), `Аудитории` (`/rooms`), `Заявки` (`/requests`) и `Обращения` (`/tickets`)
- **`/search`:** объединённый поиск доступных групп, людей по ФИО (с открытием `PersonProfileCard` и переходом в прямой чат), преподавателей, пар и аудиторий с живыми подсказками и явным пустым состоянием *«Совпадений не найдено»*.
- **`/rooms` (Преподаватель):** слева фильтры (корпус, этаж, дата и интервал `from`/`to`, вместимость, оборудование — например проектор), справа переключатель `Список | Карта` (оба полностью доступны с клавиатуры) и карточка аудитории с переходом к оформлению заявки.
- **`/requests` (Преподаватель / Администратор):**
  - Преподаватель перед отправкой видит сводку параметров и подтверждает отправку (`POST /requests` с `Idempotency-Key`).
  - Администратор видит детали заявки и кнопки `Одобрить` / `Отклонить` (`POST /requests/{id}/decision` с `revision`).
  - При ошибке `409` (`conflict` / `concurrent_update`) карточка не теряет контекст, показывает конфликтный бейдж, причину (*«Аудитория занята в выбранное время»*) и кнопку `Обновить статус`.
  - При обрыве сети или неизвестном исходе записи предлагается явная кнопка `Проверить статус заявки` (`GET /requests/{id}`).
- **`/tickets`:** список обращений в службы университета, история смены статусов, экран создания нового обращения с обязательным черновиком до подтверждения.

### 6.9 `Университет` (`/university`)

- Страница доступна из шестого пункта нижнего дока. В шапке `PageHeader` размещены быстрые ссылки `Аудитории` (`/rooms`), `Заявки` (`/requests`) и `Поиск` (`/search`).
- Первый ряд (`lg:grid-cols-12`): две крупные карточки `InteractiveCard` — `Карта кампуса` (7 колонок, ведёт в `/navigation`) и `Бронирование аудиторий` (5 колонок, открывает диалог бронирования).
- Второй ряд (`sm:grid-cols-2`): карточки `Преподаватели` и `QR-коды` (открывают соответствующие модальные окна `UniversityWidgetContent`).
- Нижний ряд (`lg:grid-cols-2`): симметричные обзорные карточки `Новости кампуса` (`/news`) и `Успеваемость` (`/grades`) со сводными показателями и первыми тремя записями (в автономном режиме — с демо-данными, при живом API обновляются реальными данными).

### 6.10 `Личный кабинет` (`/profile`) и `Настройки` (`/settings`, `/settings/integrations`)

- **`/profile`:** 2-колоночная раскладка (`lg:grid-cols-[1.2fr_1fr]`): слева карточка профиля с аватаром, именем, почтой, ролевым чипом, кнопкой смены группы, действием `Редактировать`, статусом уведомлений о парах, блоком привязки `Telegram-уведомления` (`TelegramLinkButton`) и кнопкой `Выйти` в живой SSO-сессии (без переключателя деморолей); справа сетка из 4 KPI-плиток (`Пар в неделе`, `Открытых задач`, `Непрочитанных чатов`, `Активных заявок`) и карточка `Экспорт расписания и задач` -> `Интеграции и экспорт`. В живой сессии студентов и старост также отображается `StudentProfileCard`; администратор видит кнопку `Администрирование` (`/admin`) в `PageHeader`.
- **`/settings`:** 4 карточки `InteractiveCard` (`lg:grid-cols-2`): `Внешний вид и язык` (`Тема` и `Язык` на `SegmentedControl`), `Окно планирования нагрузки` (интервал и выходные), `Импорт и экспорт` (ICS, JSON, CSV, Markdown, импорт задач JSON, переход в `/settings/integrations` и кнопка `Сбросить демоданные`) и `Безопасность` (смена пароля при активной SSO-сессии).

### 6.11. Сценарии автономного HTML

| Раздел | Сценарий в макете |
| --- | --- |
| Главная | Ближайшие занятия, сообщения, задачи с рекомендациями, доступ к документам и переключение в режим старосты. Староста публикует объявления, добавляет общие дедлайны и события группы. |
| Распределение нагрузки | Предпочтительные часы и выходные, расчёт окон по расписанию, личным событиям, дедлайнам и приоритетам. Новые окна добавляются в календарь после подтверждения. |
| Календарь | День, полная 7-дневная неделя (Пн–Вс) с быстрой полосой дней, месяц и год, трёхуровневый мини-календарь (`дни → месяцы → годы`), цветовые типы занятий, отметки текущего времени, онлайна, переноса и отмены, личные события. Учебная карточка открывает конференцию. |
| Учёба | Задачи с предметом, сроком, приоритетом и длительностью. В блоке быстрого доступа — учебная программа, пересдачи и успеваемость (`/grades`). После согласования пересдача появляется в календаре. Преподаватель создаёт и запускает встречу, участник получает отметку о начале. |
| AI и «Задать вопрос» | Ответы по данным макета со ссылками на занятия, задачи, преподавателей, аудитории и университетские сервисы. |
| Мессенджер | Студийный интерфейс, список диалогов, поиск пользователей по ФИО и ролям, карточки студента/старосты/преподавателя, открытие прямых диалогов, отправка и сохранение локальных сообщений и вложений. |
| Университет | QR-коды открывают карточки с расписанием, оборудованием и доступностью. Бронирование фильтрует свободное время и показывает статус запроса. Преподаватели связаны с доступными занятиями. Внизу размещены обзорные карточки «Новости кампуса» и «Успеваемость». |
| Личный кабинет | Имя, контактная почта, аватар и предпочтение уведомлений. Учебная группа отображается из выбранного контекста. |
| Настройки | Язык, тема, группа, демороль и файловый обмен. Поддерживаются импорт обычных событий ICS и задач в JSON Burmalstu, экспорт календаря в ICS и задач в JSON, CSV и Markdown. |

Демороли позволяют проверить представления студента, старосты, преподавателя и администратора. Карточка встречи открывает указанную преподавателем HTTPS-ссылку. Ответы помощника формируются локальными правилами. Данные не отправляются в API портала.

---

## 7. Словарь интерфейса (RU / EN)

Все видимые строки интерфейса, пустые состояния, ошибки и `aria-label` обязаны иметь перевод в словаре RU/EN. Значения API (названия предметов, имена, тексты сообщений) не переводятся.

| Ключ | Русский (RU) | English (EN) |
| --- | --- | --- |
| `brand.name` | `Burmalstu` | `Burmalstu` |
| `nav.overview` | `Главная` | `Home` |
| `nav.calendar` | `Календарь` | `Calendar` |
| `nav.study` | `Учёба` | `Study` |
| `nav.ai` | `AI` | `AI` |
| `nav.messages` | `Мессенджер` | `Messages` |
| `nav.university` | `Университет` | `University` |
| `nav.profile` | `Личный кабинет` | `My account` |
| `nav.settings` | `Настройки` | `Settings` |
| `nav.grades` | `Успеваемость` | `Academic progress` |
| `nav.news` | `Новости кампуса` | `Campus news` |
| `nav.rooms` | `Аудитории` | `Rooms` |
| `nav.requests` | `Заявки` | `Requests` |
| `nav.tickets` | `Обращения` | `Tickets` |
| `action.allTasks` | `Все задачи` | `All tasks` |
| `action.addTask` | `+ Добавить задачу` | `+ Add task` |
| `action.joinCall` | `Войти в конференцию` | `Join conference` |
| `action.backToCalendar` | `К календарю` | `Back to calendar` |
| `action.retry` | `Повторить` | `Retry` |
| `action.checkStatus` | `Проверить статус` | `Check status` |
| `badge.online` | `Онлайн` | `Online` |
| `badge.offline` | `Очно` | `In-person` |
| `badge.demo` | `Демо` | `Demo` |
| `study.lessons` | `Занятия` | `Classes` |
| `study.dateAndTime` | `Дата и время` | `Date & time` |
| `study.lessonType` | `Вид занятия` | `Class type` |
| `study.teacher` | `Преподаватель` | `Instructor` |
| `study.group` | `Группа` | `Group` |
| `study.topic` | `Тема занятия` | `Topic` |
| `study.taskForLesson` | `Задача к занятию` | `Class task` |
| `tasks.upcoming` | `Предстоит` | `Upcoming` |
| `tasks.done` | `Выполнено` | `Completed` |
| `tasks.workload` | `Распределение нагрузки` | `Workload distribution` |
| `tasks.remaining` | `Осталось по задачам` | `Remaining on tasks` |
| `ai.title` | `AI-помощник` | `AI Assistant` |
| `ai.subtitle` | `Расписание и учебные материалы` | `Schedule & study materials` |
| `ai.quickPrompts` | `Быстрые вопросы` | `Quick questions` |
| `ai.placeholder` | `Задать вопрос...` | `Ask a question...` |
| `messages.searchPlaceholder` | `Поиск сообщений` | `Search messages` |
| `messages.composerPlaceholder` | `Написать сообщение...` | `Write a message...` |
| `empty.lessons` | `На выбранный день занятий нет` | `No classes scheduled for this day` |
| `empty.messages` | `Сообщений пока нет` | `No messages yet` |
| `empty.search` | `Совпадений не найдено` | `No matches found` |
| `error.widgetUnavailable` | `Раздел временно недоступен` | `Section temporarily unavailable` |
| `aria.search` | `Поиск по порталу` | `Search portal` |
| `aria.themeToggle` | `Переключить тему оформления` | `Toggle color theme` |
| `aria.langToggle` | `Переключить язык интерфейса` | `Switch interface language` |

---

## 8. Доступность (WCAG 2.1 AA) и чеклист приёмки PR

### 8.1 Обязательные правила доступности
- **Семантика и ориентиры:** `<header>`, `<main>`, `<nav aria-label="...">` для нижнего дока. Активный пункт дока получает `aria-current="page"`.
- **Клавиатура:** весь интерфейс проходится клавишей `Tab` в логическом порядке; видимый фокус `focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus`. Списки уроков, чатов и заметок поддерживают активацию по `Enter`/`Space`.
- **Динамические обновления:** ответы AI, результаты отправки заявок и смена группы объявляются через `aria-live="polite"`.
- **Иконки:** декоративные скрываются (`aria-hidden="true"`), кнопки из одной иконки (`🔍`, `↓`, `➤`, `↑`, `💬`, `🔖`) обязаны иметь переводимый `aria-label`.
- **Режим высокого контраста (`forced-colors: active`):** стеклянные панели получают системную рамку `1px solid CanvasText`, чтобы границы карточек не исчезали.

### 8.2 Чеклист проверки интерфейса перед PR
1. Выполнены `npm run lint`, `npx tsc --noEmit` и `npm run build` в `frontend/lks/` (а также в `frontend/calling/` или `frontend/static-pages/`, если они затронуты).
2. Пройден изменённый пользовательский сценарий на **RU и EN** (включая ошибки, пустые состояния, `aria-label` и перенос длинных английских заголовков).
3. Проверены **Light** и **Dark** темы (контраст текста >= `4.5:1`, границы стекла и видимость фокуса).
4. Проверена адаптивность на ширине `375px` (мобильный), `768px` (планшет) и `1440px` (десктоп), а также при масштабе браузера `200%`.
5. Проверено отсутствие перекрытия контента нижним плавающим доком (`pb-28`) и корректная работа `prefers-reduced-motion`.
6. Проверена полная очистка контекста (группа, данные экрана, AI-чат) при выходе и смене аккаунта.

---

## 9. Правила приёмки (Do & Don't)

### Делать (Do)
- Сохранять чистую воздушную атмосферу полотна, `rounded-3xl` для основных панелей, `rounded-full` для пилюль и дока, `1px` внутренние разделители.
- Всегда выделять главное действие цветом `--accent-cta` и оставлять вторичные действия в виде мягкого стекла.
- Использовать единый словарь токенов из `globals.css` и `@theme inline`.
- Для каждого поля и состояния проверять длинные русские и английские строки.

### Не делать (Don't)
- Не использовать грязные чёрно-серые тени в светлой теме — только холодные синеватые (`rgba(15, 35, 75, ...)`).
- Соблюдать утверждённый порядок шести пунктов нижнего дока.
- Не зашивать цвета, отступы теней или тексты строками мимо токенов и i18n-словаря.
- Не подставлять фальшивые заглушки вместо реальных пустых состояний или ошибок API.
