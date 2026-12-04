---
description: Что проверено на реальном OpenCode 2.4.4 и как повторить smoke-запуски. Читать перед изменением wrapper, inventory или TUI.
---

# Проверка MVP

## Автоматические проверки

```bash
bun run fix
bun run check
bun run smoke:server
bun run smoke:tui
```

`check` включает TypeScript `7.0.2`, 6 grouping tests и Biome `2.6.10`. Markdown не передается Biome: его formatter повредил frontmatter этого документа, поэтому docs форматируются без него.

Smoke-запуски создают отдельный временный каталог и собственный `XDG_CONFIG_HOME`. Не запускать OpenCode из корня проекта: там находится `.shift`, который может изменить тестовое окружение.

## Server smoke

`scripts/smoke-server.js` создает локальный plugin с ID `fixture.alpha` и отдельными маркерами top-level import и `setup()`.

Проверено:

- wrapper запускает OpenCode `2.4.4` без изменения `opencode.json(c)`;
- `fixture.alpha` и `opencode.fork-notice` отсутствуют в active inventory после отключения;
- `opencode-plugin-debugger` и `opencode.config.policy` остаются активными даже при наличии в `disabled`;
- у отключенного local plugin top-level import выполняется, а `setup()` — нет;
- после очистки `disabled` fixture и built-in снова становятся активными, `setup()` выполняется.

## Grouping unit tests

`bun run test` проверяет динамические namespaces, `(base)` для корня группы, singles, независимые custom IDs и origin-изоляцию. Fixture с одинаковым `opencode.*` prefix подтверждают, что `package`, `local` и `sdk` не попадают в активные `builtin` группы. Inactive OpenCode IDs возвращаются в обычные namespaces; custom inactive ID наследует origin единственного активного sibling или попадает в `custom`.

## TUI smoke

Dialog использует `medium` и формулу `/settings`: `min(contentRows, floor(terminalHeight / 2) - 6)`. Поиск постоянно focused; навигация не меняет focus. `←/→` задают off/on, `Enter` переключает, `Space` остается вводом в filter. Selection по `key` сохраняется при regrouping и inventory refetch.

`scripts/smoke-tui.js` управляет реальным OpenCode через PTY и не отправляет строку как prompt, если slash-команда не появилась. Тест создает изолированный local `fixture.alpha`, не затрагивая built-in plugins.

Проверено:

1. `/plugin-debugger` открывает theme-aware dialog с поиском;
2. origin и namespace группы формируются динамически;
3. поиск `fixture.alpha` оставляет одну local/inactive запись;
4. `Enter` изменяет настройку через UI;
5. активный плагин получает `off after restart` в description;
6. после второго запуска запись имеет `inactive` и `disabled or removed`;
7. повторное переключение очищает `disabled`;
8. после третьего запуска fixture снова имеет `local` и не имеет inactive section;
9. после ввода `local` и навигации стрелкой дальнейший ввод `.alpha` дает `local.alpha`, подтверждая сохранение search focus.

PTY harness отправляет второй Enter для slash-команды только если dialog не открылся после первого. Это исключает случайный toggle выбранной строки при быстром открытии.

Regression ранней версии поймал двойное срабатывание `Space`: собственный `useKeyboard` и тогдашний нативный `<select>` вызывали toggle одновременно. В текущем custom list клавиши обрабатываются один раз. Перед каждым перезапуском smoke проверяет persisted disabled ID, а не временный экранный статус.

## Дополнительные ручные наблюдения

На реальном server API `/api/plugin` диспетчер имеет source `local` и features `server` + `tui`. Package plugin, оставленный в исходном `OPENCODE_CONFIG_CONTENT`, исчезает из inventory после добавления соответствующего `-id`.

`POST /api/plugin/check` без target вернул тот же активный inventory. С `target` для отключенного плагина API ответил `Plugin package is not in the current server inventory`. Поэтому точное `not installed` нельзя вычислить из этих двух endpoints.

## Auth regression

Симптом: disabled provider plugins отсутствовали в `/api/plugin`, но оставались в `/auth`. Минимальный PTY-repro стабильно давал красный результат с одним disabled provider ID.

По исходникам `v2.4.4` причина подтверждена: общий models.dev plugin регистрирует `key/env` integration methods для catalog независимо от provider plugins. Server fix регистрирует `ctx.integration.transform` и удаляет integration с точным disabled ID, а для `opencode.provider.*` — с нормализованным suffix.

`smoke:server` содержит отдельный активный `fixture.catalog`, который создает integrations для отключенных `fixture.alpha` и `fixture-normalized`. До fix assertion был красным, после fix обе записи удаляются и восстанавливаются после включения. Исходный PTY-repro `/auth` после fix стал зеленым.

## Не проверено самостоятельно

- SDK и instance plugins;
- сетевые процессы, MCP и Plugin RPC;
- применимость `Bun.plugin` к ранней регистрации;
- shared background service и remote server;
- Windows-запуск wrapper.

Эти пункты остаются гипотезами исследования, а не подтвержденным поведением MVP.
