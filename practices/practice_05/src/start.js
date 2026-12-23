import { createCalculatorServer } from "./server.js";

try {
  const port = Number(process.env.PORT ?? 3005);
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error("PORT должен быть целым числом от 0 до 65535.");
  const server = await createCalculatorServer({ historyFile: process.env.HISTORY_FILE });
  server.on("error", (error) => {
    console.error(`Не удалось запустить сервер: ${error.message}`);
    process.exitCode = 1;
  });
  server.listen(port, "127.0.0.1", () => {
    console.log(`Калькулятор: http://127.0.0.1:${server.address().port}`);
  });
  for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, () => server.close());
} catch (error) {
  console.error(`${error.code ?? "START_ERROR"}: ${error.message}`);
  process.exitCode = 1;
}
