# Quickstart: работающий калькулятор

В корне репозитория:

```sh
cd practices/practice_05
npm test
npm start
```

Node.js >=20.19.0; дополнительные пакеты не требуются.
После запуска открыть http://127.0.0.1:3005. История — `data/history.json`;
порт и файл задаются через `PORT` и `HISTORY_FILE`.

## Чистое ядро без HTTP и истории

```sh
node --input-type=module -e 'import { calculate } from "./src/expression.js"; console.log(JSON.stringify(calculate("(2+3)*4")))'
```

Результат: `{"ok":true,"value":{"re":20,"im":0},"text":"20"}`.

```sh
node --input-type=module -e 'import { calculate } from "./src/expression.js"; console.log(JSON.stringify(calculate("(1+2i)*(3-4i)")))'
```

Результат: `{"ok":true,"value":{"re":11,"im":2},"text":"11 + 2i"}`.

```sh
node --input-type=module -e 'import { calculate } from "./src/expression.js"; console.log(JSON.stringify(calculate("1/(i-i)")))'
```

Отказ: `DIVISION_BY_ZERO`, сообщение `Деление на ноль.`,
`span: {start: 2, end: 7}`. Для `2+` — `SYNTAX_ERROR`, диапазон `{2, 2}`.

## Приёмочные проверки

`tests/expression.test.js` содержит A01–A14, E01–E11, дополнительные
границы грамматики и глубокие выражения. `tests/complex.test.js`
проверяет арифметику без парсера и форматирование.
`tests/parser.test.js` проверяет токены, AST, позиции и evaluator;
`tests/calculator.test.js` сохраняет исходные 7 тестов.
История и HTTP — `tests/history.test.js`, `tests/server.test.js`.

Браузерная проверка с установленным Chrome и Node.js >=22:

```sh
npm run test:browser
```

Текущие фактические результаты — [implementation.md](../../evidence/implementation.md).
Ручной сценарий запуска/ошибки/Undo/перезапуска — [DEMO.md](../../DEMO.md).
