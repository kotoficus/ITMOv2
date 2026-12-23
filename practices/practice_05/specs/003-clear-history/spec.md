# Feature Specification: Очистка истории

Feature Branch: `003-clear-history`

Created: 2026-12-23

Status: Draft

Input: Добавить на сервер и в UI операцию полной очистки истории вычислений с подтверждением на стороне интерфейса.

## User Scenarios & Testing

### User Story 1 - Очистить непустую историю (Priority: P1)

Пользователь подтверждает очистку истории; все записи удаляются, интерфейс отображает пустую историю.

Independent Test: выполнить два расчёта → POST /api/clear-history → перезапуск сервера → GET /api/history == [].

Acceptance Scenarios:
1. Given история из N≥1 записей, When POST /api/clear-history, Then 200 {ok:true, cleared:N, history:[], current:null} и файл содержит entries: [].
2. Given после перезапуска сервиса, When GET /api/history, Then [] (пусто).

### User Story 2 - Идемпотентная очистка пустой истории (Priority: P1)

Пользователь пытается очистить уже пустую историю.

Independent Test: POST /api/clear-history дважды подряд на пустой истории.

Acceptance Scenarios:
1. Given пустая история, When POST /api/clear-history, Then 200 {ok:true, cleared:0, history:[], current:null} и файл не создаётся/не изменяется.
2. Given снова пустая история, When повторный POST, Then cleared:0; запись на диск не выполняется.

### User Story 3 - Ошибка сохранения (Priority: P1)

При отказе файловой системы сервер возвращает ошибку и сохраняет прежнее состояние.

Independent Test: имитировать сбой io.rename; проверить, что история не изменилась и вернулся 500 HISTORY_IO_ERROR.

Acceptance Scenarios:
1. Given непустая история и сбой rename, When POST /api/clear-history, Then 500 {ok:false,error.code:"HISTORY_IO_ERROR"} и GET /api/history возвращает прежнее содержимое.

### User Story 4 - Конкурентность (Priority: P2)

При одновременных операциях результат соответствует порядку постановки в очередь.

Independent Test: параллельно отправить calculate и clear-history; проверить итог истории.

Acceptance Scenarios:
1. Given clear выполняется после calculate, Then история пуста.
2. Given clear выполняется до calculate, Then в истории 1 запись.

### User Story 5 - Сетевые сбои (Priority: P3)

При сетевом таймауте/разрыве UI не повторяет очистку автоматически; пользователь может обновить историю.

Independent Test: эмулировать разрыв; убедиться, что сервер не выполняет повтор; UI синхронизируется через GET /api/history.

Acceptance Scenarios:
1. Given сетевой сбой, When повторная попытка, Then операция безопасна (идемпотентна).

### Edge Cases

- Пустой файл истории (отсутствует) и очистка.
- Большое тело запроса >64 KiB.
- Неверный Content-Type или сломанный JSON.
- Заголовок Origin отсутствует или не совпадает.

## Requirements

### Functional Requirements

- FR-001: Сервер должен предоставить POST /api/clear-history.
- FR-002: Операция clear в HistoryStore должна полностью очищать историю атомарно.
- FR-003: Clear над пустой историей должен быть идемпотентен и не писать на диск.
- FR-004: Ошибки I/O должны возвращать HISTORY_IO_ERROR и не менять состояние.
- FR-005: CalculatorSession.clear должен возвращать {ok:true, cleared, history:[], current:null}.
- FR-006: Валидация запросов как у существующих POST; Origin проверяется только при наличии заголовка.
- FR-007: Сохранение после перезапуска; формат JSON v1.
- FR-008: Конкурентные операции сериализуются очередью HistoryStore.

### Key Entities

- HistoryStore: операции open, snapshot, append, undo, clear.
- CalculatorSession: операции history, calculate, undo, clear.

## Success Criteria

- SC-001: Все тесты для очистки проходят (unit и http-интеграционные).
- SC-002: Запись на диск при пустой истории отсутствует (проверяется заглушкой io).
- SC-003: Перезапуск сохраняет пустую историю после успешного clear.
- SC-004: Ошибки I/O не меняют историю и корректно сигнализируются.

## Assumptions

- JSON v1 остаётся текущим форматом.
- Один процесс сервера, одна очередь операций на HistoryStore.
- UI самостоятельно запрашивает подтверждение и синхронизируется через GET /api/history при сбоях.
