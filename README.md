# opencode-plugin-debugger

MVP для глобального управления активацией плагинов OpenCode `2.4.4`. Плагин показывает inventory и позволяет отключать или включать записи через собственный TUI-диалог. Изменения применяются при следующем запуске через wrapper.

## Запуск

Требуются OpenCode `2.4.4` и Node.js 20 или новее. Разработка закреплена на Bun `1.4.4`, TypeScript `7.0.2` и Biome `2.6.10`.

```bash
bun install
bun run fix
bun run check
cd opencode-hello
node ../bin/opencode-debug.js
```

`fix` применяет форматирование и безопасные исправления Biome. `check` запускает TypeScript, tests и Biome без изменения файлов. Отдельно доступны `bun run format` и `bun run lint`. Markdown исключен из Biome, чтобы сохранять frontmatter документации.

`opencode-hello/` — отдельная песочница для ручного запуска. Ее содержимое, кроме локального `.gitignore`, игнорируется Git.

После установки пакета доступна команда:

```bash
opencode-debug
```

Wrapper сам добавляет этот пакет в plugin overlay и запускает неизмененный `opencode` с `--standalone`. Править `opencode.json(c)` или `cli.json` не требуется. Прямой запуск `opencode` без wrapper не использует настройки диспетчера.

Путь к другому OpenCode binary можно передать через `OPENCODE_BIN`.

## Интерфейс

В OpenCode выполнить:

```text
/plugin-debugger
```

Команда также доступна в command palette как `Plugin Debugger`.

- поле поиска всегда сохраняет фокус: печать после навигации продолжает filter;
- `↑` и `↓` — выбор плагина, `Home` и `End` — переход к краям списка;
- `←` — отключить, `→` — включить, `Enter` — переключить;
- `Space` вводится в поиск как обычный символ;
- `Esc` — закрыть диалог.

Dialog использует размер `medium` и ту же формулу высоты, что `/settings`: высота ограничена содержимым и половиной высоты терминала, без растягивания на весь экран.

Список использует активную theme OpenCode. Переключатель прижат вправо, а description выбранной строки показывает полный ID, версию/source и состояние.

Группы вычисляются динамически из ID. Многоэлементные namespaces получают собственные заголовки, одиночные попадают в `<section>.single`. Origin определяется по `source.type`: `opencode` только для `builtin`, отдельно `sdk`, `package` и `local`. Plugin с ID `opencode.*`, но source `package`, `local` или `sdk` не попадает во встроенные группы. Неизвестный источник относится к `custom`.

Disabled записи вне inventory включаются в обычные namespace-группы. Для `opencode.*` используется обычная OpenCode-группа. Для остальных ID диспетчер ищет активного sibling с тем же prefix и применяет его `sdk/package/local` origin; если такого sibling нет или он неоднозначен, используется `custom`. Отдельной секции `inactive` нет.

После сохранения нужно перезапустить `opencode-debug`. Текущее и будущее состояние отображаются отдельно. Для failed plugin текст ошибки показывается у выбранной строки.

Диспетчер также удаляет integration с точным disabled plugin ID. Для built-in `opencode.provider.*` дополнительно удаляется integration, чей ID совпадает с suffix после замены точек на дефисы. Это закрывает auth-записи, которые общий catalog создает независимо от provider plugin.

Защищены от отключения:

- `opencode-plugin-debugger`;
- `opencode.config.policy`;
- `opencode.provider.opencode`.

## Настройки

Единственный файл:

```text
$XDG_CONFIG_HOME/opencode/oppdebugger.json
```

Если `XDG_CONFIG_HOME` не задан:

```text
~/.config/opencode/oppdebugger.json
```

Формат:

```json
{
  "version": 1,
  "disabled": ["plugin.id"]
}
```

Файл создается только при первом отключении. Новые плагины включены по умолчанию. Файл можно редактировать вручную.

При поврежденном или невалидном JSON диспетчер не применяет свои disable-правила и не перезаписывает файл. UI становится read-only до исправления. Запись выполняется через temporary file и atomic rename.

Если `OPENCODE_CONFIG_CONTENT` уже задана, wrapper разбирает ее как JSONC object и добавляет свои plugin operations в существующий `plugins` array. При невалидном значении OpenCode запускается с исходной env без overlay диспетчера.

## Модули UI

- `src/tui.tsx` — регистрация slash-команды и открытие dialog;
- `src/inventory.ts` — adapter между OpenCode inventory и внутренними строками;
- `src/plugin-dialog.tsx` — search, selection, keyboard events и settings mutation;
- `src/plugin-list.tsx` — groups, theme, scroll и description выбранной строки;
- `src/grouping.ts` — динамические namespaces и origin-группы.

Selection использует stable `key`, а не index в отфильтрованном списке.

## Ограничения MVP

- Disable предотвращает `setup/effect` и регистрации, но для package/local top-level module import уже может выполниться.
- OpenCode исключает disabled plugins из `plugin.list()` и `plugin.check()`. Поэтому запись вне inventory показывается как `inactive (disabled or removed)`: API не позволяет отличить отключение от удаления. Уведомление об удалении в MVP отключено.
- Управляются только процессы, запущенные через wrapper. Уже работающий shared service и remote server не получают новую конфигурацию.
- Проектные настройки, горячее переключение и `Bun.plugin` в MVP не используются.

## Проверка на реальном OpenCode

```bash
bun run check
bun run smoke:server
bun run smoke:tui
```

Оба smoke создают временный рабочий каталог вне этого репозитория. Они не подхватывают `.shift` проекта и не меняют основную конфигурацию OpenCode. Для PTY-проверки TUI нужна Linux-команда `script`.
