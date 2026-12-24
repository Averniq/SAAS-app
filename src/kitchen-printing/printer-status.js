export function derivePrinterStatus(
  { printer, devices = [] },
  now = Date.now(),
) {
  const isRecent = (timestamp) => {
    const age = now - Date.parse(timestamp);
    return Number.isFinite(age) && age >= 0 && age < 60000;
  };
  if (!printer.ip || !printer.enabled) return "Not Configured";
  if (printer.attention) return "Attention Required";
  const agents = devices.filter(
    (d) =>
      !d.revoked_at &&
      d.printer_ids?.includes(printer.id) &&
      isRecent(d.last_seen_at),
  );
  if (!agents.length) return "Agent Offline";
  if (printer.printing) return "Printing";
  return agents.some(
    (d) =>
      d.observations?.[printer.id]?.reachable === true &&
      isRecent(d.observations[printer.id].observedAt),
  )
    ? "Ready"
    : "Printer Unreachable";
}
