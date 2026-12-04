---
description: Как готовить и публиковать единый npm package. Читать перед изменением release flow или версии пакета.
---

# Release

## Модель доставки

Проект публикуется как один `opencode-plugin-debugger` package для всех платформ. Server и TUI entrypoints содержат исходные TypeScript/TSX; platform-specific packages не нужны. Wrapper запускается через Node.js `>=20` и использует уже установленный OpenCode `2.4.4`.

Предполагаемый Git remote: `https://github.com/iiiokojiadbi/opencode-plugin-debugger.git`.

## Проверка перед release

```bash
bun install
bun run fix
bun run release:npm
```

Release gate без `--publish` запускает:

- `check`: TypeScript, tests и Biome;
- `smoke:server` и `smoke:tui` на реальном OpenCode;
- `npm pack --dry-run --json` с точным списком разрешенных файлов;
- ограничение tarball в 150 KB;
- проверку, что `name@version` еще не опубликован.

Git не требуется для dry-run. Ничего не загружается без явного `--publish`.

## Публикация

1. Записать изменения в `CHANGELOG.md` и поднять `version` в `package.json`.
2. Закоммитить и отправить release commit в `origin/main`.
3. Еще раз выполнить `bun run release:npm`.
4. После отдельного разрешения владельца выполнить:

```bash
bun run release:npm --publish
```

Если аккаунт запросил одноразовый код, передать `--otp <code>` только на время команды. Не сохранять его в файлах.

Publish требует чистый commit, доступный на `origin/main`. После загрузки gate ждет до десяти минут, пока `latest` не станет новой версией, затем создает и отправляет `v<version>` на тот же commit.

Если npm принял package, но процесс завершился до tag, повторный `--publish` восстановит tag из опубликованного `gitHead`. Не менять версию поверх уже опубликованного содержимого.
