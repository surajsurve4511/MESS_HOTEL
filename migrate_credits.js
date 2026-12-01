/** Retired legacy database entry point. Never connect to or mutate a database. */
console.error('This legacy utility is disabled. Use the documented Supabase Auth and versioned database migration workflows.');
process.exitCode = 1;
