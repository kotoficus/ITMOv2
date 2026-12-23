# Tasks: парсер и комплексная арифметика

Input: spec.md, plan.md, data-model.md, contracts/. Реализация разрешена
пользователем. Файла hooks нет. Quality checklist: 16/16 отмечены.
Пути относительно practices/practice_05.

## Setup и общая модель

- [x] T001 Добавить контрактные сценарии A01–A14/E01–E11 в tests/expression.test.js и получить отказ до реализации.
- [x] T002 Создать src/errors.js и src/complex.js: конечные компоненты, нормализация -0, без изменения операндов; проверить tests/complex.test.js.

## US1: строковые выражения и US3: понятные ошибки

- [x] T003 [US1] Реализовать токены с UTF-16 span в src/lexer.js; проверить tests/parser.test.js.
- [x] T004 [US1] Реализовать AST, приоритеты, скобки и EOF в src/parser.js; проверить структуру дерева в tests/parser.test.js.
- [x] T005 [US3] Реализовать src/evaluator.js и src/expression.js с пятью кодами ошибок; проверить E01–E11 и сохранение позиций в tests/expression.test.js.

## US2: комплексные операции

- [x] T006 [US2] Завершить четыре операции в src/complex.js, литералы i/2i и src/format.js; проверить A07–A14 и прямую арифметику.
- [x] T007 [US2] Проверить переполнение, малые/большие делители, форматирование и -0 в tests/complex.test.js и tests/expression.test.js.

## Проверка интеграции

- [x] T008 Сохранить исходные tests/calculator.test.js, выполнить npm test и записать фактические результаты в evidence/implementation.md.
- [x] T009 Обновить README.md, spec.md/plan.md и quickstart.md по работающему коду, сохранив исходные требования.

Зависимости: T001 → T002 → T003/T004 → T005 → T006/T007 → T008/T009.
Параллельные агенты не запускались. История и UI имеют отдельные Spec/Plan/Tasks.
