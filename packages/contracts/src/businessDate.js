/** Calendar date in the configured business location, independent of process timezone. */
export function businessDate(timeZone, instant = new Date()) {
    return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(instant);
}
