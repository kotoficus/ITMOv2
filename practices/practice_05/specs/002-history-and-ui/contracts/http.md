# Общий контракт UI и логики

GET /api/history → 200 {ok:true, history:[{expression,value}]}.
POST /api/calculate, JSON {expression:string}:
успех → 200 {ok:true,value:{re,im},text,history:[{expression,value}]};
ошибка расчёта → 400, ровно объект отказа calculate; история не меняется.
POST /api/undo, JSON {} → 200 {ok:true,removed:entry|null,history:[...],current:entry|null}.
Entry — {expression,value}, без text. Форматирование выполняет общий format.js.

Невалидный JSON/тело → 400 {ok:false,error:{code:"INVALID_REQUEST",message,span:null}}.
Тело больше 64 KiB → 413 с кодом REQUEST_TOO_LARGE.
POST с Origin другого сайта → 400 INVALID_REQUEST.
Неизвестный маршрут → 404 NOT_FOUND; неверный метод известного API → 405 METHOD_NOT_ALLOWED.
Ошибка файловой операции → 500 HISTORY_IO_ERROR.
Повреждённая история при запуске → HISTORY_INVALID, сервис не запускается,
файл остаётся неизменным. Неожиданная ошибка → 500 INTERNAL_ERROR без stack trace.

Все ответы JSON-контракта имеют Content-Type application/json; charset=utf-8.
API не добавляет файловые коды в пять кодов чистого calculate.
UI отправляет исходную строку без trim и использует span для выделения ошибки.
