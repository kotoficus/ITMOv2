# Tasks: история и UI

Пути относительно practices/practice_05. Зависимость: работающее ядро 001.

- [x] T001 [US1] Написать tests/history.test.js по H01–H09 до реализации.
- [x] T002 [US1] Реализовать src/history.js: валидация, загрузка и атомарное сохранение.
- [x] T003 [US2] Реализовать Undo и последовательную очередь в src/history.js, проверить перезапуск и конкурентность.
- [x] T004 [US3] Проверить сбои записи/rename и повреждённый JSON без потери истории в tests/history.test.js.
- [x] T005 [US1] Реализовать src/session.js по общему контракту вычисления/сохранения.
- [x] T006 [US1] Добавить tests/server.test.js, src/server.js и src/start.js, проверить HTTP и перезапуск.
- [x] T007 [US2] Добавить web/index.html, web/app.js, web/style.css: ввод, ошибки, история и Undo.
- [ ] T008 Выполнить scripts/browser-smoke.mjs: проверка требует разрешённого локального порта и запуска Chrome; текущий результат не заявляется.
- [x] T009 Обновить README.md, quickstart и evidence/implementation.md с фактическими результатами и ограничениями проверки.

Порядок T001 → T002/T003 → T004/T005 → T006 → T007 → T008/T009.
