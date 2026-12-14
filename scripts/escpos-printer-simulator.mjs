import net from "node:net";
import { mkdir, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
export async function startPrinterSimulator({
  host = "127.0.0.1",
  port = 0,
  mode = "capture",
  disconnectAfter = 32,
  outputDir,
  onCapture,
} = {}) {
  if (
    !["capture", "refuse", "disconnect_after_n_bytes", "stall"].includes(mode)
  )
    throw Error("Invalid simulator mode");
  if (mode === "disconnect_after_n_bytes" && (!Number.isSafeInteger(disconnectAfter) || disconnectAfter < 1 || disconnectAfter > 1024 * 1024))
    throw Error("Invalid disconnect byte limit");
  const captures = [],
    sockets = new Set();
  const writes = new Set();
  let captureError;
  let connectionCount = 0;
  const server = net.createServer((socket) => {
    const connectionId = ++connectionCount;
    sockets.add(socket);
    const chunks = [];
    let size = 0;
    socket.on("error", () => {});
    socket.on("data", (data) => {
      if (socket.destroyed) return;
      if (mode === "stall") {
        socket.pause();
        return;
      }
      const accepted = mode === "disconnect_after_n_bytes" ? data.subarray(0, disconnectAfter - size) : data;
      chunks.push(accepted);
      size += accepted.length;
      if (mode === "disconnect_after_n_bytes" && size === disconnectAfter) {
        socket.resetAndDestroy();
        return;
      }
      if (size > 1024 * 1024 || mode === "refuse") socket.destroy();
    });
    socket.on("close", () => {
      sockets.delete(socket);
      const buffer = Buffer.concat(chunks);
      captures.push(buffer);
      onCapture?.(buffer);
      if (outputDir) {
        const file = outputDir + "/capture-" + Date.now() + "-" + connectionId + ".bin";
        const write = mkdir(outputDir, { recursive: true })
          .then(() => writeFile(file, buffer, { flag: "wx" }))
          .catch(error => { captureError ??= error; });
        writes.add(write);
        write.then(() => writes.delete(write));
      }
    });
    if (mode === "refuse") socket.destroy();
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, resolve);
  });
  return {
    address: server.address(),
    captures,
    get connectionCount() {
      return connectionCount;
    },
    async close() {
      const closed = [...sockets].map(socket => new Promise(resolve => socket.once("close", resolve)));
      for (const socket of sockets) socket.destroy();
      await Promise.all([...closed, new Promise(resolve => server.close(resolve))]);
      await Promise.all(writes);
      if (captureError) throw captureError;
    },
  };
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const host = process.argv[2] || "127.0.0.1",
    port = Number(process.argv[3] || 19100),
    mode = process.argv[4] || "capture";
  const s = await startPrinterSimulator({
    host,
    port,
    mode,
    outputDir: ".local-print/captures",
  });
  console.log(
    "Synthetic ESC/POS simulator listening on " +
      s.address.address +
      ":" +
      s.address.port +
      " (" +
      mode +
      ")",
  );
}
