/** Deliberate local TCP print submission; never retries an uncertain printer job. Codex, 2026-10-16. */
import { readFileSync } from 'node:fs';
import net from 'node:net';
const [file, host, acknowledgment] = process.argv.slice(2);
if (!file || !net.isIPv4(host) || !/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host) || acknowledgment !== '--submit-once') {
    console.error('Usage: node scripts/print-thermal.mjs <downloaded.escpos> <private-printer-IPv4> --submit-once'); process.exit(1);
}
const bytes = readFileSync(file);
if (!bytes.length || bytes.length > 64 * 1024 || bytes[0] !== 27 || bytes[1] !== 64) throw new Error('Invalid or oversized thermal job');
const socket = net.createConnection({ host, port: 9100 }); let sent = false;
socket.setTimeout(5000);
socket.once('connect', () => { sent = true; socket.end(bytes); });
socket.once('timeout', () => socket.destroy(new Error('Printer connection timeout')));
socket.once('error', () => { console.error(sent ? 'Print outcome unknown. Inspect the printer before any deliberate reprint.' : 'Printer connection failed. No automatic retry was made.'); process.exitCode = 1; });
socket.once('close', hadError => { if (!hadError) console.log('Bytes submitted to printer. Physical printing is unverified; inspect the ticket.'); });
